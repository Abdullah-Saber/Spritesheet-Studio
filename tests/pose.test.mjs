import assert from 'node:assert/strict';
import { classifySourcePose } from '../src/engine/core/pose.js';

const arm = (shoulderY, endY, shoulderX, endX) => ({ shoulderY, endY, shoulderX, endX });
const t = classifySourcePose({ bodyH: 100, arms: [arm(40, 40, 40, 10), arm(40, 40, 60, 90)], legBend: .1, hipY: 58, expectedHipY: 58 });
assert.equal(t.type, 't');
assert.ok(t.confidence > .5);
const a = classifySourcePose({ bodyH: 100, arms: [arm(40, 52, 40, 15), arm(40, 52, 60, 85)], legBend: .1, hipY: 58, expectedHipY: 58 });
assert.equal(a.type, 'a');
const neutral = classifySourcePose({ bodyH: 100, arms: [arm(40, 90, 40, 42), arm(40, 90, 60, 58)], legBend: .1, hipY: 58, expectedHipY: 58 });
assert.equal(neutral.type, 'neutral');
const crouch = classifySourcePose({ bodyH: 100, arms: [arm(40, 40, 40, 10), arm(40, 40, 60, 90)], legBend: .55, hipY: 70, expectedHipY: 58 });
assert.equal(crouch.type, 'crouched');
const ambiguous = classifySourcePose({ bodyH: 100, arms: [arm(40, 55, 40, 45)], legBend: .1, hipY: 58, expectedHipY: 58 });
assert.equal(ambiguous.type, 'custom');
console.log('Pose tests passed: T, A, neutral, crouched, and ambiguous source poses.');
