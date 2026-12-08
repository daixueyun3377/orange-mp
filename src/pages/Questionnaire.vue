<script setup lang="ts">
import { reactive, ref } from 'vue'
import { api, type Assessment } from '../services/api'
const props = defineProps<{ assessment: Assessment }>()
const emit = defineEmits<{ update: [data: Assessment]; back: [] }>()
const answers = reactive<Record<string, string>>(Object.create(null))
const busy = ref(false)
const error = ref('')
async function submit() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    emit('update', await api<Assessment>('questionnaire', { answers }))
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button class="back" @click="emit('back')">← 返回面试安排</button>
  <header class="page-heading">
    <h1>问卷面试</h1>
    <p>共 {{ props.assessment.questionnaire.length }} 道题，全部作答后提交。</p>
  </header>
  <form class="stack" @submit.prevent="submit">
    <fieldset
      v-for="(question, index) in props.assessment.questionnaire"
      :key="question.id"
      class="card question"
    >
      <legend>{{ index + 1 }}. {{ question.text }}</legend>
      <label v-for="option in question.options" :key="option" class="radio"
        ><input v-model="answers[question.id]" type="radio" :name="question.id" :value="option" required />{{
          option
        }}</label
      >
      <label v-if="question.type === 'text'"
        ><span class="visually-hidden">第 {{ index + 1 }} 题回答</span
        ><textarea
          v-model="answers[question.id]"
          rows="4"
          maxlength="4000"
          placeholder="请输入你的回答"
          required
        ></textarea>
      </label>
    </fieldset>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <button class="primary" :disabled="busy">{{ busy ? '提交中…' : '提交问卷' }}</button>
  </form>
</template>
