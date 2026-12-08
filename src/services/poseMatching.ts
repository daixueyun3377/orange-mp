export type Point = { x: number; y: number }
export type PoseSpec = { points: Record<string, Point>; side: 'left' | 'right' | 'both'; mirrorAllowed: boolean }
type Points = PoseSpec['points']
const opposite: Record<number, number> = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15 }
const sides = { left: [11, 13, 15], right: [12, 14, 16] }

function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y) }
function direction(a: Point, b: Point) {
  const length = distance(a, b)
  return length > 0.01 ? {x: (b.x - a.x) / length, y: (b.y - a.y) / length} : undefined
}
function compare(reference: PoseSpec, actual: Points, mirrored: boolean): 'aligned' | 'adjust' | 'missing' {
  if (!actual[11] || !actual[12] || distance(actual[11], actual[12]) < 0.035) return 'missing'
  const selected = reference.side === 'both' ? [sides.left, sides.right] : [sides[reference.side]]
  for (const [shoulder, elbow, wrist] of selected) {
    const index = (id: number) => mirrored ? opposite[id] : id
    for (const [from, to] of [[shoulder, elbow], [elbow, wrist]]) {
      const f = actual[index(from)]
      const t = actual[index(to)]
      if (!f || !t) return 'missing'
      const expected = direction(reference.points[from], reference.points[to])
      const observed = direction(f, t)
      if (!expected || !observed) return 'adjust'
      const similarity = expected.x * (mirrored ? -observed.x : observed.x) + expected.y * observed.y
      if (similarity < Math.cos((30 * Math.PI) / 180)) return 'adjust'
    }
    const expectedRaised = reference.points[shoulder].y - reference.points[wrist].y
    const observedRaised = actual[index(shoulder)].y - actual[index(wrist)].y
    if (Math.abs(expectedRaised) > distance(reference.points[11], reference.points[12]) * 0.2 &&
        Math.sign(expectedRaised) !== Math.sign(observedRaised)) return 'adjust'
  }
  return 'aligned'
}

export function matchPose(reference: PoseSpec, actual: Points) {
  const regular = compare(reference, actual, false)
  if (regular === 'aligned') return { ready: true, hint: '姿势已到位，请保持' }
  const mirrored = compare(reference, actual, true)
  if (reference.mirrorAllowed && mirrored === 'aligned') return { ready: true, hint: '姿势已到位，请保持' }
  if (!reference.mirrorAllowed && mirrored === 'aligned' && reference.side !== 'both')
    return { ready: false, hint: reference.side === 'right' ? '请换成你自己的右手' : '请换成你自己的左手' }
  return { ready: false, hint: regular === 'missing' ? '请把双肩和指定手臂移入取景框' : '请对照参考图调整手臂位置' }
}

export function poseHold(since: number | undefined, aligned: boolean, now: number) {
  const next = aligned ? since ?? now : undefined
  const progress = next === undefined ? 0 : Math.min((now - next) / 1000, 1)
  return { since: next, progress, capture: progress === 1 }
}

export type PoseEvidence = { atMs: number; heldMs: number; visibleMs: number }
export function measureRaisedHand(side: 'left' | 'right') {
  let previous: { at: number; visible: boolean; raised: boolean } | undefined
  let start = 0
  let evidence: PoseEvidence = { atMs: 0, heldMs: 0, visibleMs: 0 }
  return {
    observe(points: Points, at: number) {
      const shoulder = points[side === 'left' ? 11 : 12]
      const wrist = points[side === 'left' ? 15 : 16]
      const scale = points[11] && points[12] ? distance(points[11], points[12]) : 0
      const visible = Boolean(shoulder && wrist && scale >= 0.035)
      const raised = visible && shoulder.y - wrist.y >= scale * 0.15
      const delta = previous ? at - previous.at : 0
      if (previous && delta > 0 && delta <= 500) {
        if (visible && previous.visible) evidence.visibleMs += delta
        if (raised && previous.raised) {
          if (at - start > evidence.heldMs) evidence = { ...evidence, atMs: start, heldMs: at - start }
        } else start = at
      } else start = at
      previous = { at, visible, raised }
    },
    result() { return { ...evidence } },
  }
}
