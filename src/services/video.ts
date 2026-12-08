import type { LiveVideo } from './api'

export type InterviewerState = 'listening' | 'thinking' | 'speaking'
export type VideoSession = {
  close(): Promise<void>; interrupt(): Promise<boolean>
  enablePushToTalk(enabled: boolean): boolean
  startAnswer(): boolean
  finishAnswer(): boolean
  audioTrack(): Promise<MediaStreamTrack | undefined>
}

export async function joinVideo(
  config: LiveVideo,
  events: {
    caption(role: 'ai' | 'candidate', text: string): void
    state(state: InterviewerState): void
    error(message: string): void
    disconnected(): void
  },
): Promise<VideoSession> {
  const { default: Engine, AICallAgentType, AICallAgentState } = await import('aliyun-auikit-aicall')
  const engine = new Engine()
  let agentText = ''
  let agentSentence: number | undefined
  engine.on('agentSubtitleNotify', (subtitle) => {
    if (agentSentence !== subtitle.sentenceId) agentText = ''
    agentSentence = subtitle.end ? undefined : subtitle.sentenceId
    agentText += subtitle.text
    if (agentText) events.caption('ai', agentText)
  })
  engine.on('userSubtitleNotify', (subtitle) => events.caption('candidate', subtitle.text))
  engine.on('agentStateChanged', (state) => {
    if (state === AICallAgentState.Listening) events.state('listening')
    if (state === AICallAgentState.Thinking) events.state('thinking')
    if (state === AICallAgentState.Speaking) events.state('speaking')
  })
  engine.on('errorOccurred', (code, message) => events.error(message || '视频连接错误 ' + code))
  engine.on('callEnd', events.disconnected)
  try {
    await engine.init(AICallAgentType.VoiceAgent)
    await engine.call(
      config.userId,
      {
        instanceId: config.instanceId,
        channelId: config.channelId,
        userId: config.agentUserId,
        rtcToken: config.token,
      },
      AICallAgentType.VoiceAgent,
    )
    await engine.enableVoiceInterrupt(true).catch(() => {})
  } catch (error) {
    await engine.destroy().catch(() => {})
    throw error
  }
  return {
    close: () => engine.destroy(),
    interrupt: () => engine.interruptSpeaking(),
    enablePushToTalk: (enabled) => engine.enablePushToTalk(enabled),
    startAnswer: () => engine.startPushToTalk(),
    finishAnswer: () => engine.finishPushToTalk(),
    audioTrack: async () => (await engine.getRTCInstance?.getAudioTrack())?.clone(),
  }
}
