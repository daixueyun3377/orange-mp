<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { api, storedSession, type Assessment, type OralQuestion, type Video } from '../services/api'
import { joinVideo, type InterviewerState, type VideoSession } from '../services/video'
import { recordVoice, type VoiceRecording } from '../services/voiceRecording'
import DemoOral from './DemoOral.vue'
import CaptureTasks from './CaptureTasks.vue'
import InterviewerAvatar from './InterviewerAvatar.vue'
const props = defineProps<{ assessment: Assessment; audioOnly?: boolean }>()
const emit = defineEmits<{ update: [data: Assessment]; back: [] }>()
const channel = props.audioOnly ? 'phone' : 'video'
const consent = ref(false)
const mediaConsent = ref(false)
const voiceConsent = ref(false)
const voiceRecording = ref(false)
const openingMicrophone = ref(false)
const recordingError = ref('')
const submitted = ref<Assessment>()
const busy = ref(false)
const error = ref('')
const cameraError = ref('')
const cameraReady = ref(false)
const preview = ref<HTMLVideoElement>()
const mode = ref<Video['mode'] | ''>('')
const recordingOnly = computed(() => props.audioOnly && (mode.value || props.assessment.phoneMode) === 'demo')
const voiceSaved = ref(Boolean(props.assessment.voiceRecordingSaved))
const connection = ref<'idle' | 'connected' | 'disconnected'>('idle')
const questions = ref<OralQuestion[]>([])
const caption = ref('')
const candidateCaption = ref('')
const agentState = ref<InterviewerState | 'ready' | 'connecting'>('ready')
const pushToTalk = ref(false)
const answering = ref(false)
const capturePending = ref(false)
const clipTasks = computed(() => props.assessment.mediaTasks?.filter((task) => task.kind === 'video_clip') ?? [])
let stream: MediaStream | undefined
let call: VideoSession | undefined
let active = true
let recorder: ReturnType<typeof recordVoice> | undefined
let recordingFinished: Promise<void> | undefined
const recordings = shallowRef<VoiceRecording[]>([])
function release() {
  connection.value = 'disconnected'
  const session = call
  call = undefined
  if (session) void session.close().catch(() => {})
  stream?.getTracks().forEach((track) => track.stop())
  stream = undefined
}
function disconnected() {
  if (connection.value === 'connected') {
    connection.value = 'disconnected'
    error.value = '音频连接已中断，可以尝试重连或提交本场面试。'
    agentState.value = 'ready'
    pushToTalk.value = false
    answering.value = false
  }
}
async function camera() {
  cameraError.value = ''
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error('当前环境无法请求摄像头和麦克风，请使用支持的设备')
  if (!stream) {
    const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
    if (!active) {
      media.getTracks().forEach((track) => track.stop())
      return
    }
    stream = media
    cameraReady.value = true
  }
  await nextTick()
  if (preview.value) {
    preview.value.srcObject = stream
    await preview.value.play().catch(() => {})
  }
}
async function start() {
  const interviewConsent = recordingOnly.value ? voiceConsent.value : consent.value
  if (busy.value || !interviewConsent) return
  busy.value = true
  error.value = ''
  try {
    if (!props.audioOnly && props.assessment.videoMode === 'live' && !stream) await check()
    agentState.value = 'connecting'
    const session = await api<Video>(channel + '/start', {
      consent: interviewConsent, mediaConsent: !props.audioOnly && mediaConsent.value,
      voiceConsent: props.audioOnly && voiceConsent.value,
      reconnect: mode.value === 'live' || props.assessment.states[channel] === 'in_progress',
    })
    if (!active) return
    mode.value = session.mode
    if (session.mode === 'demo') {
      questions.value = session.questions
      agentState.value = 'listening'
    } else {
      await stopRecording()
      if (call) await call.close().catch(() => {})
      call = undefined
      const joined = await joinVideo(session, {
        state: (state) => { agentState.value = state },
        caption: (speaker, text) => {
          if (speaker === 'ai') caption.value = text
          else candidateCaption.value = text
        },
        error: (reason) => {
          error.value = reason
          disconnected()
        },
        disconnected,
      })
      if (!active) await joined.close()
      else {
        call = joined
        connection.value = 'connected'
        if (agentState.value === 'connecting') agentState.value = 'listening'
      }
    }
    if (props.audioOnly && voiceConsent.value && active && !(recordingOnly.value && voiceSaved.value)) await startRecording()
  } catch (err) {
    error.value = (err as Error).message || '无法开始面试，请检查设备权限'
    agentState.value = 'ready'
  } finally {
    busy.value = false
  }
}
async function startRecording() {
  if (!voiceConsent.value || recorder || openingMicrophone.value) return
  openingMicrophone.value = true
  recordingError.value = ''
  try {
    const track = await clipAudio()
    if (!active || submitted.value) {
      track?.stop()
      return
    }
    if (!track) throw new Error('请检查麦克风权限')
    const capture = recordVoice(track)
    recorder = capture
    voiceRecording.value = true
    recordingFinished = capture.finished.then((item) => {
      if (active) recordings.value = [...recordings.value, item]
    }).catch((err: Error) => {
      if (active) recordingError.value = err.message
    }).finally(() => {
      recorder = undefined
      voiceRecording.value = false
    })
  } catch {
    recordingError.value = '麦克风录音未开启，请检查微信或系统授权后重试。'
  } finally {
    openingMicrophone.value = false
  }
}
function stopRecording() {
  recorder?.stop()
  return recordingFinished
}
async function uploadRecordings() {
  recordingError.value = ''
  while (recordings.value.length && active) {
    const item = recordings.value[0]
    const form = new FormData()
    form.append('captureKey', item.key)
    form.append('durationMs', String(item.duration))
    form.append('file', item.file, item.file.type.startsWith('audio/mp4') ? 'voice.m4a' : 'voice.webm')
    try {
      await api('phone/recording', form)
      voiceSaved.value = true
      recordings.value = recordings.value.slice(1)
    } catch (err) {
      recordingError.value = (submitted.value ? '面试已提交，录音上传失败。' : '录音上传失败，请留在此页重试。') +
        (err as Error).message
      return false
    }
  }
  return active
}
async function retryRecordingUpload() {
  if (busy.value) return
  busy.value = true
  try {
    if (await uploadRecordings() && submitted.value) emit('update', submitted.value)
  } finally {
    busy.value = false
  }
}
function back() {
  if ((recordings.value.length || voiceRecording.value) && !window.confirm('仍有录音未保存，确定返回吗？')) return
  if (submitted.value) emit('update', submitted.value)
  else emit('back')
}
async function check() {
  try {
    await camera()
  } catch {
    cameraError.value = '没有获取到摄像头，请检查设备和小程序授权。'
  }
}
async function submit(answers?: Record<string, string>) {
  if (busy.value || capturePending.value || openingMicrophone.value) return
  busy.value = true
  error.value = ''
  try {
    await stopRecording()
    if (recordingOnly.value) {
      if (!voiceSaved.value && !recordings.value.length) {
        recordingError.value = '请先录音作答，再提交面试。'
        return
      }
      if (!await uploadRecordings()) return
    }
    const result = await api<Assessment>(channel + '/finish',
      recordingOnly.value ? { answerMode: 'recording' } : { answers })
    sessionStorage.removeItem('orange-draft:' + channel + '-' + storedSession())
    release()
    if (recordingOnly.value) {
      emit('update', result)
    } else if (recordings.value.length || (props.audioOnly && voiceConsent.value)) {
      submitted.value = result
      if (recordings.value.length) {
        if (await uploadRecordings()) emit('update', result)
      }
      else recordingError.value = '面试已提交，本场没有可上传的录音。'
    } else emit('update', result)
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    busy.value = false
  }
}
async function interrupt() {
  try {
    await call?.interrupt()
  } catch {
    error.value = '打断操作失败，请重试'
  }
}
function togglePushToTalk() {
  if (call?.enablePushToTalk(!pushToTalk.value)) pushToTalk.value = !pushToTalk.value
  else error.value = '当前无法切换作答方式，请重试。'
}
function answer() {
  const changed = answering.value ? call?.finishAnswer() : call?.startAnswer()
  if (changed) answering.value = !answering.value
  else error.value = '当前无法提交这个作答操作，请重试。'
}
async function clipAudio() {
  if (mode.value === 'live') return call?.audioTrack()
  const audio = await navigator.mediaDevices.getUserMedia({ audio: true })
  return audio.getAudioTracks()[0]
}
onBeforeUnmount(() => {
  active = false
  void stopRecording()
  release()
})
</script>

<template>
  <button class="back" :disabled="busy" @click="back">← 返回面试安排</button>
  <header class="page-heading">
    <h1>{{ audioOnly ? 'AI 语音面试' : 'AI 视频面试' }}</h1>
    <p>准备好后进入面试。你的回答将用于本次岗位评估。</p>
  </header>
  <div class="stack">
    <section v-if="!audioOnly" aria-label="面试官形象"><InterviewerAvatar :state="agentState" orange /></section>
    <section v-if="!audioOnly" class="camera card" :class="{ 'camera-preflight': !mode }" aria-label="设备预览">
      <video ref="preview" autoplay muted playsinline></video
      ><span v-if="!cameraReady" class="camera-placeholder">摄像头预览</span>
    </section>
    <section v-if="!mode" class="card stack">
      <p v-if="recordingOnly" class="notice">请按题目顺序对着麦克风回答。录音保存后提交，由招聘方听取原声并评分。</p>
      <p v-else-if="!audioOnly && assessment.videoMode === 'demo'" class="notice">
        当前是模拟面试，可以用文字完成作答。
      </p>
      <label v-if="!recordingOnly" class="consent"
        ><input v-model="consent" type="checkbox" />我已了解将与 AI
        面试官对话，回答会转写并用于岗位评估。</label
      >
      <label v-if="!audioOnly && clipTasks.length" class="consent">
        <input v-model="mediaConsent" type="checkbox" />我同意上传确认后的短片{{ clipTasks.some((task) => task.recordAudio) ? '（含指定短片的声音）' : '' }}，供本次面试复核。素材保留 {{ assessment.mediaRetentionDays || 7 }} 天。
      </label>
      <label v-if="audioOnly" class="consent">
        <input v-model="voiceConsent" type="checkbox" />我同意录制并保存本次面试的麦克风原声。录音保留 {{ assessment.mediaRetentionDays || 7 }} 天。
      </label>
      <div class="button-row">
        <button v-if="!audioOnly" class="secondary" @click="check">检测设备</button
        ><button class="primary" :disabled="!(recordingOnly ? voiceConsent : consent) || busy" @click="start">
          {{ assessment.states[channel] === 'in_progress' ? '继续面试' : audioOnly ? '开始语音面试' : '开始视频面试' }}
        </button>
      </div>
    </section>
    <section v-if="audioOnly" class="card" aria-label="面试官形象"><InterviewerAvatar :state="agentState" /></section>
    <section v-if="submitted" class="card stack">
      <strong>面试已提交</strong>
      <p v-if="busy" role="status">正在上传录音，请留在此页。</p>
      <button v-else-if="recordings.length" class="primary" @click="retryRecordingUpload">重试上传录音</button>
    </section>
    <section v-else-if="mode && audioOnly && voiceConsent" class="card stack">
      <p v-if="voiceRecording" role="status">正在录制麦克风原声</p>
      <p v-else-if="openingMicrophone" role="status">正在开启麦克风…</p>
      <p v-else-if="recordingOnly && busy" role="status">正在保存录音并提交，请留在此页。</p>
      <p v-else-if="recordingOnly && recordings.length" role="status">录音待上传</p>
      <p v-else-if="recordingOnly && voiceSaved" role="status">录音已保存</p>
      <button v-else-if="mode === 'demo' || connection === 'connected'" class="secondary" @click="startRecording">开始录音</button>
    </section>
    <CaptureTasks v-if="mode && !audioOnly && mediaConsent && clipTasks.length"
      :tasks="clipTasks" :saved-tasks="assessment.savedMediaTaskIds" :preview="preview"
      :get-audio="clipAudio" @check="check" @pending="capturePending = $event" />
    <DemoOral
      v-if="mode === 'demo' && !submitted"
      :questions="questions"
      :recording-only="recordingOnly"
      :busy="busy || capturePending || openingMicrophone || (recordingOnly && !voiceRecording && !recordings.length && !voiceSaved)"
      :cache-key="channel + '-' + storedSession()"
      :finish-label="recordingOnly && recordings.length && recordingError ? '重试上传并提交' : audioOnly ? '提交语音面试' : '提交视频面试'"
      @submit="submit"
      @submit-recording="submit()"
    />
    <section v-if="mode === 'live' && !submitted" class="card stack">
      <p>
        <strong>{{ connection === 'connected' ? '已连接 AI 面试官' : '等待连接' }}</strong>
      </p>
      <p aria-live="polite"><strong>AI 面试官</strong> {{ caption || '请等待 AI 面试官提问' }}</p>
      <p v-if="candidateCaption"><strong>你的回答</strong> {{ candidateCaption }}</p>
      <div class="button-row">
        <button v-if="connection === 'connected'" class="secondary" @click="interrupt">打断播报</button>
        <button v-else class="secondary" :disabled="busy" @click="start">重新连接</button>
        <button v-if="connection === 'connected'" class="secondary" :disabled="answering" @click="togglePushToTalk">
          {{ pushToTalk ? '切回自然对话' : '使用按键作答' }}
        </button>
        <button v-if="pushToTalk" class="secondary" @click="answer">{{ answering ? '我说完了' : '开始回答' }}</button>
        <button class="primary" :disabled="busy || capturePending || answering || openingMicrophone" @click="submit()">结束并提交</button>
      </div>
    </section>
    <p v-if="cameraError" role="alert" class="error">{{ cameraError }}</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="recordingError" role="alert" class="error">{{ recordingError }}</p>
  </div>
</template>

<style scoped>
@media (max-width: 480px) and (max-height: 740px) {
  .camera-preflight {
    height: 100px;
    aspect-ratio: auto;
  }
}
</style>
