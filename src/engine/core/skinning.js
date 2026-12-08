/** Pure multi-bone skinning helpers.
 *
 *  Influence representation
 *  ------------------------
 *  A mesh vertex carries `inf = [{ b: <boneIndex>, w: <weight> }, ...]`.
 *  Up to MAX_INFLUENCES (4) significant influences are kept per vertex. For
 *  any vertex that owns at least one valid influence the stored weights sum
 *  to exactly 1 (within floating point tolerance). Vertices with no valid
 *  influence carry an empty array and must be left at their rest pose by
 *  the deformer (weightedDeform returns the rest point unchanged for them).
 *
 *  Design notes
 *  ------------
 *  These helpers are intentionally stateless and free of DOM/canvas
 *  dependencies so they can be unit-tested in isolation (see
 *  tests/skinning.test.mjs) and reused by the mesh builder (section 08)
 *  and the weighted renderer (section 10). The weighting algorithm never
 *  assigns four nearest bones by raw Euclidean distance: the caller passes
 *  an `allowed` list that already encodes bone connectivity / hierarchy /
 *  joint proximity / silhouette gating, so weights never leak across
 *  nearby but disconnected limbs.
 */

/** Maximum significant bone influences stored per vertex. */
export const MAX_INFLUENCES = 4;

/** Apply an affine matrix m = [a,b,c,d,e,f] to a point. Returns [x', y']. */
export const applyMat = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Signed area of a triangle. Positive = counter-clockwise, negative = flipped. */
export const triangleArea = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Normalize a list of {b,w} influences so the weights sum to 1.
 *  Non-finite or non-positive weights are discarded. Returns a new array;
 *  empty/all-invalid input returns [] (caller must handle the no-influence
 *  case by leaving the vertex at its rest pose). */
export const normalizeWeights = infs => {
    if (!Array.isArray(infs) || !infs.length) return [];
    let sum = 0;
    const out = [];
    for (const it of infs) {
        if (!it) continue;
        const w = Number.isFinite(it.w) ? it.w : 0;
        if (w > 0) {
            out.push({ b: it.b, w });
            sum += w;
        }
    }
    if (sum < 1e-12) return [];
    for (const it of out) it.w /= sum;
    return out;
};

/** Sort by weight descending, drop negligible weights (< eps), cap to `max`,
 *  and re-normalize so the survivors sum to 1. Returns [] when no influence
 *  survives (the caller must then handle the vertex as a no-influence vertex
 *  or fall back to a single owner). */
export const packInfluences = (infs, max = MAX_INFLUENCES, eps = 1e-4) => {
    if (!Array.isArray(infs) || !infs.length) return [];
    const cleaned = [];
    for (const it of infs) {
        if (!it) continue;
        const b = it.b;
        if (b === undefined || b === null || b < 0) continue;
        const w = Number.isFinite(it.w) ? it.w : 0;
        if (w <= eps) continue;
        cleaned.push({ b, w });
    }
    cleaned.sort((a, b) => b.w - a.w);
    const capped = cleaned.slice(0, Math.max(1, max));
    return normalizeWeights(capped);
};

/** Weighted skinning deform of a rest-pose point.
 *  `influences` = [{b,w}] (need not be pre-normalized; normalized internally).
 *  `transforms` = array indexed by bone id; transforms[b] is an affine matrix
 *  or null/undefined (skipped, treated as zero contribution).
 *  Empty influences => the rest point is returned unchanged (safe handling of
 *  vertices with no valid influence, e.g. outside the silhouette). */
export const weightedDeform = (restX, restY, influences, transforms) => {
    if (!Array.isArray(influences) || !influences.length) return [restX, restY];
    const norm = normalizeWeights(influences);
    if (!norm.length) return [restX, restY];
    let px = 0, py = 0, used = 0;
    for (const it of norm) {
        const m = transforms && transforms[it.b];
        if (!m) continue;
        px += (m[0] * restX + m[2] * restY + m[4]) * it.w;
        py += (m[1] * restX + m[3] * restY + m[5]) * it.w;
        used += it.w;
    }
    if (used < 1e-6) return [restX, restY];
    // If some referenced transforms were missing, renormalize over the used
    // subset so the result stays stable instead of collapsing toward origin.
    if (used < 1 - 1e-6) {
        px /= used;
        py /= used;
    }
    return [px, py];
};

/** Fold-over severity in [0,1] for one triangle.
 *  ref/new are signed triangle areas (see triangleArea). A flipped
 *  orientation yields high severity; a near-collapse (same orientation but
 *  |new| << |ref|) yields a scaled severity; otherwise 0. */
export const foldoverSeverity = (refArea, newArea) => {
    const r = Math.abs(refArea), n = Math.abs(newArea);
    if (r < 1e-9) return 0;
    if (refArea * newArea < 0) {
        // Flipped orientation. Full severity, eased when the flip is tiny.
        return 0.5 + 0.5 * Math.min(1, n / r);
    }
    if (n < r * 0.06) {
        // Collapsed but same orientation.
        return Math.max(0, 1 - n / (r * 0.06));
    }
    return 0;
};

/** Excessive stretch / compression severity in [0,1] for one triangle.
 *  ref and neu are arrays of three points. Returns the worst edge-length
 *  ratio deviation beyond a safe [0.35, 2.6] band. */
export const stretchSeverity = (ref, neu) => {
    const edges = [[0, 1], [1, 2], [2, 0]];
    let worst = 0;
    for (const [a, b] of edges) {
        const rl = Math.hypot(ref[a][0] - ref[b][0], ref[a][1] - ref[b][1]);
        const nl = Math.hypot(neu[a][0] - neu[b][0], neu[a][1] - neu[b][1]);
        if (rl < 1e-6) continue;
        const ratio = nl / rl;
        if (ratio > 2.6) worst = Math.max(worst, Math.min(1, (ratio - 2.6) / 1.4));
        else if (ratio < 0.35) worst = Math.max(worst, Math.min(1, (0.35 - ratio) / 0.35));
    }
    return worst;
};

/** Blend a posed point toward its rest pose by factor k (clamped to [0,1]). */
export const mitigateFoldover = (posed, rest, k) => {
    const k2 = Math.max(0, Math.min(1, k));
    return [posed[0] * (1 - k2) + rest[0] * k2, posed[1] * (1 - k2) + rest[1] * k2];
};

/** Compute raw (unnormalized) bone weights for a point.
 *  `bones`   = array of { h:[x,y], t:[x,y], p:<parentIndex|neg>,
 *              autoHalfWidth:<px>, rw:<range> }.
 *  `allowed` = array of bone indices to consider. The caller is expected to
 *              restrict this to hierarchy-connected bones near a shared joint
 *              (and gated by the silhouette), which is what prevents leakage
 *              across disconnected limbs. This function only turns that
 *              connectivity decision into smooth weights.
 *  opts      = { owner, ownerBoost=2.8, connectivityBoost=1.15, jointBlend }.
 *              `owner` is the bone index that owns the pixel/vertex; it gets
 *              an extra boost so manual edits and corridor ownership win over
 *              neighbouring joints. Direct parent/child of the owner get a
 *              smaller connectivity boost to keep joint transitions smooth.
 *  Returns [{b, w}] with w > 0, unnormalized. Pass through packInfluences to
 *  finalize. */
export const computeInfluenceWeights = (px, py, bones, allowed, opts = {}) => {
    const ownerBoost = opts.ownerBoost ?? 2.8;
    const connBoost = opts.connectivityBoost ?? 1.15;
    const jointBlend = opts.jointBlend ?? 0;
    const owner = opts.owner;
    const ownerBone = (owner !== undefined && owner >= 0) ? bones[owner] : null;
    const out = [];
    for (const bi of allowed) {
        const q = bones[bi];
        if (!q || !q.h || !q.t) continue;
        const half = Math.max(2, q.autoHalfWidth || 3);
        const dx = q.t[0] - q.h[0], dy = q.t[1] - q.h[1];
        const len2 = dx * dx + dy * dy || 1;
        // Project the point onto the bone segment and clamp to [0,1] so the
        // distance is measured to the segment, not the infinite line.
        let t = ((px - q.h[0]) * dx + (py - q.h[1]) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const perp = Math.hypot(px - q.h[0] - t * dx, py - q.h[1] - t * dy);
        const d = perp / half;
        const sigma = Math.max(0.28, jointBlend / Math.max(5, half));
        let w = Math.exp(-0.5 * (d / sigma) * (d / sigma));
        if (w <= 1e-8) continue;
        if (bi === owner) w *= ownerBoost;
        if (ownerBone && (q.p === owner || ownerBone.p === bi)) w *= connBoost;
        // Decay influence past the bone tips so a vertex lying beyond a tail
        // does not cling to a bone it only neighbours in projection.
        w /= 1 + Math.max(0, -t) * 1.8 + Math.max(0, t - 1) * 1.8;
        if (w > 0) out.push({ b: bi, w });
    }
    return out;
};
