<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  api,
  chinaTime,
  stateNames,
  storedSession,
  type Assessment,
  type OralQuestion,
} from '../services/api'
import DemoOral from './DemoOral.vue'
const props = defineProps<{ assessment: Assessment }>()
const emit = defineEmits<{ refresh: [data: Assessment]; update: [data: Assessment]; back: [] }>()
const phone = ref('')
const date = ref('')
const time = ref('')
const consent = ref(false)
const mediaConsent = ref(false)
const busy = ref(false)
const error = ref('')
const questions = ref<OralQuestion[]>([])
const changing = ref(false)
const status = computed(() => props.assessment.states.phone)
const demoMode = computed(() => props.assessment.phoneMode === 'demo')
const appointment = computed(() => props.assessment.phone.scheduledAt)
const showForm = computed(
  () =>
    ['pending', 'missed', 'failed'].includes(status.value) ||
    (status.value === 'scheduled' && changing.value),
)
let polling = false

async function perform(work: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await work()
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    busy.value = false
  }
}
async function schedule(immediate = false) {
  await perform(async () => {
    if (!consent.value) throw new Error('请先确认电话面试与转写说明')
    if (!immediate && (!date.value || !time.value)) throw new Error('请选择预约日期和时间')
    const scheduledAt = immediate ? undefined : date.value + 'T' + time.value + ':00+08:00'
    const data = await api<Assessment>('phone/schedule', {
      phone: phone.value,
      scheduledAt,
      consent: consent.value,
      mediaConsent: mediaConsent.value,
      immediate,
    })
    changing.value = false
    emit('refresh', data)
  })
}
async function openCall() {
  await perform(async () => {
    const result = await api<{ questions: OralQuestion[] }>('phone/simulate', { action: 'questions' })
    questions.value = result.questions
  })
}
async function submit(answers: Record<string, string>) {
  await perform(async () => {
    const data = await api<Assessment>('phone/simulate', { action: 'answer', answers })
    sessionStorage.removeItem('orange-draft:phone-' + storedSession())
    emit('update', data)
  })
}
async function miss() {
  await perform(async () => {
    const data = await api<Assessment>('phone/simulate', { action: 'missed' })
    questions.value = []
    emit('refresh', data)
  })
}
async function poll() {
  if (polling || busy.value || !['calling', 'scheduled'].includes(status.value)) return
  polling = true
  try {
    emit('refresh', await api<Assessment>('assessment'))
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    polling = false
  }
}
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  timer = setInterval(() => void poll(), 2500)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <button class="back" @click="emit('back')">← 返回面试安排</button>
  <header class="page-heading">
    <h1>AI 电话面试</h1>
    <p>确认手机号并选定时间，系统会在预约时间发起面试。</p>
  </header>
  <div class="stack">
    <p v-if="demoMode" class="notice">演示环境使用模拟来电，不会拨打填写的号码。可填写 13800138000。</p>
    <section v-if="status !== 'pending'" class="card stack">
      <div class="split">
        <strong>预约状态</strong><span class="tag">{{ stateNames[status] }}</span>
      </div>
      <p v-if="appointment">北京时间 {{ chinaTime(appointment) }}</p>
      <p v-if="status === 'scheduled'">预约已保存，可以退出页面。请按时接听电话。</p>
      <p v-else-if="status === 'calling' && !demoMode">系统正在外呼，请留意手机来电。</p>
      <p v-else-if="status === 'missed' || status === 'failed'">可以重新预约一个方便接听的时间。</p>
      <button v-if="status === 'scheduled' && !changing" class="secondary" @click="changing = true">
        改约
      </button>
      <div v-if="status === 'calling' && demoMode && !questions.length" class="button-row">
        <button class="primary" :disabled="busy" @click="openCall">接听模拟来电</button
        ><button class="secondary" :disabled="busy" @click="miss">模拟未接</button>
      </div>
    </section>
    <form v-if="showForm" class="card stack" @submit.prevent="schedule()">
      <label
        >手机号<input
          v-model="phone"
          type="tel"
          inputmode="numeric"
          maxlength="11"
          pattern="1[3-9][0-9]{9}"
          :placeholder="assessment.phone.masked || '请输入中国大陆手机号'"
          required
      /></label>
      <div class="date-fields">
        <label>日期（北京时间）<input v-model="date" type="date" required /></label
        ><label>时间<input v-model="time" type="time" required /></label>
      </div>
      <label class="consent"
        ><input v-model="consent" type="checkbox" required />我同意接听预约的 AI
        面试电话，并了解回答会转写用于岗位评估。</label
      >
      <label v-if="assessment.phoneAnalysis" class="consent">
        <input v-model="mediaConsent" type="checkbox" />我同意保存通话录音，用于分析语音表现和人工复核。素材保留 {{ assessment.mediaRetentionDays || 7 }} 天。
      </label>
      <div class="button-row">
        <button class="primary" :disabled="busy || !consent">确认预约</button
        ><button
          v-if="demoMode"
          class="secondary"
          type="button"
          :disabled="busy || !consent"
          @click="schedule(true)"
        >
          立即模拟来电
        </button>
      </div>
    </form>
    <DemoOral
      v-if="questions.length && status === 'calling'"
      :questions="questions"
      :busy="busy"
      :cache-key="'phone-' + storedSession()"
      finish-label="提交模拟电话面试"
      @submit="submit"
    />
    <p v-if="error" role="alert" class="error">{{ error }}</p>
  </div>
</template>
