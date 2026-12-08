// Multi-bone weighted skinning — automated unit tests.
// Run with: node tests/skinning.test.mjs  (also executed by `npm test`).
//
// These tests exercise the pure skinning helpers in src/engine/core/skinning.js:
//   - weight normalization (sum to 1)
//   - influence packing (cap to MAX_INFLUENCES, prune negligible, re-normalize)
//   - invalid / missing influences handled safely
//   - rest-pose invariance (identity transforms + normalized weights => rest point)
//   - weighted transform correctness (known 2-bone blend => midpoint)
//   - fold-over / collapse / stretch detection
//   - anti-leakage: computeInfluenceWeights only weights allowed bones and
//     boosts the owner + hierarchy-connected neighbours.
import assert from 'node:assert/strict';
import {
    MAX_INFLUENCES, applyMat, triangleArea,
    normalizeWeights, packInfluences, weightedDeform,
    foldoverSeverity, stretchSeverity, mitigateFoldover,
    computeInfluenceWeights
} from '../src/engine/core/skinning.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const sum = arr => arr.reduce((s, it) => s + it.w, 0);

console.log('Multi-bone weighted skinning tests');

test('MAX_INFLUENCES is 4', () => {
    assert.equal(MAX_INFLUENCES, 4);
});

test('applyMat transforms a point with translation', () => {
    assert.deepEqual(applyMat([1, 0, 0, 1, 5, 7], 2, 3), [7, 10]);
    assert.deepEqual(applyMat([2, 0, 0, 2, 0, 0], 3, 4), [6, 8]);
});

test('normalizeWeights sums to 1 and discards non-positive', () => {
    const r = normalizeWeights([{ b: 0, w: 2 }, { b: 1, w: 6 }, { b: 2, w: 0 }, { b: 3, w: -1 }]);
    assert.equal(r.length, 2);
    assert.ok(close(sum(r), 1));
    // normalizeWeights preserves insertion order (only packInfluences sorts).
    const byBone = new Map(r.map(it => [it.b, it.w]));
    assert.ok(close(byBone.get(0), 0.25)); // 2/8
    assert.ok(close(byBone.get(1), 0.75)); // 6/8
});

test('normalizeWeights returns [] for all-invalid input', () => {
    assert.deepEqual(normalizeWeights([]), []);
    assert.deepEqual(normalizeWeights([{ b: 0, w: 0 }, { b: 1, w: -5 }]), []);
    assert.deepEqual(normalizeWeights([{ b: 0, w: NaN }]), []);
    assert.deepEqual(normalizeWeights(null), []);
});

test('packInfluences caps to MAX_INFLUENCES', () => {
    const r = packInfluences([
        { b: 0, w: 4 }, { b: 1, w: 3 }, { b: 2, w: 2 }, { b: 3, w: 1 }, { b: 4, w: 0.5 }
    ]);
    assert.equal(r.length, MAX_INFLUENCES);
    assert.ok(close(sum(r), 1));
    // sorted descending: 4,3,2,1 survive; 0.5 dropped
    assert.deepEqual(r.map(it => it.b), [0, 1, 2, 3]);
});

test('packInfluences prunes negligible weights below eps', () => {
    const r = packInfluences([{ b: 0, w: 5 }, { b: 1, w: 3 }, { b: 2, w: 0.00001 }], 4, 1e-4);
    assert.equal(r.length, 2);
    assert.ok(close(sum(r), 1));
    assert.deepEqual(r.map(it => it.b), [0, 1]);
});

test('packInfluences rejects invalid bone ids', () => {
    const r = packInfluences([{ b: -1, w: 5 }, { b: null, w: 3 }, { b: 2, w: 2 }]);
    assert.equal(r.length, 1);
    assert.equal(r[0].b, 2);
    assert.ok(close(sum(r), 1));
});

test('packInfluences returns [] when nothing survives', () => {
    assert.deepEqual(packInfluences([]), []);
    assert.deepEqual(packInfluences([{ b: 0, w: 0 }, { b: 1, w: 1e-6 }]), []);
});

test('weightedDeform returns rest point for empty influences (safe no-influence)', () => {
    assert.deepEqual(weightedDeform(10, 20, [], { 0: [1, 0, 0, 1, 5, 5] }), [10, 20]);
    assert.deepEqual(weightedDeform(10, 20, null, { 0: [1, 0, 0, 1, 5, 5] }), [10, 20]);
});

test('weightedDeform rest-pose invariance: identity transforms => rest point', () => {
    const I = [1, 0, 0, 1, 0, 0];
    const inf = [{ b: 0, w: 0.4 }, { b: 1, w: 0.3 }, { b: 2, w: 0.3 }];
    const r = weightedDeform(37, 51, inf, { 0: I, 1: I, 2: I });
    assert.ok(close(r[0], 37));
    assert.ok(close(r[1], 51));
});

test('weightedDeform: 50/50 blend of two pure translations is the midpoint', () => {
    // bone 0 translates by (+10, 0), bone 1 by (+0, +20)
    const t0 = [1, 0, 0, 1, 10, 0];
    const t1 = [1, 0, 0, 1, 0, 20];
    const r = weightedDeform(0, 0, [{ b: 0, w: 0.5 }, { b: 1, w: 0.5 }], { 0: t0, 1: t1 });
    assert.ok(close(r[0], 5));  // 0.5*10 + 0.5*0
    assert.ok(close(r[1], 10)); // 0.5*0 + 0.5*20
});

test('weightedDeform: unnormalized inputs are normalized internally', () => {
    const t0 = [1, 0, 0, 1, 10, 0];
    const t1 = [1, 0, 0, 1, 0, 20];
    const r = weightedDeform(0, 0, [{ b: 0, w: 3 }, { b: 1, w: 1 }], { 0: t0, 1: t1 });
    assert.ok(close(r[0], 7.5)); // 0.75*10
    assert.ok(close(r[1], 5));   // 0.25*20
});

test('weightedDeform: missing transform for one bone renormalizes over the rest', () => {
    const t0 = [1, 0, 0, 1, 10, 0];
    // bone 1 has no transform entry; bone 2 translates by (+0, +20)
    const r = weightedDeform(0, 0, [{ b: 0, w: 0.5 }, { b: 1, w: 0.25 }, { b: 2, w: 0.25 }], { 0: t0, 2: [1, 0, 0, 1, 0, 20] });
    // used weights: 0.5 + 0.25 = 0.75 -> renormalized: bone0=2/3, bone2=1/3
    assert.ok(close(r[0], 10 * 2 / 3));
    assert.ok(close(r[1], 20 * 1 / 3));
});

test('triangleArea is signed', () => {
    assert.ok(triangleArea([0, 0], [1, 0], [0, 1]) > 0);
    assert.ok(triangleArea([0, 0], [0, 1], [1, 0]) < 0);
    assert.ok(close(triangleArea([0, 0], [1, 0], [2, 0]), 0)); // degenerate
});

test('foldoverSeverity: flipped triangle is high, fine triangle is zero', () => {
    assert.ok(foldoverSeverity(10, -10) > 0.5);
    assert.equal(foldoverSeverity(10, 10), 0);
    assert.ok(foldoverSeverity(10, -0.01) > 0.5); // tiny flip still flagged
});

test('foldoverSeverity: collapsed triangle is flagged', () => {
    assert.ok(foldoverSeverity(10, 0.001) > 0.5);
    // 5 vs ref 10: same orientation, not collapsed (5 > 10*0.06=0.6) => no severity.
    assert.equal(foldoverSeverity(10, 5), 0);
});

test('stretchSeverity: extreme stretch and compression are flagged', () => {
    const rest = [[0, 0], [1, 0], [0, 1]];
    const stretched = [[0, 0], [10, 0], [0, 1]];
    const compressed = [[0, 0], [0.1, 0], [0, 1]];
    assert.ok(stretchSeverity(rest, stretched) > 0);
    assert.ok(stretchSeverity(rest, compressed) > 0);
    assert.equal(stretchSeverity(rest, rest), 0);
});

test('mitigateFoldover blends toward rest by k', () => {
    assert.deepEqual(mitigateFoldover([10, 10], [0, 0], 0), [10, 10]);
    assert.deepEqual(mitigateFoldover([10, 10], [0, 0], 1), [0, 0]);
    assert.deepEqual(mitigateFoldover([10, 10], [0, 0], 0.5), [5, 5]);
    // clamped
    assert.deepEqual(mitigateFoldover([10, 10], [0, 0], 5), [0, 0]);
    assert.deepEqual(mitigateFoldover([10, 10], [0, 0], -1), [10, 10]);
});

test('computeInfluenceWeights: owner gets the largest weight', () => {
    const bones = [
        { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 3 },
        { h: [10, 0], t: [20, 0], p: 0, autoHalfWidth: 3 }
    ];
    const raw = computeInfluenceWeights(2, 0, bones, [0, 1], { owner: 0, jointBlend: 4 });
    const packed = packInfluences(raw, 4, 1e-4);
    assert.equal(packed[0].b, 0);
    assert.ok(packed[0].w >= 0.5);
    assert.ok(close(sum(packed), 1));
});

test('computeInfluenceWeights: disallowed bones never receive weight (anti-leakage)', () => {
    // Two unrelated, parallel bones (e.g. an arm and a leg near each other).
    const bones = [
        { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 3 },   // arm
        { h: [0, 10], t: [10, 10], p: -1, autoHalfWidth: 3 }  // leg, not connected
    ];
    // Only the arm is allowed; the leg must not appear even though it is close.
    const raw = computeInfluenceWeights(5, 0, bones, [0], { owner: 0, jointBlend: 4 });
    assert.equal(raw.length, 1);
    assert.equal(raw[0].b, 0);
});

test('computeInfluenceWeights: hierarchy-connected bone gets a boost over a sibling', () => {
    const bones = [
        { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 3 },   // 0 parent
        { h: [10, 0], t: [20, 0], p: 0, autoHalfWidth: 3 },   // 1 child of 0
        { h: [0, 0], t: [0, 10], p: 0, autoHalfWidth: 3 }     // 2 sibling, also child of 0
    ];
    // Vertex at the shared joint (10,0) region: child(1) is connected to owner(0).
    const raw = computeInfluenceWeights(9, 0, bones, [0, 1, 2], { owner: 0, jointBlend: 4 });
    const byBone = new Map(raw.map(it => [it.b, it.w]));
    // child of owner (bone 1) should outweigh the non-connected sibling (bone 2)
    // at the same Euclidean distance, thanks to the connectivity boost.
    assert.ok((byBone.get(1) || 0) > (byBone.get(2) || 0));
});

test('end-to-end: build vertex influences and deform at rest stays put', () => {
    const bones = [
        { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 3 },
        { h: [10, 0], t: [20, 0], p: 0, autoHalfWidth: 3 }
    ];
    const raw = computeInfluenceWeights(5, 0, bones, [0, 1], { owner: 0, jointBlend: 4 });
    const inf = packInfluences(raw, 4, 1e-4);
    assert.ok(inf.length >= 1);
    assert.ok(close(sum(inf), 1));
    // Rest pose: identity transforms -> vertex does not move.
    const I = [1, 0, 0, 1, 0, 0];
    const r = weightedDeform(5, 0, inf, { 0: I, 1: I });
    assert.ok(close(r[0], 5));
    assert.ok(close(r[1], 0));
});

test('end-to-end: rotating the parent bone moves a child-region vertex consistently', () => {
    const bones = [
        { h: [0, 0], t: [10, 0], p: -1, autoHalfWidth: 3 },
        { h: [10, 0], t: [20, 0], p: 0, autoHalfWidth: 3 }
    ];
    const raw = computeInfluenceWeights(5, 0, bones, [0, 1], { owner: 0, jointBlend: 4 });
    const inf = packInfluences(raw, 4, 1e-4);
    // 90deg rotation about (0,0): (x,y) -> (-y, x)
    const rot90 = [0, 1, -1, 0, 0, 0];
    const r = weightedDeform(5, 0, inf, { 0: rot90, 1: rot90 });
    // (5,0) rotated 90deg about origin -> (0,5); deterministic for both influences.
    assert.ok(close(r[0], 0));
    assert.ok(close(r[1], 5));
});

console.log(`\nAll ${passed} skinning tests passed.`);
