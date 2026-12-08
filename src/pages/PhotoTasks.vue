<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import type { MediaTask } from '../services/api'
import CaptureTasks from './CaptureTasks.vue'

defineProps<{ tasks: MediaTask[]; savedTasks?: string[]; retentionDays?: number }>()
const emit = defineEmits<{ back: []; uploaded: [id: string] }>()
const consent = ref(false)
const preview = ref<HTMLVideoElement>()
const cameraReady = ref(false)
const busy = ref(false)
const error = ref('')
let active = true
let stream: MediaStream | undefined

async function startCamera() {
  if (!consent.value || busy.value || stream) return
  busy.value = true
  error.value = ''
  try {
    const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
    if (!active || !preview.value) {
      media.getTracks().forEach((track) => track.stop())
      return
    }
    stream = media
    preview.value.srcObject = media
    cameraReady.value = true
    await preview.value.play().catch(() => {})
  } catch {
    error.value = '没有获取到摄像头，请检查微信或系统的摄像头权限。'
  } finally {
    busy.value = false
  }
}

onBeforeUnmount(() => {
  active = false
  stream?.getTracks().forEach((track) => track.stop())
})
</script>

<template>
  <button class="back" @click="emit('back')">← 返回面试安排</button>
  <header class="page-heading"><h1>拍照任务</h1><p>按指引拍照，预览后确认上传。</p></header>
  <div class="stack">
    <section v-if="!consent" class="card stack">
      <p>我同意将确认后的照片提交给招聘方。照片保留 {{ retentionDays || 7 }} 天。</p>
      <button class="primary" @click="consent = true">同意并继续</button>
    </section>
    <template v-else>
      <section class="camera card" aria-label="摄像头预览">
        <video ref="preview" autoplay muted playsinline></video>
      </section>
      <CaptureTasks :tasks="tasks" :saved-tasks="savedTasks" :preview="cameraReady ? preview : undefined" :photo-consent="consent"
        @check="startCamera" @uploaded="emit('uploaded', $event)" />
      <p v-if="busy" role="status">正在开启摄像头…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </template>
  </div>
</template>
