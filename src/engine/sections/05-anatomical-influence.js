/* ============================================================================
     * 05 · ANATOMICAL INFLUENCE MODEL
     *    Bone classification, variable-width support, anatomical corridors, and
     *    pixel ownership. This subsystem produces the final influence labels.
     * ============================================================================ */
    /* 05.1 · Bone profile measurement */
    /* Measure each bone's cross-section by scanning perpendicular to its axis.
       Improved: 11 samples, gap tolerance 2 (tolerates antialiased edges),
       outlier rejection around the median, and an in-silhouette check that flags
       bones whose centerline runs through empty space. */
    function boneKind(b) {
        const r = String(b.r || '').toLowerCase(), n = String(b.n || '').toLowerCase();
        if (r === 'body' || /torso|spine|body|chest/.test(n))
            return 'torso';
        if (r === 'head' || /head|neck|skull/.test(n))
            return 'head';
        if (r === 'elbow' || /forearm|lower.?arm|elbow/.test(n))
            return 'forearm';
        if (r === 'arm' || r === 'arm2' || /upper.?arm|arm[lr]?$/.test(n))
            return 'arm';
        if (r === 'leg' || /thigh|upper.?leg/.test(n))
            return 'thigh';
        if (r === 'knee' || /shin|calf|lower.?leg|knee/.test(n))
            return 'shin';
        if (/pelvis|hip/.test(n))
            return 'pelvis';
        if (r === 'flap' || /wing|fin/.test(n))
            return 'wing';
        if (r === 'wave' || /tail|tentacle|chain/.test(n))
            return 'chain';
        return 'generic';
    }
    function boneClassHalfCap(b, W, H) {
        const bw = Math.max(8, (rigAnalysis?.bounds?.maxX ?? W - 1) - (rigAnalysis?.bounds?.minX ?? 0) + 1);
        const caps = { torso: bw * .23, head: bw * .40, arm: bw * .10, forearm: bw * .10, thigh: bw * .112, shin: bw * .105, pelvis: bw * .16, wing: bw * .13, chain: bw * .11, generic: bw * .12 };
        return Math.max(2.5, Math.min(H * .16, caps[boneKind(b)] || caps.generic));
    }
    /* Measure a variable-width cross-section profile along each bone. The old
       single median could mistake a connected shoulder/hip silhouette for the
       width of a limb. These local samples are capped by role-aware anatomical
       priors and then smoothed, so every bone gets its own narrow corridor. */
    function measureBoneProfile(b) {
        const W = spr.width, H = spr.height, dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], len = Math.hypot(dx, dy);
        if (len < 2)
            return { half: Math.max(2, H * .018), confidence: .12, samples: 0, min: 0, max: 0, inside: false, profile: [] };
        const nx = -dy / len, ny = dx / len, vals = [], profile = [];
        let hit = 0, insideCount = 0;
        const cap = boneClassHalfCap(b, W, H);
        const scan = (cx, cy, sign, maxLen) => {
            let last = 0, gap = 0;
            for (let d = 1; d <= maxLen; d++) {
                const x = Math.round(cx + nx * d * sign), y = Math.round(cy + ny * d * sign);
                if (x < 0 || y < 0 || x >= W || y >= H)
                    break;
                if (A[y * W + x] > 10) {
                    last = d;
                    gap = 0;
                }
                else if (++gap > 1)
                    break;
            }
            return last;
        };
        const kind = boneKind(b), crossCap = kind === 'head' ? H * .34 : kind === 'torso' ? H * .25 : H * .15;
        const maxCross = Math.max(4, Math.min(crossCap, len * .42 + H * .045));
        const snap = Math.max(3, Math.min(H * .04, cap * .82 + 2));
        for (let k = 0; k < 17; k++) {
            const t = .08 + .84 * k / 16, px = b.h[0] + dx * t, py = b.h[1] + dy * t;
            const q = nearestOpaque(px, py, snap);
            if (q && q.distance <= snap) {
                if (A[Math.round(py) * W + Math.round(px)] > 10)
                    insideCount++;
                const a = scan(q.x, q.y, -1, maxCross), z = scan(q.x, q.y, 1, maxCross);
                const half = Math.max(2.5, Math.min(cap, (a + z + 1) / 2));
                if (a + z >= 3) {
                    vals.push(half);
                    profile.push({ t, half });
                    hit++;
                }
            }
        }
        vals.sort((a, b) => a - b);
        if (!vals.length) {
            const q = nearestOpaque((b.h[0] + b.t[0]) / 2, (b.h[1] + b.t[1]) / 2, Math.max(4, H * .025));
            return { half: Math.max(2.5, Math.min(cap, q ? cap * .55 : H * .02)), confidence: .18, samples: 0, min: 0, max: 0, inside: !!q, profile: [] };
        }
        const med = vals[Math.floor(vals.length / 2)], keep = vals.filter(w => w >= med / 1.65 && w <= med * 1.65), kept = keep.length ? keep : vals;
        const half = Math.max(2.5, Math.min(cap, kept[Math.floor(kept.length / 2)]));
        const mean = kept.reduce((a, b) => a + b, 0) / kept.length, variance = kept.reduce((a, b) => a + (b - mean) * (b - mean), 0) / kept.length;
        const variation = Math.sqrt(variance) / Math.max(1, mean), inside = insideCount >= Math.max(2, hit * .35);
        // Smooth abrupt local width spikes and keep the profile consistent with the
        // robust global estimate. This prevents one connected joint from widening a limb.
        const smoothed = profile.map((q, i) => {
            const a = profile[Math.max(0, i - 1)].half, b = profile[Math.min(profile.length - 1, i + 1)].half;
            return { t: q.t, half: Math.max(2.5, Math.min(cap * .98, (q.half * .5 + (a + b) * .25), half * 1.42)) };
        });
        return { half, confidence: Math.max(.08, Math.min(.98, (hit / 17) * Math.max(.25, 1 - variation * .45) * (inside ? 1 : .65))), samples: hit, min: Math.min(...kept), max: Math.max(...kept), inside, profile: smoothed };
    }
    function profileHalfAt(b, t) {
        const p = b.influenceProfile;
        if (!p || !p.length)
            return b.autoHalfWidth || 3;
        if (t <= p[0].t)
            return p[0].half;
        if (t >= p[p.length - 1].t)
            return p[p.length - 1].half;
        for (let i = 1; i < p.length; i++)
            if (t <= p[i].t) {
                const a = p[i - 1], z = p[i], u = (t - a.t) / (z.t - a.t || 1);
                return a.half + (z.half - a.half) * u;
            }
        return b.autoHalfWidth || 3;
    }
    function boneProjection(b, x, y) {
        const dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], ll = dx * dx + dy * dy || 1, len = Math.sqrt(ll);
        const t = ((x - b.h[0]) * dx + (y - b.h[1]) * dy) / ll;
        const perp = Math.abs((x - b.h[0]) * dy - (y - b.h[1]) * dx) / len;
        return { t, perp, len };
    }
    function calibrateRigInfluence() {
        bones.forEach(b => {
            const q = measureBoneProfile(b);
            b.autoHalfWidth = q.half;
            b.influenceConfidence = q.confidence;
            b.influenceSamples = q.samples;
            b.insideSilhouette = q.inside;
            b.influenceProfile = q.profile;
            const dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], len = Math.max(1e-3, Math.hypot(dx, dy));
            b.ax = dx / len;
            b.ay = dy / len;
            b.alen = len;
            if (!Number.isFinite(b.rw))
                b.rw = 1;
        });
        const widths = bones.map(b => b.autoHalfWidth || 1).sort((a, b) => a - b), median = widths.length ? widths[Math.floor(widths.length / 2)] : 1;
        bones.forEach(b => {
            // Width is descriptive. It no longer grants a bone permission to roam over
            // the whole connected silhouette; actual reach is clipped by its corridor.
            b.autoRangeFactor = Math.max(.72, Math.min(1.08, Math.sqrt((b.autoHalfWidth || median) / Math.max(1, median))));
            b.corridorScale = ({ torso: 1.16, head: 1.20, arm: 1.22, forearm: 1.28, thigh: 1.28, shin: 1.42, pelvis: 1.22, wing: 1.25, chain: 1.25, generic: 1.20 })[boneKind(b)] || 1.20;
        });
    }
    /* 05.2 · Hard anatomical support masks */
    /* Build hard anatomical support masks. A bone can only own pixels inside its
       own variable-width tube and between its joints. Direct child cores are
       subtracted from the parent away from the shared joint, preventing arms from
       dragging torso pixels and shins from swallowing thighs. */
    function buildBoneSupportMasks() {
        const W = spr.width, H = spr.height, N = W * H, soft = bones.map(() => new Uint8Array(N)), core = bones.map(() => new Uint8Array(N));
        for (let bi = 0; bi < bones.length; bi++) {
            const b = bones[bi], kind = boneKind(b), isLimb = ['arm', 'forearm', 'thigh', 'shin', 'wing', 'chain'].includes(kind);
            const rootPad = kind === 'torso' ? .20 : kind === 'head' ? .20 : kind === 'pelvis' ? .18 : .09;
            const tipPad = kind === 'forearm' ? .85 : kind === 'shin' ? .24 : kind === 'thigh' ? .12 : kind === 'head' ? .08 : kind === 'torso' ? .10 : kind === 'chain' ? .30 : .07;
            for (let i = 0; i < N; i++) {
                if (A[i] <= 10)
                    continue;
                const x = i % W, y = (i / W) | 0, q = boneProjection(b, x, y);
                if (q.t < -rootPad || q.t > 1 + tipPad)
                    continue;
                const t = Math.max(0, Math.min(1, q.t)), local = profileHalfAt(b, t);
                let radius = Math.max(3, local * (b.corridorScale || 1.20) + 1.5);
                if (['arm', 'forearm', 'thigh', 'shin', 'wing'].includes(kind))
                    radius *= 1 + .38 * Math.max(0, 1 - t / .48);
                if (kind === 'shin' && t > .72)
                    radius *= 1.18; // boots/feet flare beyond the calf axis
                if (kind === 'forearm' && t > .72)
                    radius *= 1.30; // hand / held-item attachment
                if (kind === 'head' && q.t < 0)
                    radius += W * .18 * Math.min(1, Math.max(0, -q.t / .20)); // broad hat brim at the neck end
                if (q.t < 0)
                    radius *= Math.max(.42, 1 + q.t * 2.7);
                if (q.t > 1)
                    radius *= kind === 'forearm' ? Math.max(.52, 1 - (q.t - 1) * .65) : Math.max(.35, 1 - (q.t - 1) * 1.45);
                if (q.perp <= radius) {
                    soft[bi][i] = 1;
                    if (q.perp <= Math.max(2, local * .78))
                        core[bi][i] = 1;
                }
            }
            // A humanoid head includes wide hats/hair that can be far outside a narrow
            // centerline capsule. Use the upper silhouette band, then let sibling arm
            // cores carve their own shoulder pixels out of this region below.
            if (kind === 'head') {
                const lower = Math.min(H - 1, Math.round(b.h[1] + H * .045));
                for (let y = 0; y <= lower; y++)
                    for (let x = 0; x < W; x++) {
                        const i = y * W + x;
                        if (A[i] > 10) {
                            soft[bi][i] = 1;
                            core[bi][i] = 1;
                        }
                    }
            }
        }
        // Parent/child joint separation: a child core cannot be swallowed by its parent
        // beyond a small joint disk.
        for (let ci = 0; ci < bones.length; ci++) {
            const child = bones[ci], pi = child.p;
            if (pi < 0 || pi >= bones.length)
                continue;
            const kind = boneKind(child);
            if (!['arm', 'forearm', 'thigh', 'shin', 'wing', 'chain', 'head'].includes(kind))
                continue;
            const parent = bones[pi], joint = Math.max(4, Math.min(H * .05, ((parent.autoHalfWidth || 3) + (child.autoHalfWidth || 3)) * .38));
            for (let i = 0; i < N; i++)
                if (core[ci][i]) {
                    const x = i % W, y = (i / W) | 0;
                    if (Math.hypot(x - child.h[0], y - child.h[1]) > joint)
                        soft[pi][i] = 0;
                }
        }
        // Siblings share the same parent pivot but represent different anatomical
        // branches (e.g. head vs arms, left leg vs right leg). Subtract each sibling's
        // confident core from the others, preserving only their actual joint overlap.
        for (let a = 0; a < bones.length; a++)
            for (let b = a + 1; b < bones.length; b++) {
                if (bones[a].p !== bones[b].p || bones[a].p < 0)
                    continue;
                const A0 = bones[a], B0 = bones[b], ja = Math.max(4, (A0.autoHalfWidth || 3) * .45), jb = Math.max(4, (B0.autoHalfWidth || 3) * .45);
                for (let i = 0; i < N; i++) {
                    const x = i % W, y = (i / W) | 0;
                    if (core[a][i] && Math.hypot(x - B0.h[0], y - B0.h[1]) > jb)
                        soft[b][i] = 0;
                    if (core[b][i] && Math.hypot(x - A0.h[0], y - A0.h[1]) > ja)
                        soft[a][i] = 0;
                }
            }
        return { soft, core };
    }
    class InfluenceHeap {
        constructor() { this.a = []; }
        push(d, i, b) {
            const a = this.a, n = { d, i, b };
            a.push(n);
            let k = a.length - 1;
            while (k > 0) {
                const p = (k - 1) >> 1;
                if (a[p].d <= d)
                    break;
                a[k] = a[p];
                k = p;
            }
            a[k] = n;
        }
        pop() {
            const a = this.a;
            if (!a.length)
                return null;
            const root = a[0], last = a.pop();
            if (a.length) {
                let k = 0;
                while (true) {
                    let c = k * 2 + 1;
                    if (c >= a.length)
                        break;
                    if (c + 1 < a.length && a[c + 1].d < a[c].d)
                        c++;
                    if (a[c].d >= last.d)
                        break;
                    a[k] = a[c];
                    k = c;
                }
                a[k] = last;
            }
            return root;
        }
        get length() { return this.a.length; }
    }
    /* 05.3 · Disconnected-component fallback */
    /* Disconnected details (hair strands, accessories, separated hands) are
       flood-filled into connected components and assigned as a whole to the
       bone that owns the most neighbouring territory — no per-pixel splitting. */
    function componentFallback(labels, W, H) {
        const N = W * H, visited = new Uint8Array(N), stack = [], neigh = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let i = 0; i < N; i++) {
            if (visited[i] || A[i] <= 10 || labels[i] >= 0)
                continue;
            const comp = [];
            let cx = 0, cy = 0;
            stack.length = 0;
            stack.push(i);
            visited[i] = 1;
            while (stack.length) {
                const p = stack.pop(), px = p % W, py = (p / W) | 0;
                comp.push(p);
                cx += px;
                cy += py;
                for (const [ox, oy] of neigh) {
                    const xx = px + ox, yy = py + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const ni = yy * W + xx;
                    if (!visited[ni] && A[ni] > 10 && labels[ni] < 0) {
                        visited[ni] = 1;
                        stack.push(ni);
                    }
                }
            }
            const n = comp.length;
            cx /= n;
            cy /= n;
            let best = -1, bestV = 0;
            // Only small components get per-pixel neighbour voting; large ones use the
            // centroid fallback to keep the cost predictable for big silhouettes.
            if (n <= 2500) {
                const vote = new Map();
                for (const p of comp) {
                    const px = p % W, py = (p / W) | 0;
                    for (let ry = -3; ry <= 3; ry++)
                        for (let rx = -3; rx <= 3; rx++) {
                            const xx = px + rx, yy = py + ry;
                            if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                                continue;
                            const ni = yy * W + xx;
                            if (labels[ni] >= 0) {
                                const d = Math.hypot(rx, ry) + .5;
                                vote.set(labels[ni], (vote.get(labels[ni]) || 0) + 1 / d);
                            }
                        }
                }
                for (const [b, vl] of vote)
                    if (vl > bestV) {
                        bestV = vl;
                        best = b;
                    }
            }
            if (best < 0) {
                let bd = Infinity;
                for (let b = 0; b < bones.length; b++) {
                    const q = bones[b], d = ds(cx, cy, q.h, q.t) / Math.max(.45, (q.rw || 1) * (q.autoRangeFactor || 1));
                    if (d < bd) {
                        bd = d;
                        best = b;
                    }
                }
            }
            for (const p of comp)
                labels[p] = best;
        }
    }
    /* 05.4 · Color-aware overlap resolution */
    /* v5.2 overlap resolution: when one bone's territory was cut through a colour
       part (e.g. a forearm bone whose sleeve pixels got claimed by the torso), the
       part is reassigned WHOLE to the bone whose own average colour is closest.
       That is the "الجزء اللي لونه قريب من العظمة يكسبه" rule: colour beats
       geodesic distance for overlapped clothing/limb parts. */
    /* 05.5 · Topology-aware cross-bone ownership */
    /* v5.4 topology-aware ownership for connected colours that bridge bones.
       A thick/continuous outline can be one connected RGB component around the
       whole character. Treating that component as an atomic colour part makes a
       single bone own the entire outline. Here we detect regions whose boundary
       touches several already-labelled anatomical regions, then divide ONLY
       those connector regions by a local multi-source geodesic flood. This works
       for black line-art and for outlines of any other palette colour. */
    function splitCrossBoneRegions(labels, W, H) {
        if (!regionOf || !partStats || bones.length < 2)
            return 0;
        const dirs = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [1, 1, 1.4142]];
        const topo = partStats.map(() => ({ boundary: 0, contacts: 0, contrast: 0, owners: new Map() }));
        // Measure how each connected colour part touches other regions and their
        // bone owners. Boundary-pixel ratio and colour contrast avoid splitting
        // ordinary solid fills just because they touch a joint.
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = regionOf[i];
                if (r < 0)
                    continue;
                let touched = false;
                const t = topo[r], q = i * 4;
                for (const [ox, oy] of dirs) {
                    const xx = x + ox, yy = y + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (A[j] <= 10 || regionOf[j] === r)
                        continue;
                    const owner = labels[j];
                    if (owner < 0)
                        continue;
                    touched = true;
                    t.contacts++;
                    const key = owner;
                    t.owners.set(key, (t.owners.get(key) || 0) + 1);
                    const z = j * 4;
                    t.contrast += (Math.abs(SD[q] - SD[z]) + Math.abs(SD[q + 1] - SD[z + 1]) + Math.abs(SD[q + 2] - SD[z + 2])) / 3;
                }
                if (touched)
                    t.boundary++;
            }
        const candidates = new Uint8Array(regionCount);
        let candidateCount = 0;
        for (let r = 0; r < regionCount; r++) {
            const st = partStats[r], t = topo[r];
            if (!st || st.n < Math.max(18, Math.floor(W * H * .00012)) || !t.contacts)
                continue;
            const contactRatio = t.boundary / Math.max(1, st.n), meanContrast = t.contrast / Math.max(1, t.contacts);
            const minOwner = Math.max(2, Math.ceil(t.contacts * .006));
            const owners = [...t.owners.entries()].filter(([, n]) => n >= minOwner);
            st.boundaryRatio = contactRatio;
            st.boundaryContrast = meanContrast;
            st.neighbourBoneCount = owners.length;
            // Only split convincing connector/line-art regions, not ordinary fills.
            // Three complementary signatures are used: (1) dark outline networks,
            // (2) very thin/highly elongated accents regardless of hue, and
            // (3) broad outline networks that touch many bones even when their colour
            // is not black. This keeps skin, shirt and beard fills atomic.
            const lum = st.mean[0] * .2126 + st.mean[1] * .7152 + st.mean[2] * .0722;
            const chroma = Math.max(...st.mean) - Math.min(...st.mean);
            const darkConnector = lum < 78 && chroma < 38 && contactRatio >= .12 && owners.length >= 2 && meanContrast >= 12;
            const thinConnector = st.n >= Math.max(18, Math.floor(W * .45)) && st.elong >= 5 && st.minor <= Math.max(5, H * .018) && contactRatio >= .12 && owners.length >= 2 && meanContrast >= 10;
            const broadInkNetwork = owners.length >= 4 && contactRatio >= .18 && meanContrast >= 16;
            // New: any substantial connected fill touching two anatomical territories
            // may bridge torso/arm or torso/leg even when it is not black line-art.
            const anatomicalBridge = st.n >= Math.max(22, Math.floor(W * .45)) && owners.length >= 2 && contactRatio >= .045 && meanContrast >= 7;
            // Manual region assignments always take precedence.
            if (regionOverride.has(r))
                continue;
            if (darkConnector || thinConnector || broadInkNetwork || anatomicalBridge) {
                candidates[r] = 1;
                candidateCount++;
                st._crossBone = true;
                st._crossBoneOwners = owners.map(([b]) => b);
            }
        }
        if (!candidateCount) {
            splitCrossBoneRegions.lastCount = 0;
            return 0;
        }
        const dist = new Float32Array(W * H);
        dist.fill(Infinity);
        const owner = new Int16Array(W * H);
        owner.fill(-1);
        const heap = new InfluenceHeap();
        // Seed each candidate-region boundary pixel from its adjacent, non-region
        // neighbours. Weighted local voting reduces one-pixel corner noise.
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = regionOf[i];
                if (r < 0 || !candidates[r])
                    continue;
                const votes = new Map();
                for (const [ox, oy, step] of dirs) {
                    const xx = x + ox, yy = y + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (A[j] <= 10 || regionOf[j] === r || labels[j] < 0)
                        continue;
                    const b = labels[j], weight = 1 / step;
                    votes.set(b, (votes.get(b) || 0) + weight);
                }
                if (!votes.size)
                    continue;
                let best = -1, bv = -1;
                for (const [b, n] of votes) {
                    if (n > bv + 1e-6 || (Math.abs(n - bv) <= 1e-6 && b === labels[i])) {
                        best = b;
                        bv = n;
                    }
                }
                owner[i] = best;
                dist[i] = 0;
                heap.push(0, i, best);
            }
        // Propagate ownership only inside its own connected region. Each side of a
        // continuous outline therefore follows the nearest actual body-part pixels.
        while (heap.length) {
            const cur = heap.pop(), i = cur.i, r = regionOf[i];
            if (r < 0 || !candidates[r] || owner[i] !== cur.b || cur.d > dist[i] + 1e-4)
                continue;
            const x = i % W, y = (i / W) | 0;
            for (const [ox, oy, step] of dirs) {
                const xx = x + ox, yy = y + oy;
                if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                    continue;
                const j = yy * W + xx;
                if (regionOf[j] !== r)
                    continue;
                const nd = cur.d + step;
                if (nd < dist[j] - .0001) {
                    dist[j] = nd;
                    owner[j] = cur.b;
                    heap.push(nd, j, cur.b);
                }
                else if (Math.abs(nd - dist[j]) <= .0001 && labels[j] === cur.b && owner[j] !== cur.b) {
                    owner[j] = cur.b;
                    heap.push(nd, j, cur.b);
                }
            }
        }
        let moved = 0;
        for (let i = 0; i < W * H; i++) {
            const r = regionOf[i];
            if (r >= 0 && candidates[r] && owner[i] >= 0 && labels[i] !== owner[i]) {
                labels[i] = owner[i];
                moved++;
            }
        }
        splitCrossBoneRegions.lastCount = candidateCount;
        splitCrossBoneRegions.lastMoved = moved;
        return candidateCount;
    }
    splitCrossBoneRegions.lastCount = 0;
    splitCrossBoneRegions.lastMoved = 0;
    function resolveColorOverlaps(labels, W, H) {
        if (!ch('ovlFix') || !regionOf || !partStats || !bones.length)
            return;
        const nb = bones.length;
        // 1) Bone mean colours (sampled from their confident core: pixels along the
        //    bone's own centerline strip).
        const boneCol = new Array(nb).fill(null);
        bones.forEach((b, bi) => {
            const dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], len = Math.hypot(dx, dy);
            if (len < 2) {
                boneCol[bi] = [0, 0, 0];
                return;
            }
            let r = 0, g = 0, bl = 0, n = 0;
            for (let s = 0; s <= 8; s++) {
                const t = .12 + .76 * s / 8, px = Math.round(b.h[0] + dx * t), py = Math.round(b.h[1] + dy * t);
                if (px < 0 || py < 0 || px >= W || py >= H)
                    continue;
                const i = py * W + px;
                if (A[i] <= 10)
                    continue;
                r += SD[i * 4];
                g += SD[i * 4 + 1];
                bl += SD[i * 4 + 2];
                n++;
            }
            boneCol[bi] = n ? [r / n, g / n, bl / n] : null;
        });
        if (boneCol.some(c => !c))
            return;
        // 2) For every colour part, find the bones that own a share of it.
        const shares = Array.from({ length: regionCount }, () => new Map());
        for (let i = 0; i < W * H; i++) {
            const r = regionOf[i];
            if (r < 0)
                continue;
            const lb = labels[i];
            if (lb >= 0)
                shares[r].set(lb, (shares[r].get(lb) || 0) + 1);
        }
        const totalPx = new Uint32Array(regionCount);
        for (let r = 0; r < regionCount; r++) {
            let s = 0;
            for (const c of shares[r].values())
                s += c;
            totalPx[r] = s;
        }
        // 3) Reassign parts that are split across bones: the part goes to the bone
        //    with the closest mean colour (min distance wins; ties keep majority).
        const colorDist = (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3;
        let moves = 0;
        for (let r = 0; r < regionCount; r++) {
            const st = partStats[r];
            if (!st || st.n < 12 || st._tiny)
                continue;
            if (shares[r].size < 2)
                continue; // untouched parts keep their labels
            const ov = regionOverride.get(r);
            if (ov !== undefined && ov < nb)
                continue; // user pinned
            if (st._crossBone)
                continue; // locally partitioned connector/linework
            let best = -1, bd = 1e9, maj = -1, mc = 0;
            for (const [bi, c] of shares[r]) {
                if (c > mc) {
                    mc = c;
                    maj = bi;
                }
            }
            for (const bi of shares[r].keys()) {
                const d = colorDist(st.mean, boneCol[bi]);
                if (d < bd) {
                    bd = d;
                    best = bi;
                }
            }
            if (best < 0 || best === maj)
                continue;
            // Only override when the colour signal is decisive (the part's colour is
            // clearly closer to the winning bone than to the current majority owner).
            const dMaj = colorDist(st.mean, boneCol[maj]);
            if (bd < dMaj - 14) {
                for (let i = 0; i < W * H; i++)
                    if (regionOf[i] === r)
                        labels[i] = best;
                moves++;
            }
        }
        bones.forEach((b, bi) => { if (b._ovMoves === undefined)
            b._ovMoves = 0; });
        // expose for the report
        resolveColorOverlaps.lastMoves = moves;
    }
    /* 05.6 · Thin-part completion */
    /* v5.2 thin-part completion: thin elongated parts (sword, wand, hair strand,
       antenna, tail tip) and small dangling components attach to the bone whose
       axis is most parallel to their own principal axis, not merely the nearest.
       This is what keeps a diagonal sword moving with the diagonal forearm. */
    function completeThinParts(labels, W, H) {
        if (!ch('thinFix') || !regionOf || !partStats || !bones.length)
            return;
        const nb = bones.length;
        // Pixels still unlabelled after the geodesic pass + components of clearly
        // thin parts that touch exactly one bone get "grown" along the part's axis:
        // every pixel of the part follows the bone whose direction best matches.
        let fixed = 0;
        // 1) Reassign whole thin parts to the bone parallel to their major axis.
        for (let r = 0; r < regionCount; r++) {
            const st = partStats[r];
            if (!st || st.n < 6 || st._crossBone)
                continue;
            const ov = regionOverride.get(r);
            if (ov !== undefined && ov < nb)
                continue;
            const thin = st.elong > 2.2 && st.minor < Math.max(6, H * .055);
            if (!thin)
                continue;
            // Bones sharing this part currently:
            const owners = new Map();
            for (let i = 0; i < W * H; i++)
                if (regionOf[i] === r && labels[i] >= 0)
                    owners.set(labels[i], (owners.get(labels[i]) || 0) + 1);
            if (!owners.size)
                continue;
            if (owners.size === 1) { // whole part already with one bone: keep, but verify parallel ownership below tip
                continue;
            }
            // Pick the bone whose axis is most parallel to the part's principal axis.
            let best = -1, bestScore = -1e9;
            for (const bi of owners.keys()) {
                const b = bones[bi], ax = b.ax || 0, ay = b.ay || 0;
                const dot = Math.abs(ax * st.axis[0] + ay * st.axis[1]);
                const share = owners.get(bi) / st.n;
                const score = dot * 1.4 + share * .6;
                if (score > bestScore) {
                    bestScore = score;
                    best = bi;
                }
            }
            if (best >= 0) {
                for (let i = 0; i < W * H; i++)
                    if (regionOf[i] === r)
                        labels[i] = best;
                fixed++;
            }
        }
        // 2) Rim dilation: 1px ring of unlabelled opaque pixels next to a labelled
        //    pixel of a thin part inherits that bone (kills hairline cut-offs).
        const next = new Int16Array(labels);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (A[i] <= 10 || labels[i] >= 0)
                    continue;
                const r = regionOf[i];
                const isThinRim = r >= 0 && partStats[r] && (partStats[r].elong > 1.8 || partStats[r].n < 24);
                if (!isThinRim)
                    continue;
                for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const xx = x + ox, yy = y + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (labels[j] >= 0) {
                        next[i] = labels[j];
                        fixed++;
                        break;
                    }
                }
            }
        labels.set(next);
        completeThinParts.lastFixed = fixed;
    }
    /* 05.7 · Swing-limit analysis */
    /* v5.2 swing limits: for each bone with a parent, estimate how far it can
       rotate before its region would detach from the parent's region or fold
       into the body. Uses the body's own bounding ellipse around the pivot:
       the angular half-window inside which the bone's tip stays within the
       body envelope. Conservative (clamped to ±60°) because pixel evidence at
       sprite resolution is coarse. */
    function computeSwingLimits() {
        swingLimits = null;
        if (!ch('clSwing') || !bones.length || !spr)
            return;
        const W = spr.width, H = spr.height;
        swingLimits = bones.map(b => {
            if (b.p < 0 || !bones[b.p] || b.free)
                return null;
            const hx = b.h[0], hy = b.h[1];
            const dx = b.t[0] - hx, dy = b.t[1] - hy, len = Math.hypot(dx, dy);
            if (len < 3)
                return null;
            const body = rigAnalysis && rigAnalysis.bounds;
            const bw = Math.max(8, (body ? body.maxX - body.minX : W) * .55), bl = Math.max(8, (body ? body.maxY - body.minY : H) * .55);
            const bcx = body ? (body.minX + body.maxX) / 2 : W / 2, bcy = body ? (body.minY + body.maxY) / 2 : H / 2;
            const a0 = Math.atan2(dy, dx);
            // Half-window: the arc from the pivot that keeps the tip inside a generous
            // ellipse centred near the body centre. Bigger limbs get a tighter window.
            const reach = Math.hypot(bcx - hx, bcy - hy);
            const tipEll = Math.hypot(bw * Math.cos(a0), bl * Math.sin(a0));
            let amax = Math.PI * .33;
            if (tipEll > 2)
                amax = Math.max(.3, Math.min(1.05, Math.asin(Math.max(0, Math.min(1, tipEll / Math.max(1, len))))));
            return { min: -amax, max: amax };
        });
    }
    /* Clamp a raw animation angle into the bone's safe swing window. */
    function clampSwing(bi, angle) {
        if (!swingLimits || !swingLimits[bi])
            return angle;
        const q = swingLimits[bi];
        return Math.max(q.min, Math.min(q.max, angle));
    }
    /* 05.8 · Multi-source influence propagation */
    /* Multi-source Dijkstra with anisotropic cost and joint/tip penalties.
       - Anisotropy: moving along the bone's axis is cheap, moving perpendicular
         is expensive, so each bone claims its own limb strip before spreading
         sideways. This keeps parallel limbs (two legs, two arms) separated.
       - Joint barrier: a child bone is penalised for claiming pixels beyond its
         head pivot (into the parent), so it cannot swallow the parent's region.
       - Tip penalty: claiming pixels beyond the bone's tail is mildly penalised,
         letting a hand still attach to a forearm tip but not bleed far past it. */
    function buildSmartInfluenceMap() {
        const W = spr.width, H = spr.height, N = W * H, nb = bones.length, labels = new Int16Array(N);
        labels.fill(-1);
        const dist = new Float32Array(N);
        dist.fill(Infinity);
        const seedQuality = new Float32Array(N);
        seedQuality.fill(Infinity);
        const heap = new InfluenceHeap(), masks = buildBoneSupportMasks(), support = masks.soft, core = masks.core;
        const aniso = 1.85, regionBarrier = ch('colGuard') ? 1.9 : 0;
        const colorDist = (ra, rb) => { if (ra === rb || ra < 0 || rb < 0)
            return 0; const a = partStats[ra].mean, b = partStats[rb].mean; return (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 135; };
        if (ch('colGuard'))
            for (const q of partStats)
                if (q.n < 8)
                    q._tiny = true;
        // Seed only inside the owning bone's corridor. A distant nearest opaque pixel
        // is no longer accepted as a valid seed (a common source of cross-body leaks).
        bones.forEach((b, bi) => {
            const len = b.alen || Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]) || 1;
            const half = b.autoHalfWidth || 3, spacing = Math.max(2.5, half * .42), steps = Math.max(3, Math.ceil(len / spacing));
            const snap = Math.max(3, Math.min(H * .025, half * .48 + 2));
            let seeded = 0;
            for (let s = 0; s <= steps; s++) {
                const t = .04 + .92 * s / steps, px = b.h[0] + (b.t[0] - b.h[0]) * t, py = b.h[1] + (b.t[1] - b.h[1]) * t;
                const x0 = Math.max(0, Math.floor(px - snap)), x1 = Math.min(W - 1, Math.ceil(px + snap)), y0 = Math.max(0, Math.floor(py - snap)), y1 = Math.min(H - 1, Math.ceil(py + snap));
                let best = -1, bestD = snap * snap + 1;
                for (let y = y0; y <= y1; y++)
                    for (let x = x0; x <= x1; x++) {
                        const i = y * W + x;
                        if (!support[bi][i])
                            continue;
                        const d = (x - px) * (x - px) + (y - py) * (y - py);
                        if (d < bestD) {
                            bestD = d;
                            best = i;
                        }
                    }
                if (best >= 0) {
                    const quality = Math.sqrt(bestD);
                    if (quality < seedQuality[best]) {
                        seedQuality[best] = quality;
                        dist[best] = 0;
                        labels[best] = bi;
                        heap.push(0, best, bi);
                    }
                    seeded++;
                }
            }
            if (!seeded) {
                let best = -1, bd = Infinity;
                for (let i = 0; i < N; i++)
                    if (support[bi][i]) {
                        const x = i % W, y = (i / W) | 0, d = ds(x, y, b.h, b.t);
                        if (d < bd) {
                            bd = d;
                            best = i;
                        }
                    }
                if (best >= 0 && bd < seedQuality[best]) {
                    seedQuality[best] = bd;
                    dist[best] = 0;
                    labels[best] = bi;
                    heap.push(0, best, bi);
                }
            }
        });
        const dirs = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [1, 1, 1.4142]];
        while (heap.length) {
            const cur = heap.pop(), i = cur.i, bi = cur.b;
            if (labels[i] !== bi || cur.d > dist[i] + 1e-4)
                continue;
            const x = i % W, y = (i / W) | 0, b = bones[bi], breadth = Math.max(.62, Math.min(1.5, (b.rw || 1) * (b.autoRangeFactor || 1))), baseCost = 1 / breadth;
            const ax = b.ax || 0, ay = b.ay || 0;
            for (const [ox, oy, step] of dirs) {
                const xx = x + ox, yy = y + oy;
                if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                    continue;
                const ni = yy * W + xx;
                if (A[ni] <= 10 || !support[bi][ni])
                    continue;
                const perp = Math.abs(ox * ay - oy * ax) / step;
                let cost = step * (baseCost + aniso * perp * perp);
                const ra = regionOf ? regionOf[i] : -1, rb = regionOf ? regionOf[ni] : -1;
                if (regionBarrier && ra >= 0 && rb >= 0 && ra !== rb && !partStats[ra]._tiny && !partStats[rb]._tiny) {
                    const cd = colorDist(ra, rb);
                    if (cd > .20)
                        cost += regionBarrier * cd;
                }
                const nd = cur.d + cost;
                if (nd < dist[ni] - .0001) {
                    dist[ni] = nd;
                    labels[ni] = bi;
                    heap.push(nd, ni, bi);
                }
            }
        }
        /* Do not collapse the remaining connected silhouette into one bone. */
        splitCrossBoneRegions(labels, W, H);
        refineLabelsByRegion(labels);
        resolveColorOverlaps(labels, W, H);
        completeThinParts(labels, W, H);
        enforceBoneSupport(labels, support, core);
        fillUnclaimedBoundaryPixels(labels, W, H, 3);
        baseInfluenceLabels = new Int16Array(labels);
        if (manualInfluence && manualInfluence.length === N) {
            for (let i = 0; i < N; i++) {
                const m = manualInfluence[i];
                if (m === -2)
                    continue;
                labels[i] = (A[i] > 10 && m >= 0 && m < nb) ? m : (m === -1 ? -1 : baseInfluenceLabels[i]);
            }
        }
        const counts = new Uint32Array(nb), bounds = bones.map(() => ({ minX: W, minY: H, maxX: -1, maxY: -1, minT: 1, maxT: 0 }));
        let total = 0;
        for (let i = 0; i < N; i++)
            if (A[i] > 10 && labels[i] >= 0 && labels[i] < nb) {
                const bi = labels[i], x = i % W, y = (i / W) | 0, b = bones[bi], q = bounds[bi], dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], ll = dx * dx + dy * dy || 1, t = ((x - b.h[0]) * dx + (y - b.h[1]) * dy) / ll;
                counts[bi]++;
                total++;
                q.minX = Math.min(q.minX, x);
                q.minY = Math.min(q.minY, y);
                q.maxX = Math.max(q.maxX, x);
                q.maxY = Math.max(q.maxY, y);
                q.minT = Math.min(q.minT, t);
            }
        bones.forEach((b, i) => { b.influencePixels = counts[i]; b.influencePercent = total ? 100 * counts[i] / total : 0; const q = bounds[i]; b.influenceBounds = q.maxX < 0 ? null : { x: q.minX, y: q.minY, width: q.maxX - q.minX + 1, height: q.maxY - q.minY + 1 }; b.influenceSpan = q.maxX < 0 ? null : { start: Math.round(q.minT * 100), end: Math.round(q.maxT * 100) }; });
        return labels;
    }
    function enforceBoneSupport(labels, support, core) {
        const W = spr.width, H = spr.height, N = W * H, nb = bones.length;
        // Post-processors (colour-part repair / thin-detail completion) may change a
        // label. Put every changed pixel back into a geometrically valid bone tube.
        let moved = 0, unclaimed = 0;
        for (let i = 0; i < N; i++) {
            if (A[i] <= 10)
                continue;
            const owner = labels[i];
            if (owner < 0 || owner >= nb)
                continue;
            if (support[owner][i])
                continue;
            const x = i % W, y = (i / W) | 0;
            let best = -1, score = Infinity;
            for (let bi = 0; bi < nb; bi++)
                if (support[bi][i]) {
                    const b = bones[bi], q = boneProjection(b, x, y), half = Math.max(2, profileHalfAt(b, Math.max(0, Math.min(1, q.t))));
                    let sc = q.perp / half + Math.max(0, -q.t) * 1.8 + Math.max(0, q.t - 1) * 1.8;
                    if (b.p === owner || bones[owner]?.p === bi)
                        sc *= .92;
                    if (sc < score) {
                        score = sc;
                        best = bi;
                    }
                }
            if (best >= 0) {
                labels[i] = best;
                moved++;
            }
            else {
                labels[i] = -1;
                unclaimed++;
            }
        }
        enforceBoneSupport.lastMoved = moved;
        enforceBoneSupport.unclaimed = unclaimed;
    }
    function fillUnclaimedBoundaryPixels(labels, W, H, maxPass) {
        const N = W * H, dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
        let total = 0;
        for (let pass = 0; pass < maxPass; pass++) {
            const updates = [];
            for (let i = 0; i < N; i++)
                if (A[i] > 10 && labels[i] < 0) {
                    const x = i % W, y = (i / W) | 0, votes = new Map();
                    for (const [ox, oy] of dirs) {
                        const xx = x + ox, yy = y + oy;
                        if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                            continue;
                        const j = yy * W + xx, b = labels[j];
                        if (b < 0)
                            continue;
                        const w = (ox && oy) ? 0.707 : 1;
                        votes.set(b, (votes.get(b) || 0) + w);
                    }
                    if (!votes.size)
                        continue;
                    let best = -1, score = -1;
                    for (const [b, v] of votes)
                        if (v > score) {
                            best = b;
                            score = v;
                        }
                    // only paint through a locally coherent edge; do not jump across a joint.
                    if (score >= 1.4)
                        updates.push([i, best]);
                }
            if (!updates.length)
                break;
            for (const [i, b] of updates)
                labels[i] = b;
            total += updates.length;
        }
        fillUnclaimedBoundaryPixels.lastFilled = total;
    }
    function resetManualInfluenceState() {
        if (manualInfluence)
            manualInfluence.fill(-2);
        if (manualInfluenceOwner)
            manualInfluenceOwner.fill(-2);
        baseInfluenceLabels = null;
        influenceUndoStack = [];
        activeInfluenceUndo = null;
    }
    function wrapAngle(a) { while (a > Math.PI)
        a -= Math.PI * 2; while (a < -Math.PI)
        a += Math.PI * 2; return a; }
    function classifyPoseBone(b) {
        const kind = boneKind(b), W = spr?.width || 1, H = spr?.height || 1, cx = rigAnalysis?.centerX ?? W / 2;
        const dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], len = Math.max(1, Math.hypot(dx, dy));
        const raised = dy < -len * .22;
        const tucked = Math.abs(b.t[0] - cx) < W * .16 && b.t[1] > H * .22 && b.t[1] < H * .78;
        const side = b.h[0] < cx ? 'L' : b.h[0] > cx ? 'R' : '';
        const crossed = (side === 'L' && b.t[0] > cx + W * .035) || (side === 'R' && b.t[0] < cx - W * .035);
        if (['arm', 'forearm'].includes(kind)) {
            if (tucked)
                return { name: 'tucked/contact', mobility: kind === 'forearm' ? .10 : .28, confidence: .72, contact: kind === 'forearm' };
            if (crossed)
                return { name: 'crossed', mobility: kind === 'forearm' ? .18 : .28, confidence: .65, contact: kind === 'forearm' };
            if (raised)
                return { name: 'raised', mobility: kind === 'forearm' ? .42 : .48, confidence: .82, contact: false };
            return { name: 'free', mobility: 1, confidence: .72, contact: false };
        }
        if (kind === 'thigh' || kind === 'shin')
            return { name: 'leg-rest', mobility: 1, confidence: .7, contact: false };
        if (kind === 'head')
            return { name: 'head-rest', mobility: .65, confidence: .65, contact: false };
        if (kind === 'torso' || kind === 'pelvis')
            return { name: 'core', mobility: .45, confidence: .8, contact: false };
        return { name: 'adaptive', mobility: 1, confidence: .35, contact: false };
    }
    function captureBoneRestPose(b) {
        if (!b)
            return;
        b.restH = b.h.slice();
        b.restT = b.t.slice();
        b.restAngle = Math.atan2(b.t[1] - b.h[1], b.t[0] - b.h[0]);
        b.restLength = Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]);
        if (b.contactLock)
            b.contactPoint = b.t.slice();
    }
    function refreshBonePoseMetadata(b) {
        const q = classifyPoseBone(b);
        b.poseClass = q.name;
        b.poseMobility = q.mobility;
        b.poseConfidence = q.confidence;
        if (!b.contactManual && q.contact) {
            b.contactLock = true;
            b.contactPoint = b.t.slice();
            b.contactAuto = true;
        }
        else if (!b.contactManual && b.contactAuto && !q.contact) {
            b.contactLock = false;
            b.contactAuto = false;
        }
        b.poseSwingLimit = ({ arm: .72, forearm: .78, thigh: .62, shin: .72, head: .35, torso: .28, pelvis: .22 })[boneKind(b)] || .72;
    }
