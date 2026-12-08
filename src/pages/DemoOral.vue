<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import type { OralQuestion } from '../services/api'
const props = defineProps<{
  questions: OralQuestion[]
  busy: boolean
  finishLabel: string
  cacheKey: string
  recordingOnly?: boolean
}>()
const emit = defineEmits<{ submit: [value: Record<string, string>]; submitRecording: [] }>()
const key = 'orange-draft:' + props.cacheKey
function restore() {
  try {
    return JSON.parse(sessionStorage.getItem(key) || '{}') as Record<string, string>
  } catch {
    return {}
  }
}
const answers = reactive<Record<string, string>>(restore())
const cursor = ref(0)
const question = computed(() => props.questions[cursor.value])
const followUp = ref(false)
const speech = 'speechSynthesis' in window
function save() {
  sessionStorage.setItem(key, JSON.stringify(answers))
}
function listen() {
  if (!speech || !question.value) return
  const message = new SpeechSynthesisUtterance(followUp.value ? question.value.followUp : question.value.text)
  message.lang = 'zh-CN'
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(message)
}
function interrupt() {
  if (speech) window.speechSynthesis.cancel()
}
function next() {
  interrupt()
  if (props.busy || !question.value || (!props.recordingOnly && !answers[question.value.id]?.trim())) return
  if (cursor.value + 1 === props.questions.length) {
    if (props.recordingOnly) emit('submitRecording')
    else emit('submit', answers)
  } else {
    cursor.value++
    followUp.value = false
  }
}
function previous() {
  cursor.value--
  followUp.value = false
  interrupt()
}
onBeforeUnmount(interrupt)
</script>

<template>
  <form v-if="question" class="card oral stack" @submit.prevent="next">
    <div class="split">
      <span class="muted">第 {{ cursor + 1 }} / {{ questions.length }} 题</span
      ><span class="tag">{{ recordingOnly ? '录音作答' : '模拟问答' }}</span>
    </div>
    <strong>{{ question.text }}</strong>
    <p v-if="followUp">{{ question.followUp }}</p>
    <div class="button-row">
      <button v-if="speech" type="button" class="quiet" @click="listen">播放题目</button>
      <button v-if="speech" type="button" class="quiet" @click="interrupt">停止播报</button>
      <button v-if="question.followUp && !followUp" type="button" class="quiet" @click="followUp = true">
        查看追问提示
      </button>
    </div>
    <label v-if="!recordingOnly"
      >你的回答<textarea
        v-model="answers[question.id]"
        rows="4"
        maxlength="4000"
        placeholder="演示使用文字输入"
        required
        @input="save"
      ></textarea>
    </label>
    <div class="split">
      <button v-if="cursor" type="button" class="quiet" @click="previous">上一题</button>
      <button class="primary" :disabled="busy">
        {{ cursor + 1 === questions.length ? finishLabel : '下一题' }}
      </button>
    </div>
  </form>
</template>
