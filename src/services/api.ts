import type { PoseSpec } from './poseMatching'
export type Channel = 'questionnaire' | 'video' | 'phone' | 'photo'
export type StepState =
  | 'pending'
  | 'in_progress'
  | 'scheduled'
  | 'calling'
  | 'awaiting_transcript'
  | 'submitted'
  | 'review'
  | 'completed'
  | 'missed'
  | 'failed'
export type OralQuestion = { id: string; text: string; followUp: string }
export type MediaTask = {
  id: string; kind: 'photo' | 'video_clip'; instruction: string; hasReference: boolean; pose?: PoseSpec
  questionId?: string; question?: string; poseCheck?: { side: 'left' | 'right'; holdMs: number }; recordAudio?: boolean
}
export type Assessment = {
  candidate: string
  title: string
  description: string
  version: number
  stages: { channels: Channel[]; mode: 'all' | 'any' }[]
  available: Channel[]
  done: boolean
  states: Record<Channel, StepState>
  questionnaire: { id: string; text: string; type: 'single' | 'text'; options: string[] }[]
  mediaTasks?: MediaTask[]
  savedMediaTaskIds?: string[]
  voiceRecordingSaved?: boolean
  phoneAnalysis?: boolean
  phoneTransport?: 'online' | 'carrier'
  mediaRetentionDays?: number
  videoMode: 'live' | 'demo' | 'unavailable'
  phoneMode: 'live' | 'demo' | 'unavailable'
  phone: { scheduledAt?: number; masked?: string }
}
export type LiveVideo = {
  mode: 'live'
  token: string
  userId: string
  agentUserId: string
  instanceId: string
  channelId: string
}
export type Video = LiveVideo | { mode: 'demo'; questions: OralQuestion[] }
export const channelNames: Record<Channel, string> = {
  questionnaire: '问卷面试',
  video: 'AI 视频面试',
  phone: 'AI 电话面试',
  photo: '拍照任务',
}
export const stateNames: Record<StepState, string> = {
  pending: '待开始',
  in_progress: '进行中',
  scheduled: '已预约',
  calling: '通话中',
  awaiting_transcript: '已提交',
  submitted: '已提交',
  review: '已提交',
  completed: '已完成',
  missed: '未接听',
  failed: '需重试',
}
export const storedSession = () => sessionStorage.getItem('orange-candidate')
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = storedSession()
  const response = await fetch('/api/candidate/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.message || '暂时无法连接面试服务，请稍后重试')
  return data as T
}
export function chinaTime(value: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(value)
}

export async function referencePhoto(taskId: string) {
  const response = await fetch('/api/candidate/media/references/' + encodeURIComponent(taskId), {
    headers: { Authorization: 'Bearer ' + storedSession() },
  })
  if (!response.ok) throw new Error('参考图暂不可用')
  return response.blob()
}
