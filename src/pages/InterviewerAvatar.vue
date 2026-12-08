<script setup lang="ts">
import type { InterviewerState } from '../services/video'

defineProps<{ state: InterviewerState | 'ready' | 'connecting'; orange?: boolean }>()
const labels = { ready: '准备就绪', connecting: '正在连接', listening: '正在听', thinking: '正在思考', speaking: '正在说话' }
</script>

<template>
  <div class="interviewer" :class="{ 'orange-interviewer': orange }" :data-state="state">
    <div class="face" aria-hidden="true">
      <span v-if="orange" class="stem"></span>
      <span v-if="orange" class="leaf"></span>
      <span class="eyes"></span>
      <span class="mouth"></span>
    </div>
    <div><strong>{{ orange ? '橙子 AI 面试官' : 'AI 面试官' }}</strong><p aria-live="polite">{{ labels[state] }}</p></div>
  </div>
</template>

<style scoped>
.interviewer{display:flex;align-items:center;gap:14px;padding:4px 0}
.interviewer p{margin:3px 0 0;color:#77442d;font-size:.9rem}
.face{position:relative;flex:none;width:58px;height:58px;border:3px solid #e88647;border-radius:50%;background:#ffb474;box-shadow:0 0 0 4px #f9e3d2}
.eyes{position:absolute;top:18px;left:15px;width:5px;height:7px;border-radius:50%;background:#603420;box-shadow:17px 0 #603420;animation:blink 5s infinite}
.mouth{position:absolute;top:31px;left:19px;width:13px;height:6px;border-radius:0 0 9px 9px;background:#603420}
[data-state="speaking"] .mouth{border-radius:50%;animation:speak .35s infinite alternate}
[data-state="thinking"] .face,[data-state="connecting"] .face{animation:pulse 1.4s infinite alternate}
@keyframes blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.15)}}
@keyframes speak{from{transform:scaleY(.5)}to{transform:scaleY(1.7)}}
@keyframes pulse{from{box-shadow:0 0 0 4px #f9e3d2}to{box-shadow:0 0 0 8px #f8dcc7}}

.orange-interviewer {
  min-height: 102px;
  gap: 20px;
  padding: 14px 18px 10px;
  border: 1px solid #f2d3b4;
  border-radius: 18px;
  background: linear-gradient(108deg, #ffe9d0, #fff8ec 70%);
}
.orange-interviewer strong { color: #572913; }
.orange-interviewer p { color: #793a1f; }
.orange-interviewer .face {
  width: 69px;
  height: 64px;
  margin: 7px 0 3px;
  border: 1px solid #e97c18;
  border-radius: 49% 51% 47% 50%;
  background:
    radial-gradient(circle at 26% 23%, #ffd38a 0, transparent 30%),
    radial-gradient(ellipse at 37% 31%, #ffa840 15%, #f58b23 65%, #e97019 100%);
  box-shadow: inset 0 -3px 7px #d969163d, 0 4px 8px #9d4a2a27;
}
.orange-interviewer .face::before {
  position: absolute;
  top: 34px;
  left: 11px;
  width: 9px;
  height: 5px;
  border-radius: 50%;
  background: #f0734f;
  box-shadow: 37px 0 #f0734f;
  content: '';
}
.stem {
  position: absolute;
  top: -8px;
  left: 33px;
  width: 4px;
  height: 12px;
  border-radius: 5px;
  background: #78552f;
  transform: rotate(-13deg);
}
.leaf {
  position: absolute;
  top: -11px;
  left: 34px;
  width: 26px;
  height: 13px;
  border-radius: 90% 10% 90% 10%;
  background: linear-gradient(136deg, #85a840 0%, #507d26 85%);
  transform: rotate(-18deg);
  transform-origin: left bottom;
}
.orange-interviewer .eyes { top: 24px; left: 21px; box-shadow: 20px 0 #603420; }
.orange-interviewer .mouth { top: 36px; left: 28px; width: 12px; }
.orange-interviewer[data-state="thinking"] .face,
.orange-interviewer[data-state="connecting"] .face { animation: sway 1.2s ease-in-out infinite alternate; }
.orange-interviewer[data-state="listening"] .leaf { animation: sway 1.5s ease-in-out infinite alternate; }
@keyframes sway { from { rotate: -5deg; } to { rotate: 5deg; } }
@media (prefers-reduced-motion:reduce){.face,.eyes,.mouth,.leaf{animation:none!important}}
</style>
