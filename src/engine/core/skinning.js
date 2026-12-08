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

/** Iterative, order-independent mesh fold-over / stretch mitigation.
 *  `posed` and `base` are arrays of [x,y] points indexed by vertex id (posed
 *  is mutated in place); `tris` is an array of [ia, ib, ic] vertex triples.
 *
 *  All corrections in a pass are accumulated per vertex from the unmodified
 *  pass input and applied as averaged vectors after the pass, so the result
 *  does not depend on the order in which triangles are visited.
 *
 *  opts:
 *    maxPasses   iterative stability passes (default 6)
 *    trigger     minimum severity before a triangle contributes (default 0.02)
 *    stopBelow   stop when the worst mitigation factor falls below this (default 0.05)
 *    isOutside   optional (vertexId) => boolean; triangles whose three vertices
 *                are all outside are skipped
 *  Returns the number of passes that applied corrections. */
export const mitigateMeshFoldovers = (posed, base, tris, opts = {}) => {
    const maxPasses = opts.maxPasses ?? 6;
    const trigger = opts.trigger ?? 0.02;
    const stopBelow = opts.stopBelow ?? 0.05;
    const isOutside = opts.isOutside;
    const n = posed.length;
    let applied = 0;
    for (let pass = 0; pass < maxPasses; pass++) {
        let worst = 0;
        const corrX = new Float64Array(n), corrY = new Float64Array(n), hits = new Uint32Array(n);
        for (const tri of tris) {
            const ia = tri[0], ib = tri[1], ic = tri[2];
            if (isOutside && isOutside(ia) && isOutside(ib) && isOutside(ic)) continue;
            const a = posed[ia], b = posed[ib], c = posed[ic];
            const ba = base[ia], bb = base[ib], bc = base[ic];
            const ref = triangleArea(ba, bb, bc), now = triangleArea(a, b, c);
            let sev = foldoverSeverity(ref, now);
            const st = stretchSeverity([ba, bb, bc], [a, b, c]);
            if (st > sev) sev = st;
            if (sev > trigger) {
                const k = Math.min(0.85, 0.4 + sev * 0.45);
                if (k > worst) worst = k;
                for (const id of tri) {
                    const p = posed[id], r = base[id];
                    corrX[id] += (r[0] - p[0]) * k;
                    corrY[id] += (r[1] - p[1]) * k;
                    hits[id]++;
                }
            }
        }
        if (worst < stopBelow)
            break;
        for (let i = 0; i < n; i++)
            if (hits[i])
                posed[i] = [posed[i][0] + corrX[i] / hits[i], posed[i][1] + corrY[i] / hits[i]];
        applied++;
    }
    return applied;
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
        // Project the point onto the bone segment. The clamped projection gives
        // the closest point on the segment; the raw (un-clamped) projection is
        // kept separately for tip decay below, so a vertex lying beyond a bone
        // endpoint is measured against the tip AND progressively de-weighted.
        const tRaw = ((px - q.h[0]) * dx + (py - q.h[1]) * dy) / len2;
        const t = Math.max(0, Math.min(1, tRaw));
        const perp = Math.hypot(px - q.h[0] - t * dx, py - q.h[1] - t * dy);
        const d = perp / half;
        const sigma = Math.max(0.28, jointBlend / Math.max(5, half));
        let w = Math.exp(-0.5 * (d / sigma) * (d / sigma));
        if (w <= 1e-8) continue;
        if (bi === owner) w *= ownerBoost;
        if (ownerBone && (q.p === owner || ownerBone.p === bi)) w *= connBoost;
        // Tip decay from the raw projection: a vertex beyond either endpoint
        // receives progressively less weight instead of clinging to a segment
        // it only neighbours in projection.
        w /= 1 + Math.max(0, -tRaw) * 1.8 + Math.max(0, tRaw - 1) * 1.8;
        if (w > 0) out.push({ b: bi, w });
    }
    return out;
};

/** Build a deterministic continuous influence field for mesh points. */
export const buildInfluenceField = (points, bones, opts = {}) => {
    const max = opts.maxInfluences ?? MAX_INFLUENCES;
    const jointBlend = opts.jointBlend ?? 8;
    const ownerBoost = opts.ownerBoost ?? 1.35;
    const connectivityBoost = opts.connectivityBoost ?? 1.18;
    const vertices = [], byBone = bones.map(() => ({ vertices: 0, weightSum: 0, maxWeight: 0,
        bounds: { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity } }));
    let influenced = 0, multi = 0, weightSum = 0;
    for (const p of points) {
        let inf = [];
        const owner = Number.isInteger(p.owner) ? p.owner : -1;
        if (p.inside && p.manual !== -1) {
            if (Number.isInteger(p.manual) && p.manual >= 0 && p.manual < bones.length)
                inf = [{ b: p.manual, w: 1 }];
            else {
                const allowed = Array.isArray(p.allowed) ? p.allowed : bones.map((_, i) => i);
                inf = packInfluences(computeInfluenceWeights(p.x, p.y, bones, allowed, {
                    owner, ownerBoost, connectivityBoost, jointBlend
                }), max, opts.epsilon ?? 1e-4);
                if (!inf.length && owner >= 0) inf = [{ b: owner, w: 1 }];
            }
        }
        vertices.push(inf);
        if (!inf.length) continue;
        influenced++;
        if (inf.length > 1) multi++;
        for (const it of inf) {
            const q = byBone[it.b];
            if (!q) continue;
            q.vertices++; q.weightSum += it.w; q.maxWeight = Math.max(q.maxWeight, it.w);
            q.bounds.minX = Math.min(q.bounds.minX, p.x); q.bounds.minY = Math.min(q.bounds.minY, p.y);
            q.bounds.maxX = Math.max(q.bounds.maxX, p.x); q.bounds.maxY = Math.max(q.bounds.maxY, p.y);
            weightSum += it.w;
        }
    }
    for (const q of byBone) {
        q.averageWeight = q.vertices ? q.weightSum / q.vertices : 0;
        q.bounds = q.vertices ? { x: q.bounds.minX, y: q.bounds.minY,
            width: q.bounds.maxX - q.bounds.minX, height: q.bounds.maxY - q.bounds.minY } : null;
        delete q.weightSum;
    }
    return { vertices, stats: { totalVertices: points.length, influencedVertices: influenced,
        multiInfluenceVertices: multi, averageWeight: influenced ? weightSum / influenced : 0, byBone } };
};
