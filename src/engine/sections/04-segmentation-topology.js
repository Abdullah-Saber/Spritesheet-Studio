/* ============================================================================
     * 04 · SEGMENTATION AND TOPOLOGY
     *    Connected regions, cross-bone bridges, details, and ownership refinement.
     * ============================================================================ */
    function refineLabelsByRegion(labels) {
        if (!regionOf)
            return;
        const N = labels.length, nb = bones.length, votes = Array.from({ length: regionCount }, () => new Map()), area = new Uint32Array(regionCount);
        let total = 0;
        for (let i = 0; i < N; i++) {
            const r = regionOf[i];
            if (r < 0)
                continue;
            area[r]++;
            total++;
            if (labels[i] >= 0) {
                const m = votes[r];
                m.set(labels[i], (m.get(labels[i]) || 0) + 1);
            }
        }
        // A connected RGB region is NOT automatically one anatomical part. Sleeves,
        // jackets and black outlines can remain connected across the shoulder. Keep
        // pixel-level geodesic ownership for every meaningful region; only tiny,
        // compact specks are consolidated to avoid noisy single-pixel labels.
        const assign = new Int16Array(regionCount).fill(-1);
        for (let r = 0; r < regionCount; r++) {
            const ov = regionOverride.get(r);
            if (ov !== undefined && ov < nb) {
                assign[r] = ov;
                continue;
            }
            const st = partStats[r];
            if (!st || st._crossBone)
                continue;
            let tot = 0, best = -1, bv = 0, owners = 0;
            for (const [b, c] of votes[r]) {
                tot += c;
                if (c > 0)
                    owners++;
                if (c > bv) {
                    bv = c;
                    best = b;
                }
            }
            const shared = [...votes[r].values()].filter(c => c >= Math.max(3, Math.floor(area[r] * .012))).length;
            if (shared >= 2)
                st._crossBone = true; // preserve a real two-bone split through one connected colour
            const tinyArea = area[r] <= Math.max(12, total * .0025);
            const compact = st.elong < 2.35 && st.major < Math.max(12, HYPOT_SAFE(st.n) * 3.5);
            if (best >= 0 && owners <= 2 && shared < 2 && tinyArea && compact && bv / Math.max(1, tot) >= .72)
                assign[r] = best;
        }
        for (let i = 0; i < N; i++) {
            const r = regionOf[i];
            if (r >= 0 && assign[r] >= 0)
                labels[i] = assign[r];
        }
    }
    function HYPOT_SAFE(n) { return Math.sqrt(Math.max(1, n)); }
    function analyzeHorizontal(rows, W, H, bounds) {
        // The body lies along X. Transpose (x,y)->(y,x): the spine becomes vertical
        // in transposed space, so the standing-body landmark logic can be reused.
        // Transposed image: new_y = original x (0..W-1 rows), new_x = original y.
        // Head side = the end with the bigger blob area; tail = the thinner end.
        const tW = W, tH = H;
        // The transposed "columns" are the ORIGINAL rows: scan down original rows,
        // so tRows[i] describes the horizontal run of original row i.
        // Spine: in a horizontal body the spine runs along X, so we need per-ORIGINAL-COLUMN
        // vertical runs instead. Build them directly.
        const colRuns = [];
        let ctotal = 0;
        for (let x = 0; x < W; x++) {
            const runs = [];
            let count = 0, first = -1, last = -1;
            let y = 0;
            while (y < H) {
                while (y < H && A[y * W + x] <= 10)
                    y++;
                if (y >= H)
                    break;
                const a = y;
                while (y < H && A[y * W + x] > 10) {
                    count++;
                    if (first < 0)
                        first = y;
                    last = y;
                    y++;
                }
                runs.push([a, y - 1]);
            }
            const merged = [];
            for (const r of runs) {
                const p = merged[merged.length - 1];
                if (p && r[0] - p[1] <= 3)
                    p[1] = r[1];
                else
                    merged.push(r.slice());
            }
            colRuns.push({ runs: merged, count, left: first, right: last, center: count ? (first + last) / 2 : H / 2 });
            if (count)
                ctotal++;
        }
        // Which horizontal end is the head? Compare blob thickness near both ends.
        const endThick = (x0, x1) => { let s = 0, n = 0; for (let x = x0; x <= x1; x++) {
            const rr = colRuns[x];
            if (rr && rr.count) {
                s += rr.right - rr.left + 1;
                n++;
            }
        } return n ? s / n : 0; };
        const headIsLeft = endThick(0, Math.floor(W * .18)) >= endThick(Math.floor(W * .82), W - 1);
        // Spine centerline: per-original-column vertical center. Transposed coords:
        // T(x=[orig y], y=[orig x]) — i.e. point (px,py) original -> T(px',py')=(py,px).
        const spineOf = ox => { const i = Math.max(0, Math.min(W - 1, Math.round(ox))); const rr = colRuns[i]; return rr && rr.count ? rr.center : H / 2; };
        const un = p => [p[1], p[0]]; // transposed [ty,tx] -> original [x=tx, y=ty]
        const L = headIsLeft; // head at lower x?
        const px = t => L ? bounds.minX + t * (bounds.maxX - bounds.minX) : bounds.maxX - t * (bounds.maxX - bounds.minX); // param 0=head end,1=tail end -> original x
        const hipC = [spineOf(px(.58)), px(.58)], neck = [spineOf(px(.28)), px(.28)];
        const j = {
            centerX: (bounds.minX + bounds.maxX) / 2,
            hipC: un(hipC), neck: un(neck),
            head: un([spineOf(px(.04)), px(.04)]),
            shL: un([spineOf(px(.28)) - H * .10, px(.28)]), shR: un([spineOf(px(.28)) + H * .10, px(.28)]),
            hdL: un([spineOf(px(.58)) - H * .10, px(.58)]), hdR: un([spineOf(px(.58)) + H * .10, px(.58)]),
            hpL: un([spineOf(px(.58)) - H * .06, px(.58)]), hpR: un([spineOf(px(.58)) + H * .06, px(.58)]),
            knL: un([spineOf(px(.84)) - H * .05, px(.84)]), knR: un([spineOf(px(.84)) + H * .05, px(.84)]),
            ftL: un([spineOf(px(.96)) - H * .05, px(.96)]), ftR: un([spineOf(px(.96)) + H * .05, px(.96)]),
            horizontal: true, headIsLeft,
            confidence: Math.max(.45, Math.min(.9, .3 + ctotal / Math.max(1, W))),
            bounds
        };
        // Fins/wings: top & bottom extremes at mid-body.
        const midX = Math.max(0, Math.min(W - 1, Math.round(px(.5))));
        const mr = colRuns[midX] || { left: H / 2, right: H / 2 };
        j.finTop = un([Math.max(0, mr.left + 1), midX]);
        j.finBot = un([Math.min(H - 1, mr.right - 1), midX]);
        return j;
    }
    function analyzeSilhouette() {
        const W = spr.width, H = spr.height, rows = [];
        let total = 0, minX = W, minY = H, maxX = -1, maxY = -1;
        for (let y = 0; y < H; y++) {
            const runs = [];
            let x = 0, count = 0, first = -1, last = -1;
            while (x < W) {
                while (x < W && A[y * W + x] <= 10)
                    x++;
                if (x >= W)
                    break;
                const a = x;
                while (x < W && A[y * W + x] > 10) {
                    count++;
                    if (first < 0)
                        first = x;
                    last = x;
                    x++;
                }
                runs.push([a, x - 1]);
            }
            // Merge tiny transparent notches so antialiasing holes do not split one limb.
            const merged = [];
            for (const r of runs) {
                const p = merged[merged.length - 1];
                if (p && r[0] - p[1] <= 3)
                    p[1] = r[1];
                else
                    merged.push(r.slice());
            }
            if (count) {
                total += count;
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
                minX = Math.min(minX, first);
                maxX = Math.max(maxX, last);
            }
            rows.push({ runs: merged, count, left: first, right: last, center: count ? (first + last) / 2 : W / 2 });
        }
        if (maxX < 0)
            return { centerX: W / 2, hipC: [W / 2, H * .62], neck: [W / 2, H * .25], head: [W / 2, H * .05], shL: [W * .3, H * .32], shR: [W * .7, H * .32], hdL: [W * .2, H * .62], hdR: [W * .8, H * .62], hpL: [W * .4, H * .62], hpR: [W * .6, H * .62], knL: [W * .4, H * .8], knR: [W * .6, H * .8], ftL: [W * .4, H * .98], ftR: [W * .6, H * .98], confidence: 0 };
        const bounds = { minX, minY, maxX, maxY };
        /* v5.2: orientation-aware analysis. The vertical landmarks below assume a
           standing body. For a horizontal body (fish / bird in flight / crawler) we
           analyse the TRANSPOSED silhouette — the "spine" becomes the vertical axis —
           and transpose every landmark back, so joints follow the actual anatomy. */
        const chosen = v('orient') || 'auto';
        orientation = (chosen === 'auto') ? detectOrientation(rows, W, H, bounds) : { mode: chosen, facing: orientation.facing || 1, symmetry: orientation.symmetry || 0, confidence: chosen === 'unknown' ? .2 : 1, reasons: ['مثبّت يدويًا'] };
        const facingChoice = v('facing') || 'auto';
        if (facingChoice !== 'auto') orientation.facing = facingChoice === 'right' ? 1 : -1;
        if (chosen !== 'auto' && chosen !== orientation.mode && ['front', 'side', 'horizontal'].includes(chosen)) {
            // Re-derive facing/symmetry signals for the manually chosen mode.
            const det = detectOrientation(rows, W, H, bounds);
            orientation.facing = det.facing;
            orientation.symmetry = det.symmetry;
        }
        updateOrientBox();
        if (orientation.mode === 'horizontal') {
            const horizontal = analyzeHorizontal(rows, W, H, bounds);
            sourcePose = v('pose') !== 'auto' ? { type: v('pose'), confidence: 1, metrics: { manual: true } } : { type: 'custom', confidence: .3, metrics: { note: 'horizontal source pose is not humanoid-classified' } };
            horizontal.sourcePose = sourcePose;
            updateOrientBox();
            return horizontal;
        }
        const midRows = rows.slice(Math.floor(H * .28), Math.max(Math.floor(H * .3), Math.floor(H * .62))).filter(r => r.count > 0 && r.right - r.left > W * .18);
        const centers = midRows.map(r => r.center).sort((a, b) => a - b);
        const cx = centers.length ? centers[Math.floor(centers.length / 2)] : (minX + maxX) / 2;
        // Locate a genuine left/right leg split. Detached accessories (a hook,
        // sword, tail) may create a second row-run beside a very wide torso; such a
        // pair must NOT be mistaken for hips. Keep both runs narrow enough to be
        // plausible limb cross-sections and reasonably close to the body centre.
        let hipY = -1, hipPair = null, hasHipSplit = false;
        const maxLegRun = Math.max(8, (maxX - minX + 1) * .42), hipBand = (maxX - minX + 1) * .34;
        for (let y = Math.floor(H * .48); y < Math.floor(H * .88); y++) {
            const candidates = rows[y].runs.filter(r => { const w = r[1] - r[0] + 1, c = (r[0] + r[1]) / 2; return w >= Math.max(2, W * .025) && w <= maxLegRun && Math.abs(c - cx) <= hipBand; });
            const left = candidates.filter(r => (r[0] + r[1]) / 2 < cx - W * .035).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - (cx - (maxX - minX) * .16)) - Math.abs((b[0] + b[1]) / 2 - (cx - (maxX - minX) * .16)))[0];
            const right = candidates.filter(r => (r[0] + r[1]) / 2 > cx + W * .035).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - (cx + (maxX - minX) * .16)) - Math.abs((b[0] + b[1]) / 2 - (cx + (maxX - minX) * .16)))[0];
            if (left && right) {
                let confirm = 0;
                for (let yy = y; yy < Math.min(H, y + Math.max(3, Math.round(H * .06))); yy++) {
                    const rr = rows[yy].runs.filter(r => { const w = r[1] - r[0] + 1, c = (r[0] + r[1]) / 2; return w >= Math.max(2, W * .025) && w <= maxLegRun && Math.abs(c - cx) <= hipBand; });
                    if (rr.some(r => (r[0] + r[1]) / 2 < cx - W * .035) && rr.some(r => (r[0] + r[1]) / 2 > cx + W * .035))
                        confirm++;
                }
                if (confirm >= Math.max(2, Math.round(H * .025))) {
                    hipY = y;
                    hipPair = [left, right];
                    hasHipSplit = true;
                    break;
                }
            }
        }
        if (hipY < 0) {
            hipY = Math.round(H * .69);
            const gap = Math.max(W * .10, (maxX - minX) * .13);
            hipPair = [[cx - gap * 1.5, cx - gap * .5], [cx + gap * .5, cx + gap * 1.5]];
        }
        const hRuns = rows.slice(minY, Math.min(H, Math.floor(H * .38))).filter(r => r.count > 0);
        let headBottom = Math.round(H * .24);
        if (hRuns.length) {
            const widths = hRuns.map(r => r.right - r.left + 1), early = widths.slice(0, Math.max(1, Math.floor(widths.length * .65))).sort((a, b) => a - b), base = early[Math.floor(early.length * .65)] || W * .12;
            const idx = widths.findIndex((w, i) => i > Math.floor(widths.length * .25) && w > base * 1.45);
            if (idx >= 0)
                headBottom = minY + idx;
        }
        headBottom = Math.max(Math.round(H * .16), Math.min(Math.round(H * .38), headBottom));
        const shoulderY = Math.max(headBottom + Math.round(H * .055), Math.round(H * .29));
        const shoulderRow = rows[Math.min(H - 1, shoulderY)];
        const torsoLeft = shoulderRow.left >= 0 ? shoulderRow.left : cx - (maxX - minX) * .22;
        const torsoRight = shoulderRow.right >= 0 ? shoulderRow.right : cx + (maxX - minX) * .22;
        // Extremities are estimated from outer contour pixels in the arm band.
        function sideExtreme(isLeft) {
            const y0 = Math.round(H * .32), y1 = Math.min(H - 1, Math.round(H * .68));
            let ex = isLeft ? W : -1, ys = [];
            for (let y = y0; y <= y1; y++) {
                const row = rows[y];
                if (!row.count)
                    continue;
                const xx = isLeft ? row.left : row.right;
                if (isLeft ? xx < ex : xx > ex) {
                    ex = xx;
                    ys = [y];
                }
                else if (Math.abs(xx - ex) <= 2)
                    ys.push(y);
            }
            const ey = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : (y0 + y1) / 2;
            return [Math.max(0, Math.min(W - 1, ex < 0 ? (isLeft ? minX : maxX) : ex)), ey];
        }
        const hipL = hipPair[0], hipR = hipPair[1];
        const centerOf = r => (r[0] + r[1]) / 2;
        let hpL = [centerOf(hipL), hipY], hpR = [centerOf(hipR), hipY];
        /* v5.2 side-view: both hips project onto nearly the same point. Keeping two
           separated hip pivots makes the legs rotate around empty space. Collapse
           them onto the silhouette's own centerline. */
        let armStripL = null, armStripR = null;
        if (orientation.mode === 'side') {
            const torsoW = Math.max(4, torsoRight - torsoLeft);
            hpL = [cx - torsoW * .06, hipY];
            hpR = [cx + torsoW * .06, hipY];
            // Arms: look for a colour strip attached to the torso side in the arm band.
            const y0 = Math.round(H * .32), y1 = Math.min(H - 1, Math.round(H * .58));
            const stripScan = (isLeft) => {
                let bestRun = null, bestScore = 0;
                for (let y = y0; y <= y1; y++) {
                    const rr = rows[y];
                    if (!rr.count)
                        continue;
                    for (const run of rr.runs) {
                        const rc = centerOf(run), w = run[1] - run[0] + 1;
                        if (isLeft ? rc >= cx - torsoW * .10 : rc <= cx + torsoW * .10)
                            continue; // must be outside torso strip
                        if (w < 2 || w > torsoW * .75)
                            continue;
                        const edgeDist = isLeft ? cx - rc : rc - cx;
                        const sc = edgeDist / (torsoW * .5) + w / (torsoW * .75) * .3;
                        if (sc > bestScore) {
                            bestScore = sc;
                            bestRun = run;
                        }
                    }
                }
                return bestRun;
            };
            armStripL = stripScan(true);
            armStripR = stripScan(false);
        }
        const handL = sideExtreme(true), handR = sideExtreme(false);
        // v5.2 side-view: if a colour strip was found beside the torso, its outer
        // edge is a far better hand estimate than the torso's own contour extreme.
        if (orientation.mode === 'side') {
            if (armStripL)
                handL[0] = armStripL[0];
            if (armStripR)
                handR[0] = armStripR[1];
        }
        // v5.2 side-view: shoulders move inside the torso (both arms attach near the
        // same coronal line), unlike the front view where they sit at the torso edge.
        const shoulderL = orientation.mode === 'side'
            ? [Math.max(0, Math.min(cx - 1, cx - (torsoRight - torsoLeft) * .18)), shoulderY]
            : [Math.max(0, Math.min(cx - 1, torsoLeft + (cx - torsoLeft) * .22)), shoulderY];
        const shoulderR = orientation.mode === 'side'
            ? [Math.min(W - 1, Math.max(cx + 1, cx + (torsoRight - torsoLeft) * .18)), shoulderY]
            : [Math.min(W - 1, Math.max(cx + 1, torsoRight - (torsoRight - cx) * .22)), shoulderY];
        function legCenter(y, isLeft, fallback) {
            y = Math.max(0, Math.min(H - 1, Math.round(y)));
            const bw = maxX - minX + 1, limit = bw * .38;
            const candidates = rows[y].runs.filter(r => { const w = r[1] - r[0] + 1, c = centerOf(r); return w >= Math.max(2, W * .018) && w <= limit && Math.abs(c - cx) <= bw * .36 && (isLeft ? c < cx : c > cx); });
            const c = candidates.sort((a, b) => Math.abs(centerOf(a) - fallback) - Math.abs(centerOf(b) - fallback))[0];
            return c ? centerOf(c) : fallback;
        }
        const kneeY = hipY + (maxY - hipY) * .52, footY = Math.max(0, maxY - 1);
        const knL = [legCenter(kneeY, true, hpL[0]), kneeY], knR = [legCenter(kneeY, false, hpR[0]), kneeY];
        const footRow = rows[footY], feet = footRow.runs.filter(r => r[1] - r[0] >= 1);
        const ftL = [feet.length >= 2 ? centerOf(feet[0]) : knL[0], footY], ftR = [feet.length >= 2 ? centerOf(feet[feet.length - 1]) : knR[0], footY];
        const headRows = rows.slice(minY, Math.min(H, minY + Math.max(2, Math.round(H * .20)))).filter(r => r.count > 0);
        const hc = headRows.map(r => r.center).sort((a, b) => a - b);
        const headX = hc.length ? hc[Math.floor(hc.length / 2)] : (minX + maxX) / 2;
        const neck = [cx, Math.max(headBottom, Math.round(H * .23))];
        const hipC = [cx, hipY];
        const tipOf = (h, sh) => {
            let dx = h[0] - sh[0], dy = h[1] - sh[1];
            const l = Math.hypot(dx, dy);
            if (l < 2) {
                dx = 0;
                dy = 1;
            }
            else {
                dx /= l;
                dy /= l;
            }
            const e = traceLimb(h, [dx, dy], H * .5);
            return e[1] >= h[1] - 1 ? e : h.slice();
        };
        const head = [headX, minY];
        let armPoseL = tracePoseArm(shoulderL, -1, cx, torsoLeft, torsoRight, hipY, headBottom, bounds);
        let armPoseR = tracePoseArm(shoulderR, 1, cx, torsoLeft, torsoRight, hipY, headBottom, bounds);
        // A profile is a projection: two screen-separated arm endpoints are not
        // evidence of two visible arms. Keep only the facing-side trace and leave
        // the occluded side at its shoulder instead of fabricating a wrist/elbow.
        if (orientation.mode === 'side') {
            if (orientation.facing >= 0) armPoseL = null;
            else armPoseR = null;
        }
        const armEndL = armPoseL ? armPoseL.end : (orientation.mode === 'side' ? shoulderL.slice() : tipOf(handL, shoulderL)), armEndR = armPoseR ? armPoseR.end : (orientation.mode === 'side' ? shoulderR.slice() : tipOf(handR, shoulderR));
        const confidence = Math.max(0, Math.min(1, .15 + (midRows.length > H * .08 ? .25 : .08) + (hasHipSplit ? .35 : 0) + (headRows.length > H * .08 ? .2 : .05) + (total / (W * H) < .85 ? .05 : 0)));
        const bodyH = Math.max(1, maxY - minY), armMetrics = [armPoseL, armPoseR].map((arm, i) => arm ? { shoulderX: i ? shoulderR[0] : shoulderL[0], shoulderY: i ? shoulderR[1] : shoulderL[1], endX: arm.end[0], endY: arm.end[1] } : null);
        const legBend = Math.max(Math.abs(knL[0] - hpL[0]), Math.abs(knR[0] - hpR[0])) / bodyH;
        const autoPose = classifySourcePose({ arms: armMetrics, bodyH, hipY, expectedHipY: minY + bodyH * .58, legBend });
        sourcePose = v('pose') !== 'auto' ? { type: v('pose'), confidence: 1, metrics: { manual: true, detected: autoPose } } : autoPose;
        const result = { centerX: cx, hipC, neck, head, shL: shoulderL, shR: shoulderR, hdL: armEndL, hdR: armEndR, elL: armPoseL?.elbow || null, elR: armPoseR?.elbow || null, armPoseL, armPoseR, hpL, hpR, knL, knR, ftL, ftR, confidence, sourcePose, bounds: { minX, minY, maxX, maxY }, orientation: { ...orientation }, sideArmStrips: { left: armStripL, right: armStripR } };
        updateOrientBox();
        return result;
    }
    /* --------------------------------------------------------------------------
     * 04.1 · POSE-AWARE ARM TRACE
     * --------------------------------------------------------------------------
     * Pose-aware arm trace. It follows the opaque silhouette from each shoulder,
       rather than assuming hands live in a fixed horizontal band. A central-torso
       penalty keeps the path on the arm branch; a head-core penalty avoids choosing
       the hat/hair contour as a wrist. The elbow is sampled along the recovered path. */
    function tracePoseArm(shoulder, side, cx, torsoLeft, torsoRight, hipY, headBottom, bounds) {
        const W = spr.width, H = spr.height, N = W * H, tw = Math.max(8, torsoRight - torsoLeft), radius = Math.max(4, Math.min(H * .07, tw * .24));
        let seed = -1, seedScore = Infinity;
        const x0 = Math.max(0, Math.floor(shoulder[0] - radius)), x1 = Math.min(W - 1, Math.ceil(shoulder[0] + radius));
        const y0 = Math.max(0, Math.floor(shoulder[1] - radius)), y1 = Math.min(H - 1, Math.ceil(shoulder[1] + radius));
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
                const i = y * W + x;
                if (A[i] <= 10)
                    continue;
                const d = Math.hypot(x - shoulder[0], y - shoulder[1]);
                const sideBias = side < 0 ? Math.max(0, x - shoulder[0]) * 0.35 : Math.max(0, shoulder[0] - x) * 0.35;
                const q = d + sideBias;
                if (q < seedScore) {
                    seedScore = q;
                    seed = i;
                }
            }
        if (seed < 0)
            return null;
        const dist = new Float32Array(N);
        dist.fill(Infinity);
        const prev = new Int32Array(N);
        prev.fill(-1);
        const heap = new InfluenceHeap();
        dist[seed] = 0;
        heap.push(0, seed, 0);
        const dirs = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [1, 1, 1.4142]];
        const minY = Math.max(0, bounds.minY - H * .08), maxY = Math.min(H - 1, Math.round(hipY + H * .02));
        const sideLimit = side < 0 ? cx + tw * .36 : cx - tw * .36;
        while (heap.length) {
            const cur = heap.pop(), i = cur.i;
            if (cur.d > dist[i] + 1e-4)
                continue;
            const x = i % W, y = (i / W) | 0;
            for (const [ox, oy, step] of dirs) {
                const xx = x + ox, yy = y + oy;
                if (xx < 0 || yy < minY || yy > maxY || xx >= W)
                    continue;
                if (side < 0 ? xx > sideLimit : xx < sideLimit)
                    continue;
                const ni = yy * W + xx;
                if (A[ni] <= 10)
                    continue;
                let penalty = 0;
                const beyondShoulder = Math.hypot(xx - shoulder[0], yy - shoulder[1]) > radius * .75;
                if (beyondShoulder && yy > shoulder[1] + H * .025 && yy < hipY && xx > torsoLeft - tw * .12 && xx < torsoRight + tw * .12)
                    penalty += 4.2;
                // Head mass/hats are not arm endpoints; still allow a genuinely raised hand
                // when it travels laterally beyond the head core.
                if (yy < headBottom && Math.abs(xx - cx) < tw * .48)
                    penalty += 2.0;
                const thickness = Math.max(1, DT[ni]);
                const cost = step * (1 + penalty + .28 / (thickness + .5));
                const nd = cur.d + cost;
                if (nd < dist[ni] - .0001) {
                    dist[ni] = nd;
                    prev[ni] = i;
                    heap.push(nd, ni, 0);
                }
            }
        }
        let best = -1, bestScore = -Infinity;
        for (let i = 0; i < N; i++) {
            if (!Number.isFinite(dist[i]) || dist[i] < Math.max(5, H * .075))
                continue;
            const x = i % W, y = (i / W) | 0;
            if (y > maxY)
                continue;
            if (side < 0 ? x > cx + tw * .10 : x < cx - tw * .10)
                continue;
            const outsideTrunk = side < 0 ? x < torsoLeft - tw * .025 : x > torsoRight + tw * .025;
            const elevated = y < shoulder[1] - H * .12 && (side < 0 ? x < cx - tw * .10 : x > cx + tw * .10);
            if (!outsideTrunk && !elevated)
                continue;
            if (y < headBottom && Math.abs(x - cx) < tw * .58)
                continue; // do not mistake the head/hat contour for a raised hand.
            // Silhouette boundary candidates only.
            let boundary = false;
            for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const xx = x + ox, yy = y + oy;
                if (xx < 0 || yy < 0 || xx >= W || yy >= H || A[yy * W + xx] <= 10) {
                    boundary = true;
                    break;
                }
            }
            if (!boundary)
                continue;
            const lateral = side < 0 ? Math.max(0, cx - x) : Math.max(0, x - cx);
            const raised = Math.max(0, shoulder[1] - y);
            const headPenalty = (y < headBottom && Math.abs(x - cx) < tw * .48) ? H * .22 : 0;
            const score = dist[i] + lateral * .13 + raised * .04 - headPenalty;
            if (score > bestScore) {
                bestScore = score;
                best = i;
            }
        }
        if (best < 0)
            return null;
        const path = [];
        let q = best, guard = 0;
        while (q >= 0 && guard++ < N) {
            path.push([q % W, (q / W) | 0]);
            if (q === seed)
                break;
            q = prev[q];
        }
        if (path.length < 4 || path[path.length - 1][0] !== seed % W)
            return null;
        path.reverse();
        let total = 0, lens = [0];
        for (let i = 1; i < path.length; i++) {
            total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
            lens.push(total);
        }
        const target = total * .48;
        let elbow = path[Math.floor(path.length * .48)];
        for (let i = 1; i < lens.length; i++)
            if (lens[i] >= target) {
                elbow = path[i];
                break;
            }
        const end = path[path.length - 1], straight = Math.hypot(end[0] - shoulder[0], end[1] - shoulder[1]);
        const confidence = Math.max(.12, Math.min(.94, (straight / Math.max(1, total)) * .58 + Math.min(1, total / (H * .5)) * .36));
        return { end, elbow, path, confidence, length: total, straightness: straight / Math.max(1, total) };
    }
    function humJ() {
        const j = analyzeSilhouette();
        rigAnalysis = j;
        rigCenterX = j.centerX;
        const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        // Only synthesize a midpoint elbow when the source evidence is strong.
        // For an occluded/profile or ambiguous limb, a shoulder anchor is safer
        // than a confident-looking anatomical joint in empty space.
        const poseEvidence = sourcePose && sourcePose.type !== 'custom' && sourcePose.confidence >= .5;
        j.elL = j.armPoseL?.elbow || (poseEvidence ? lerp(j.shL, j.hdL, .48) : j.shL.slice());
        j.elR = j.armPoseR?.elbow || (poseEvidence ? lerp(j.shR, j.hdR, .48) : j.shR.slice());
        // Keep the compact pose metrics for JSON/debugging; the full traced pixel path is temporary.
        if (j.armPoseL)
            delete j.armPoseL.path;
        if (j.armPoseR)
            delete j.armPoseR.path;
        return j;
    }
    function nearestOpaque(px, py, radius) {
        const W = spr.width, H = spr.height, x0 = Math.max(0, Math.floor(px - radius)), x1 = Math.min(W - 1, Math.ceil(px + radius)), y0 = Math.max(0, Math.floor(py - radius)), y1 = Math.min(H - 1, Math.ceil(py + radius));
        let best = -1, bestD = radius * radius + 1;
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
                const i = y * W + x;
                if (A[i] <= 10)
                    continue;
                const dx = x - px, dy = y - py, d = dx * dx + dy * dy;
                if (d < bestD) {
                    bestD = d;
                    best = i;
                }
            }
        return best < 0 ? null : { i: best, x: best % W, y: Math.floor(best / W), distance: Math.sqrt(bestD) };
    }
