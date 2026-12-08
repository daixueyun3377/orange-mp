<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { api, referencePhoto, type MediaTask } from '../services/api'
import { matchPose, measureRaisedHand, poseHold, type PoseEvidence } from '../services/poseMatching'

const props = defineProps<{
  tasks: MediaTask[]
  savedTasks?: string[]
  preview?: HTMLVideoElement
  getAudio?: () => Promise<MediaStreamTrack | undefined>
  photoConsent?: boolean
}>()
const emit = defineEmits<{ check: []; pending: [pending: boolean]; uploaded: [id: string] }>()
const selected = ref('')
const activeTask = computed(() => props.tasks.find((task) => task.id === selected.value))
const saved = ref<string[]>([])
const photoUrl = ref('')
const materialUrl = ref('')
const hint = ref('')
const error = ref('')
const waiting = ref(false)
const watching = ref(false)
const taking = ref(false)
const recording = ref(false)
const finalizing = ref(false)
const preparing = ref(false)
const uploadBusy = ref(false)
const countdown = ref(0)
const remaining = ref(0)
let detector: PoseLandmarker | undefined
let generation = 0
let capture: { blob: Blob; mode: 'manual' | 'auto'; key: string; duration?: number; poseEvidence?: PoseEvidence } | undefined
let sampleTimer: ReturnType<typeof setTimeout> | undefined
let recorder: MediaRecorder | undefined
let recordTimer: ReturnType<typeof setInterval> | undefined
let stopPoseSampling: (() => void) | undefined
let clipAudioTrack: MediaStreamTrack | undefined
let closed = false

watch(() => preparing.value || recording.value || finalizing.value || uploadBusy.value || Boolean(materialUrl.value), (pending) => emit('pending', pending))

watch(() => props.tasks, (tasks) => {
  if (!tasks.some((task) => task.id === selected.value)) selected.value = tasks[0]?.id || ''
}, { immediate: true })

watch(() => activeTask.value?.id, async (_, __, onCleanup) => {
  stopAuto()
  stopClip(true)
  discard()
  hint.value = ''
  error.value = ''
  photoUrl.value = ''
  const task = activeTask.value
  let waitingForReference = true
  let url = ''
  onCleanup(() => {
    waitingForReference = false
    if (url) URL.revokeObjectURL(url)
  })
  if (task?.hasReference) {
    try {
      const image = await referencePhoto(task.id)
      if (!waitingForReference) return
      url = URL.createObjectURL(image)
      photoUrl.value = url
    } catch { if (waitingForReference) error.value = '参考图加载失败，仍可根据文字指引完成拍摄。' }
  }
}, { immediate: true })

function discard() {
  if (materialUrl.value) URL.revokeObjectURL(materialUrl.value)
  materialUrl.value = ''
  capture = undefined
}
function stopAuto() {
  generation++
  waiting.value = false
  watching.value = false
  countdown.value = 0
  clearTimeout(sampleTimer)
  detector?.close()
  detector = undefined
}
function stopClip(cancel = false) {
  clearInterval(recordTimer)
  stopPoseSampling?.()
  stopPoseSampling = undefined
  if (recorder?.state !== 'inactive') {
    if (recorder && cancel) recorder.onstop = null
    if (recorder) finalizing.value = !cancel
    recorder?.stop()
  }
  recorder = undefined
  recording.value = false
  remaining.value = 0
  if (cancel) {
    clipAudioTrack?.stop()
    clipAudioTrack = undefined
    finalizing.value = false
  }
}
function previewReady() {
  const video = props.preview
  if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) {
    error.value = '请先开启摄像头，等预览出现后再拍摄。'
    return
  }
  return video
}
function stage(blob: Blob, mode: 'manual' | 'auto', duration?: number, poseEvidence?: PoseEvidence) {
  discard()
  capture = { blob, mode, duration, poseEvidence, key: crypto.randomUUID() }
  materialUrl.value = URL.createObjectURL(blob)
}
async function takePhoto(mode: 'manual' | 'auto' = 'manual') {
  const video = previewReady()
  if (!video || uploadBusy.value || taking.value) return
  stopAuto()
  const attempt = generation
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  const context = canvas.getContext('2d')
  if (!context) {
    error.value = '当前设备无法生成照片。'
    return
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  taking.value = true
  const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    .finally(() => { taking.value = false })
  if (closed || generation !== attempt) return
  if (photo) {
    stage(photo, mode)
    hint.value = ''
    error.value = ''
  } else error.value = '拍照没有生成照片，请重试。'
}
async function startAuto() {
  const video = previewReady()
  const configuration = activeTask.value?.pose
  if (!video || !configuration || waiting.value || watching.value || taking.value) return
  const running = ++generation
  waiting.value = true
  error.value = ''
  hint.value = '正在加载姿态检测…'
  try {
    const engine = await import('../services/pose')
    const instance = await engine.createPoseDetector('VIDEO')
    if (generation !== running || closed) {
      instance.close()
      return
    }
    detector = instance
    waiting.value = false
    watching.value = true
    let since: number | undefined
    let lastSample = 0
    let lastFrame = -1
    const sample = () => {
      if (generation !== running || !detector) return
      try {
        const now = performance.now()
        const frame = video.currentTime
        const fresh = document.visibilityState === 'visible' && video.readyState >= 2 && frame !== lastFrame
        const points = fresh ? engine.cameraPoints(detector, video) : {}
        lastFrame = frame
        const match = matchPose(configuration, points)
        const hold = poseHold(now - lastSample > 500 ? undefined : since, match.ready, now)
        since = hold.since
        lastSample = now
        countdown.value = hold.progress
        hint.value = match.hint
        if (hold.capture) void takePhoto('auto')
        else sampleTimer = setTimeout(sample, 155)
      } catch {
        stopAuto()
        hint.value = ''
        error.value = '设备暂时无法识别姿势，可以手动拍照。'
      }
    }
    sample()
  } catch {
    if (running === generation) {
      stopAuto()
      hint.value = ''
      error.value = '设备无法加载姿态检测，可以手动拍照。'
    }
  }
}
async function beginClip() {
  const video = previewReady()
  const task = activeTask.value
  if (!video || !task || recording.value || finalizing.value || preparing.value) return
  const stream = video.srcObject
  if (!(stream instanceof MediaStream) || typeof MediaRecorder === 'undefined') {
    error.value = '当前设备无法录制短片，可以继续完成面试。'
    return
  }
  error.value = ''
  hint.value = ''
  discard()
  const measure = task.poseCheck ? measureRaisedHand(task.poseCheck.side) : undefined
  const mimeTypes = task.recordAudio ? ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4', 'video/webm;codecs=vp8', 'video/webm']
  const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type))
  if (!mimeType) {
    error.value = '当前设备未找到支持的短片格式。'
    return
  }
  preparing.value = true
  let engine: typeof import('../services/pose') | undefined
  let model: PoseLandmarker | undefined
  let audioTrack: MediaStreamTrack | undefined
  try {
    if (task.recordAudio) {
      audioTrack = await props.getAudio?.()
      if (!audioTrack || audioTrack.readyState !== 'live') throw new Error('短片需要麦克风，请检查授权或重新连接面试。')
    }
    if (measure) {
      hint.value = '正在加载姿势检测…'
      try {
        engine = await import('../services/pose')
        model = await engine.createPoseDetector('VIDEO')
      } catch { hint.value = '姿势检测暂不可用，短片仍可上传供人工复核。' }
    }
    if (closed || task.id !== activeTask.value?.id) return
    if (model) hint.value = ''
    const tracks = audioTrack ? [...stream.getVideoTracks(), audioTrack] : stream.getVideoTracks()
    const instance = new MediaRecorder(new MediaStream(tracks), { mimeType, videoBitsPerSecond: 700_000 })
    const chunks: Blob[] = []
    const started = performance.now()
    const durationLimit = task.questionId ? 15_000 : 8000
    instance.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
    instance.onstop = () => {
      finalizing.value = false
      clipAudioTrack?.stop()
      clipAudioTrack = undefined
      stopPoseSampling?.()
      stopPoseSampling = undefined
      const elapsed = Math.round(performance.now() - started)
      if (!closed && chunks.length && elapsed >= 1000) {
        const sample = measure?.result()
        const duration = Math.min(elapsed, 15_000)
        const valid = sample && sample.atMs + sample.heldMs <= duration && sample.visibleMs <= duration
        stage(new Blob(chunks, {type: instance.mimeType || mimeType}), 'manual', duration, valid ? sample : undefined)
      } else if (!closed) error.value = '短片至少录制一秒，请重试。'
    }
    instance.onerror = () => { stopClip(true); error.value = '短片录制失败，可以继续面试。' }
    instance.start()
    clipAudioTrack = audioTrack
    audioTrack = undefined
    recorder = instance
    if (measure && engine && model) {
      stopPoseSampling = sampleClipPose(engine, model, video, started, measure)
      model = undefined
    }
    recording.value = true
    remaining.value = durationLimit / 1000
    recordTimer = setInterval(() => {
      remaining.value = Math.max(0, Math.ceil((durationLimit - (performance.now() - started)) / 1000))
      if (!remaining.value) stopClip()
    }, 150)
  } catch (err) {
    error.value = (err as Error).message || '无法开始录制，可以继续面试。'
  } finally {
    model?.close()
    audioTrack?.stop()
    preparing.value = false
  }
}
function sampleClipPose(engine: typeof import('../services/pose'), model: PoseLandmarker,
  video: HTMLVideoElement, start: number, measure: ReturnType<typeof measureRaisedHand>) {
  let frame = -1
  let stopped = false
  const timer = setInterval(() => {
    const currentFrame = video.currentTime
    try {
      const visible = document.visibilityState === 'visible' && video.readyState >= 2 && currentFrame !== frame
      measure.observe(visible ? engine.cameraPoints(model, video) : {}, Math.round(performance.now() - start))
    } catch { stop() }
    frame = currentFrame
  }, 155)
  function stop() {
    if (stopped) return
    stopped = true
    clearInterval(timer)
    model.close()
  }
  return stop
}
async function upload() {
  const item = capture
  const task = activeTask.value
  if (!item || !task || uploadBusy.value) return
  uploadBusy.value = true
  error.value = ''
  const form = new FormData()
  form.append('taskKey', task.id)
  form.append('captureKey', item.key)
  form.append('mode', item.mode)
  if (task.kind === 'photo' && props.photoConsent) form.append('photoConsent', 'true')
  if (item.duration) form.append('durationMs', String(item.duration))
  if (item.poseEvidence) form.append('poseEvidence', JSON.stringify(item.poseEvidence))
  const suffix = task.kind === 'photo' ? 'jpg' : item.blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
  form.append('file', item.blob, 'capture.' + suffix)
  try {
    await api('media', form)
    if (!closed) {
      saved.value.push(task.id)
      discard()
      hint.value = task.kind === 'photo' ? '照片已上传。' : '短片已上传，可以继续面试。'
      emit('uploaded', task.id)
    }
  } catch (err) {
    error.value = (err as Error).message
  } finally { uploadBusy.value = false }
}
onBeforeUnmount(() => { closed = true; stopAuto(); stopClip(true); discard() })
</script>

<template>
  <section v-if="activeTask" class="card stack">
    <div class="split"><h2>拍摄任务</h2><span v-if="saved.includes(activeTask.id) || savedTasks?.includes(activeTask.id)" class="tag">已上传</span></div>
    <label v-if="tasks.length > 1">选择任务
      <select v-model="selected" :disabled="uploadBusy || preparing || recording || finalizing || Boolean(materialUrl)">
        <option v-for="task in tasks" :key="task.id" :value="task.id">{{ task.instruction }}</option>
      </select>
    </label>
    <p v-if="activeTask.question"><strong>关联面试题：</strong>{{ activeTask.question }}</p>
    <p>{{ activeTask.instruction }}</p>
    <details v-if="photoUrl" open class="pose-reference">
      <summary>参考图</summary>
      <img :src="photoUrl" alt="招聘方提供的参考姿势">
    </details>
    <template v-if="materialUrl">
      <img v-if="activeTask.kind === 'photo'" class="capture-preview" :src="materialUrl" alt="待确认的照片">
      <video v-else class="capture-preview" :src="materialUrl" controls playsinline></video>
      <div class="button-row">
        <button class="secondary" :disabled="uploadBusy" @click="discard">重拍</button>
        <button class="quiet" :disabled="uploadBusy" @click="discard">放弃素材</button>
        <button class="primary" :disabled="uploadBusy" @click="upload">{{ uploadBusy ? '上传中…' : '确认上传' }}</button>
      </div>
    </template>
    <template v-else-if="activeTask.kind === 'photo'">
      <div class="button-row">
        <button v-if="activeTask.pose" class="primary" :disabled="waiting || watching || taking" @click="startAuto">开始自动拍照</button>
        <button class="secondary" :disabled="taking" @click="takePhoto()">手动拍照</button>
      </div>
      <progress v-if="watching" max="1" :value="countdown" aria-label="保持姿势进度"></progress>
    </template>
    <div v-else class="button-row">
      <button v-if="recording" class="primary" @click="stopClip()">结束录制（{{ remaining }} 秒）</button>
      <button v-else class="primary" :disabled="preparing || finalizing" @click="beginClip">{{ activeTask.questionId ? '开始录制本题短片' : '开始录制动作短片' }}</button>
    </div>
    <button v-if="!preview?.srcObject && !materialUrl" class="quiet" @click="emit('check')">开启摄像头</button>
    <p v-if="hint" aria-live="polite">{{ hint }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.pose-reference img,.capture-preview{display:block;width:100%;max-height:230px;object-fit:contain;background:#f5eee5;border-radius:8px;margin-top:8px}
.pose-reference summary{cursor:pointer;color:#8b381d;font-size:14px}
select{font:inherit;padding:8px;border:1px solid #dfd3c5;border-radius:8px;width:100%}
progress{width:100%;accent-color:#a73d1d}
</style>
