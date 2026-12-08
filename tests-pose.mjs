import assert from 'node:assert/strict'
import test from 'node:test'
import { matchPose, measureRaisedHand, poseHold } from './src/services/poseMatching.ts'

const points = {11:{x:.38,y:.52},12:{x:.61,y:.52},13:{x:.37,y:.66},15:{x:.35,y:.78},14:{x:.64,y:.41},16:{x:.65,y:.24}}
const rule = {points, side:'right', mirrorAllowed:false}

test('保持正确姿势满一秒才抓拍，失去匹配会重置', () => {
  const recognized = matchPose(rule, points)
  assert.equal(recognized.ready, true)
  const first = poseHold(undefined, recognized.ready, 100)
  assert.equal(poseHold(first.since, true, 1099).capture, false)
  assert.equal(poseHold(first.since, true, 1100).capture, true)
  assert.equal(poseHold(first.since, false, 1100).since, undefined)
})
test('不同体型与画面比例缩放、错误左右手和关键点被遮挡', () => {
  const scaled = Object.fromEntries(Object.entries(points).map(([id,p]) => [id,{x:p.x*.8+.1,y:p.y*.8+.04}]))
  assert.equal(matchPose(rule, scaled).ready, true)
  const mirrored = Object.fromEntries([[11,12],[12,11],[13,14],[14,13],[15,16],[16,15]].map(([a,b]) =>
    [a,{x:1-points[b].x,y:points[b].y}]))
  assert.match(matchPose(rule,mirrored).hint,/右手/)
  assert.equal(matchPose({...rule,mirrorAllowed:true},mirrored).ready,true)
  const occluded = {...points}
  delete occluded[16]
  assert.equal(matchPose(rule,occluded).ready,false)
})

test('举手计时不累计换手、遮挡或冻结画面的时间', () => {
  const right = measureRaisedHand('right')
  right.observe(points, 100)
  right.observe(points, 300)
  right.observe({}, 500)
  right.observe(points, 700)
  right.observe(points, 900)
  right.observe(points, 1100)
  right.observe(points, 2200)
  assert.deepEqual(right.result(), { atMs: 700, heldMs: 400, visibleMs: 600 })
  const left = measureRaisedHand('left')
  left.observe(points, 100)
  left.observe(points, 300)
  assert.deepEqual(left.result(), { atMs: 0, heldMs: 0, visibleMs: 200 })
})
