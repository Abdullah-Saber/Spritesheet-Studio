import assert from 'node:assert/strict';
import { buildInfluenceField } from '../src/engine/core/skinning.js';

const bones = [
  { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 5 },
  { h: [10, 0], t: [20, 0], p: 0, autoHalfWidth: 5 },
  { h: [0, 30], t: [10, 30], p: -1, autoHalfWidth: 5 }
];
const points = [
  { x: 8, y: 0, inside: true, owner: 0, manual: -2, allowed: [0, 1] },
  { x: 10, y: 0, inside: true, owner: 0, manual: 1, allowed: [0, 1] },
  { x: 5, y: 30, inside: true, owner: 2, manual: -2, allowed: [2] },
  { x: 15, y: 15, inside: false, owner: 0, manual: -2, allowed: [0, 1, 2] }
];
const a = buildInfluenceField(points, bones, { jointBlend: 8 });
const b = buildInfluenceField(points, bones, { jointBlend: 8 });
assert.deepEqual(a, b, 'field rebuild must be deterministic');
assert.ok(a.vertices[0].length >= 1);
assert.ok(a.vertices[0].length <= 4);
assert.ok(Math.abs(a.vertices[0].reduce((s, q) => s + q.w, 0) - 1) < 1e-9);
assert.deepEqual(a.vertices[1], [{ b: 1, w: 1 }], 'manual assignment wins');
assert.deepEqual(a.vertices[2], [{ b: 2, w: 1 }], 'disconnected allowed gate prevents leakage');
assert.deepEqual(a.vertices[3], [], 'outside silhouette receives no influence');
assert.equal(a.stats.multiInfluenceVertices, 1, 'joint overlap is counted');

const overlap = buildInfluenceField([
  { x: 10, y: 0, inside: true, owner: 0, manual: -2, allowed: [0, 1] }
], bones, { jointBlend: 12, ownerBoost: 1 });
assert.ok(overlap.vertices[0].length > 1, 'joint should produce multiple influences');
assert.ok(overlap.stats.multiInfluenceVertices === 1);
const explicitNone = buildInfluenceField([
  { x: 4, y: 0, inside: true, owner: 0, manual: -1, allowed: [0, 1] }
], bones);
assert.deepEqual(explicitNone.vertices[0], [], 'explicit -1 remains unassigned');
console.log('Influence field tests passed: normalization, manual precedence, isolation, outside gating, determinism, joint overlap.');
