<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { api, channelNames, stateNames, storedSession, type Assessment, type Channel } from './services/api'
import Questionnaire from './pages/Questionnaire.vue'
import VideoInterview from './pages/VideoInterview.vue'
import PhoneInterview from './pages/PhoneInterview.vue'
import PhotoTasks from './pages/PhotoTasks.vue'

const assessment = ref<Assessment>()
const page = ref<Channel | 'entry'>('entry')
const photoTasks = computed(() => assessment.value?.mediaTasks?.filter((task) => task.kind === 'photo') ?? [])
const photoInStage = computed(() => assessment.value?.stages.some((stage) => stage.channels.includes('photo')))
const photosUploaded = computed(() => photoTasks.value.every((task) => assessment.value?.savedMediaTaskIds?.includes(task.id)))
const error = ref('')
const loading = ref(true)
const hasInvite = ref(false)
const symbols: Record<Channel, string> = { questionnaire: '文', video: '视', phone: '电', photo: '照' }
let timer: ReturnType<typeof setInterval> | undefined

async function refresh(silent = false) {
  if (!storedSession()) return
  try {
    assessment.value = await api<Assessment>('assessment')
    error.value = ''
  } catch (err) {
    if (!silent) error.value = (err as Error).message
  }
}
function update(data: Assessment) {
  assessment.value = data
  page.value = 'entry'
  window.scrollTo(0, 0)
}
function open(channel: Channel) {
  page.value = channel
  window.scrollTo(0, 0)
}
function back() {
  page.value = 'entry'
  void refresh()
  window.scrollTo(0, 0)
}
function photoUploaded(id: string) {
  if (!assessment.value) return
  assessment.value.savedMediaTaskIds = [...new Set([...(assessment.value.savedMediaTaskIds ?? []), id])]
}
function retry() {
  if (hasInvite.value) window.location.reload()
  else void refresh()
}
function disabled(channel: Channel) {
  const data = assessment.value
  if (!data?.available.includes(channel)) return true
  return (
    (channel === 'video' && data.videoMode === 'unavailable') ||
    (channel === 'phone' && data.phoneMode === 'unavailable')
  )
}
onMounted(async () => {
  const url = new URL(location.href)
  const invite = new URLSearchParams(url.hash.slice(1)).get('invite')
  hasInvite.value = Boolean(invite)
  try {
    if (invite) {
      const result = await api<{ token: string }>('session', { invite })
      sessionStorage.setItem('orange-candidate', result.token)
      history.replaceState({}, '', location.pathname + location.search)
    }
    await refresh()
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    loading.value = false
  }
  timer = setInterval(() => {
    if (page.value === 'entry' && assessment.value) void refresh(true)
  }, 6000)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <main class="shell">
    <header class="brand"><span aria-hidden="true">橙</span><strong>橙子 AI 面试</strong></header>
    <section v-if="loading" class="card intro">
      <h1>正在准备面试</h1>
      <p>请稍候…</p>
    </section>
    <section v-else-if="!assessment" class="card intro">
      <h1>{{ error ? '无法打开面试' : '通过邀请开始面试' }}</h1>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-else>请从招聘人员发送的专属邀请链接或小程序面试入口进入。</p>
      <button v-if="error && (hasInvite || storedSession())" class="secondary" @click="retry()">重试</button>
    </section>
    <Questionnaire
      v-else-if="page === 'questionnaire'"
      :assessment="assessment"
      @update="update"
      @back="back"
    />
    <VideoInterview v-else-if="page === 'video' || (page === 'phone' && assessment.phoneTransport === 'online')"
      :assessment="assessment" :audio-only="page === 'phone'" @update="update" @back="back" />
    <PhotoTasks v-else-if="page === 'photo'" :tasks="photoTasks" :saved-tasks="assessment.savedMediaTaskIds"
      :retention-days="assessment.mediaRetentionDays" @uploaded="photoUploaded" @back="back" />
    <PhoneInterview
      v-else-if="page === 'phone'"
      :assessment="assessment"
      @refresh="assessment = $event"
      @update="update"
      @back="back"
    />
    <template v-else>
      <section class="intro card">
        <div class="greeting">候选人：{{ assessment.candidate }}</div>
        <h1>{{ assessment.title }}</h1>
        <p v-if="assessment.done" role="status"><strong>面试已提交</strong>，招聘方可在后台查看结果。</p>
        <p v-else>{{ assessment.description || '请按下方安排完成面试。' }}</p>
      </section>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <section v-if="!assessment.done" class="stages stack">
        <h2>面试安排</h2>
        <section v-for="(stage, index) in assessment.stages" :key="index" class="card stage">
          <div class="split stage-heading">
            <strong>第 {{ index + 1 }} 环节</strong
            ><span v-if="stage.channels.length > 1" class="muted">{{
              stage.mode === 'any' ? '任选一项' : '全部完成'
            }}</span>
          </div>
          <div v-for="channel in stage.channels" :key="channel" class="channel">
            <div class="channel-icon" aria-hidden="true">{{ symbols[channel] }}</div>
            <div>
              <strong>{{ channel === 'phone' && assessment.phoneTransport === 'online' ? 'AI 语音面试' : channelNames[channel] }}</strong>
              <p>
                {{
                  (channel === 'video' && assessment.videoMode === 'unavailable') ||
                  (channel === 'phone' && assessment.phoneMode === 'unavailable')
                    ? '暂未开通'
                    : stateNames[assessment.states[channel]]
                }}
              </p>
            </div>
            <button class="secondary" :disabled="disabled(channel)" @click="open(channel)">
              {{ assessment.states[channel] === 'pending' ? '进入' : '查看' }}
            </button>
          </div>
        </section>
      </section>
      <section v-if="photoTasks.length && !photoInStage" class="card stage">
        <div class="channel">
          <div class="channel-icon" aria-hidden="true">照</div>
          <div><strong>拍照任务</strong><p>{{ photosUploaded ? '已上传' : '可单独完成' }}</p></div>
          <button class="secondary" @click="open('photo')">{{ photosUploaded ? '查看拍照任务' : '进入拍照任务' }}</button>
        </div>
      </section>
    </template>
  </main>
</template>
