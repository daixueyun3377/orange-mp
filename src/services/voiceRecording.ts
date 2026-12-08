export type VoiceRecording = { key: string; file: Blob; duration: number }

export function recordVoice(track: MediaStreamTrack) {
  if (typeof MediaRecorder === 'undefined' || track.readyState !== 'live') {
    track.stop()
    throw new Error('当前设备没有可用的麦克风录音能力')
  }
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((mime) => MediaRecorder.isTypeSupported(mime))
  if (!mimeType) {
    track.stop()
    throw new Error('当前设备不支持在线语音录音格式')
  }

  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(new MediaStream([track]), { mimeType, audioBitsPerSecond: 32_000 })
    recorder.start(1000)
  } catch {
    track.stop()
    throw new Error('无法开始录音，请检查麦克风权限')
  }
  const key = crypto.randomUUID()
  const startedAt = performance.now()
  const chunks: Blob[] = []
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
    track.stop()
  }
  const timeout = setTimeout(stop, 3_595_000)
  const finished = new Promise<VoiceRecording>((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data)
    }
    recorder.onstop = () => {
      clearTimeout(timeout)
      track.stop()
      const file = new Blob(chunks, { type: recorder.mimeType || mimeType })
      if (!file.size) {
        reject(new Error('本次没有采集到录音'))
        return
      }
      resolve({ key, file, duration: Math.max(1, Math.min(Math.round(performance.now() - startedAt), 3_600_000)) })
    }
    recorder.onerror = () => {
      clearTimeout(timeout)
      stop()
      reject(new Error('麦克风录音中断，可以重新开始录音'))
    }
  })
  return { stop, finished }
}
