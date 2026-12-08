import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmBinaryPath from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { PoseSpec } from './poseMatching'

export async function createPoseDetector(mode: 'IMAGE' | 'VIDEO') {
  if (!await FilesetResolver.isSimdSupported()) throw new Error('该设备暂不支持自动拍照')
  return PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: '/pose/pose_landmarker_lite.task' },
    runningMode: mode, numPoses: 2, minPoseDetectionConfidence: 0.55, minTrackingConfidence: 0.55,
  })
}

export function cameraPoints(detector: PoseLandmarker, video: HTMLVideoElement): PoseSpec['points'] {
  const { landmarks } = detector.detectForVideo(video, performance.now())
  if (landmarks.length !== 1) return {}
  const edge = Math.max(video.videoWidth, video.videoHeight)
  const width = video.videoWidth / edge
  const height = video.videoHeight / edge
  return Object.fromEntries([11, 12, 13, 14, 15, 16].flatMap((index) => {
    const point = landmarks[0][index]
    if (!point || point.visibility < 0.6 || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return []
    return [[index, { x: point.x * width + (1 - width) / 2, y: point.y * height + (1 - height) / 2 }]]
  }))
}
