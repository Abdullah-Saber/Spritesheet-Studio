/* ============================================================================
     * 03 · SILHOUETTE, POSE, AND LANDMARK ANALYSIS
     *    Distance transforms, orientation inference, limb tracing, and pose-aware
     *    joint estimation.
     * ============================================================================ */
    function computeDT() {
        const W = spr.width, H = spr.height, d = new Float32Array(W * H);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                d[i] = A[i] > 10 ? ((x === 0 || y === 0 || x === W - 1 || y === H - 1) ? 1 : 1e6) : 0;
            }
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (!d[i])
                    continue;
                let m = d[i];
                if (x > 0)
                    m = Math.min(m, d[i - 1] + 1);
                if (y > 0) {
                    m = Math.min(m, d[i - W] + 1);
                    if (x > 0)
                        m = Math.min(m, d[i - W - 1] + 1.414);
                    if (x < W - 1)
                        m = Math.min(m, d[i - W + 1] + 1.414);
                }
                d[i] = m;
            }
        for (let y = H - 1; y >= 0; y--)
            for (let x = W - 1; x >= 0; x--) {
                const i = y * W + x;
                if (!d[i])
                    continue;
                let m = d[i];
                if (x < W - 1)
                    m = Math.min(m, d[i + 1] + 1);
                if (y < H - 1) {
                    m = Math.min(m, d[i + W] + 1);
                    if (x < W - 1)
                        m = Math.min(m, d[i + W + 1] + 1.414);
                    if (x > 0)
                        m = Math.min(m, d[i + W - 1] + 1.414);
                }
                d[i] = m;
            }
        DT = d;
    }
    /* ---------- v5.2: body orientation & facing detection ----------
       Decides whether the character stands facing the viewer (front), is in
       profile (side), or lies horizontally (horizontal: fish, birds in flight,
       crawling creatures), and which horizontal direction it faces.
       Signals used, each with a weight and a human-readable reason:
       - aspect: W/H of the trimmed body. Tall+thin => standing; wide => horizontal.
       - medial-axis profile: DT maxima along Y (torso depth) vs along X (torso
         width). Front view of a humanoid has a thick torso column (large DT peak
         around the chest) and two separated legs below; a profile view keeps a
         nearly constant thickness and often a single leg blob at the bottom.
       - leg split: front views show two clearly separated legs for most of the
         lower half; side views show one blob or two blobs whose separation is
         small relative to the width.
       - shoulder/hip width ratio from row spans.
       - head blob offset: in profile the DT peak of the head is off the body's
         vertical midline (nose direction); facing is read from that offset and
         from the hip split asymmetry. */
    function detectOrientation(rows, W, H, bounds) {
        const reasons = [];
        let mode = 'front', conf = .5;
        const fullW = bounds.maxX - bounds.minX + 1, fullH = bounds.maxY - bounds.minY + 1, fullAspect = fullW / fullH;
        // Use the thick structural core for orientation: raised arms, capes and props
        // can widen the outer silhouette without making the character horizontal.
        const coreThreshold = Math.max(2.5, Math.min(7, Math.min(W, H) * .035));
        let cMinX = W, cMinY = H, cMaxX = -1, cMaxY = -1, coreN = 0;
        for (let y = bounds.minY; y <= bounds.maxY; y++)
            for (let x = bounds.minX; x <= bounds.maxX; x++) {
                const i = y * W + x;
                if (A[i] > 10 && DT[i] >= coreThreshold) {
                    coreN++;
                    cMinX = Math.min(cMinX, x);
                    cMaxX = Math.max(cMaxX, x);
                    cMinY = Math.min(cMinY, y);
                    cMaxY = Math.max(cMaxY, y);
                }
            }
        if (cMaxX < 0) {
            cMinX = bounds.minX;
            cMaxX = bounds.maxX;
            cMinY = bounds.minY;
            cMaxY = bounds.maxY;
        }
        const bw = cMaxX - cMinX + 1, bh = cMaxY - cMinY + 1, aspect = bw / Math.max(1, bh);
        // Torso depth: max distance-transform value inside the middle band (20%..60% of height).
        let torsoDepth = 0;
        const y0 = Math.floor(H * .20), y1 = Math.floor(H * .60);
        for (let y = y0; y <= y1 && y < H; y++)
            for (let x = 0; x < W; x++) {
                const q = DT[y * W + x];
                if (q > torsoDepth)
                    torsoDepth = q;
            }
        const relDepth = torsoDepth / Math.max(1, bw);
        // Count lower-half leg blobs per row (bottom 30%..75% of height) with a mid gap.
        const cx = (cMinX + cMaxX) / 2;
        let splitRows = 0, totRows = 0, maxGap = 0;
        for (let y = Math.floor(H * .55); y < Math.floor(H * .85) && y < H; y++) {
            const rr = rows[y];
            if (!rr || !rr.count)
                continue;
            totRows++;
            const runs = rr.runs.filter(r => r[1] - r[0] >= Math.max(2, bw * .03));
            if (runs.length >= 2) {
                const gap = runs[1][0] - runs[0][1] - 1;
                if (gap > Math.max(2, bw * .05)) {
                    splitRows++;
                    maxGap = Math.max(maxGap, gap);
                }
            }
        }
        const splitRatio = totRows ? splitRows / totRows : 0;
        // Head blob centroid vs body midline (nose offset => profile facing).
        let headCX = 0, headN = 0;
        const hy1 = Math.floor(H * .22);
        for (let y = 0; y <= hy1 && y < H; y++) {
            const rr = rows[y];
            if (rr && rr.count) {
                headCX += rr.center;
                headN++;
            }
        }
        const headOffset = headN ? headCX / headN - cx : 0;
        let score = 0; // >0 => horizontal, <0 => vertical standing
        if (aspect > 1.42 && fullAspect > 1.30) {
            score += 1.6;
            reasons.push(`النواة التشريحية أعرض من طولها ${bw}×${bh}px (نسبة ${(aspect).toFixed(2)})`);
        }
        else if (aspect > .85 && fullAspect > 1.05) {
            score += .55;
            reasons.push(`النواة التشريحية متقاربة الأبعاد ${bw}×${bh}px (نسبة ${(aspect).toFixed(2)})`);
        }
        else {
            score -= .7;
            reasons.push(`الجسم أطول من عرضه ${bw}×${bh}px (نسبة ${(aspect).toFixed(2)})`);
        }
        if (relDepth > .34) {
            score += .5;
            reasons.push(`عمق الجذع كبير (${Math.round(relDepth * 100)}% من العرض — نموذج أمامي/أفقي عريض)`);
        }
        // Leg split is a strong standing signal only for tall silhouettes.
        if (splitRatio > .35 && aspect < .9) {
            score -= 1.0;
            reasons.push(`رجلين منفصلتين واضحين في ${(splitRatio * 100 | 0)}% من صفوف النصف السفلي — وقوف أمامي`);
        }
        else if (splitRatio < .15 && aspect < .9) {
            score += .35;
            reasons.push(`ما فيش انفصال واضح بين الرجلين — غالبًا بروفايل جانبي`);
        }
        // Symmetry score: mirror-similarity of the silhouette around the body midline.
        // Front views are highly symmetric around cx; profiles are asymmetric
        // (nose, arm on one side). Computed before the decision so it can vote.
        let sym = 0, nsym = 0;
        for (let y = 0; y < H; y += Math.max(1, H >> 6)) {
            const rr = rows[y];
            if (!rr || !rr.count)
                continue;
            const half = Math.min(rr.right - Math.round(cx), Math.round(cx) - rr.left);
            if (half < 2)
                continue;
            nsym++;
            let miss = 0;
            for (let d = 1; d <= half; d++) {
                const a = A[y * W + Math.round(cx) - d] > 10, b = A[y * W + Math.round(cx) + d] > 10;
                if (a !== b)
                    miss++;
            }
            sym += 1 - miss / half;
        }
        sym = nsym ? sym / nsym : 0;
        // Decide mode.
        if (score > .6) {
            mode = 'horizontal';
            conf = Math.min(.95, .45 + score * .25);
        }
        else {
            // Standing body: front vs side. A front view of a humanoid shows a CLEAR
            // leg split; a profile shows a single blob or a weak/partial split. Use a
            // graded score instead of hard thresholds so 20-35% partial splits (an
            // A-pose seen from the side, or thin front legs) fall on the right side.
            // Signals toward SIDE: weak leg split (the strongest single cue: a front
            // view almost always shows two separated legs, a profile shows one blob),
            // plus a thin torso depth relative to width. Mirror symmetry is NOT a
            // reliable cue (many profiles are near-symmetric), so it only tips ties.
            const sideScore = (1 - Math.min(1, splitRatio / .7)) * .6 + (1 - Math.min(1, relDepth / .40)) * .3 + (1 - sym) * .06 + .06;
            if (sideScore >= .56 && aspect < .95) {
                mode = 'side';
                conf = Math.min(.9, .5 + sideScore * .4);
                reasons.push(`سماكة شبه ثابتة وانفصال رجلين ضعيف (${(splitRatio * 100 | 0)}%) => بروفايل جانبي`);
            }
            else {
                mode = 'front';
                conf = .5 + (splitRatio > .35 ? .2 : 0) + (aspect < .6 ? .1 : 0);
                reasons.push(`خصائص وقوف أمامي: انفصال رجلين ${(splitRatio * 100 | 0)}% ونسبة عرض ${(aspect).toFixed(2)}`);
            }
        }
        // Facing: only meaningful for side views. Nose offset sign + hip-split asymmetry.
        let facing = 1;
        if (mode === 'side') {
            // Nose offset: head blob centroid vs body midline. If the head mass bulges
            // toward +x, the character looks toward +x (screen right) and vice versa.
            facing = headOffset > 1.5 ? 1 : headOffset < -1.5 ? -1 : 0;
            if (!facing) {
                // Fall back to hip split: legs shift toward the facing direction.
                const yH = Math.floor(H * .66);
                const rr = rows[yH];
                if (rr && rr.runs.length >= 2)
                    facing = rr.center > cx ? 1 : -1;
                else
                    facing = 1;
            }
            reasons.push(facing >= 0 ? 'الواجهة لليمين' : 'الواجهة لليسار');
        }
        return { mode, facing, symmetry: sym, confidence: Math.max(.3, Math.min(.95, conf)), reasons,
            signals: { aspect: +aspect.toFixed(2), splitRatio: +splitRatio.toFixed(2), relDepth: +relDepth.toFixed(2), symmetry: +sym.toFixed(2), headOffset: +headOffset.toFixed(1) } };
    }
    const ORIENT_LABEL = { front: 'أمامي (واقف بوجهك)', side: 'جانبي (بروفايل)', threequarter: 'ثلاثة أرباع (يدوي)', horizontal: 'أفقي (بالعرض)', unknown: 'غير واضح (fallback)' };
    const POSE_LABEL = { t: 'T-Pose', a: 'A-Pose', neutral: 'ذراعان لأسفل / Neutral', crouched: 'Crouched', custom: 'Custom / غير معروف' };
    function sourcePoseLine() {
        const p = sourcePose || { type: 'custom', confidence: 0 };
        const locked = v('pose') !== 'auto' ? ' [مثبّتة يدويًا]' : ' [كشف تلقائي]';
        return `الوضعية المصدر: ${POSE_LABEL[p.type] || POSE_LABEL.custom}${locked} · ثقة ${Math.round((p.confidence || 0) * 100)}%`;
    }
    function orientationLine() {
        const o = orientation;
        const dir = o.mode === 'side' ? (o.facing >= 0 ? '→ يواجه اليمين' : '← يواجه اليسار') : '';
        const locked = v('orient') !== 'auto' ? ' [مثبّت يدويًا]' : ' [كشف تلقائي]';
        return `المنظور: ${ORIENT_LABEL[o.mode] || ORIENT_LABEL.unknown}${o.mode === 'side' ? ' ' + dir : ''}${locked} · ثقة ${Math.round(o.confidence * 100)}% · تناظر ${Math.round(o.symmetry * 100)}%. ${o.reasons.slice(0, 3).join(' · ') || ''} — ${sourcePoseLine()}`;
    }
    function updateOrientBox() {
        const el = $('orientBox');
        if (!el)
            return;
        if (!spr) {
            el.style.display = 'none';
            return;
        }
        el.style.display = 'block';
        el.textContent = orientationLine();
        // Debug hook so tests (and curious users) can read the raw detector signals.
        debugState.orientation = { ...orientation, reasons: [...(orientation.reasons || [])], signals: orientation.signals ? { ...orientation.signals } : null };
        debugState.sourcePose = sourcePose ? { ...sourcePose, metrics: sourcePose.metrics ? { ...sourcePose.metrics } : {} } : null;
    }
    /* Follow the limb's medial ridge (alpha only, colour-blind) from p along dir until the silhouette ends or widens into the body. */
    function traceLimb(p, dir, maxLen) {
        const W = spr.width, H = spr.height, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= W || y >= H ? 0 : DT[y * W + x]; };
        let best = at(p[0], p[1]), q = p.slice();
        for (let oy = -3; oy <= 3; oy++)
            for (let ox = -3; ox <= 3; ox++) {
                const v = at(p[0] + ox, p[1] + oy);
                if (v > best) {
                    best = v;
                    q = [p[0] + ox, p[1] + oy];
                }
            }
        if (best <= 0)
            return p.slice();
        let d = dir.slice(), base = Math.max(1.5, best), last = q.slice();
        for (let k = 0; k < maxLen / 1.5; k++) {
            let cand = null, cs = -1;
            for (const a of [-.6, -.3, 0, .3, .6]) {
                const c = Math.cos(a), sn = Math.sin(a), dx = d[0] * c - d[1] * sn, dy = d[0] * sn + d[1] * c, nx = q[0] + dx * 1.5, ny = q[1] + dy * 1.5, v = at(nx, ny);
                if (v <= 0)
                    continue;
                const sc = v - Math.abs(a) * .4;
                if (sc > cs) {
                    cs = sc;
                    cand = [nx, ny, dx, dy, v];
                }
            }
            if (!cand || cand[4] > base * 2.2)
                break;
            q = [cand[0], cand[1]];
            d = [d[0] * .6 + cand[2] * .4, d[1] * .6 + cand[3] * .4];
            const l = Math.hypot(d[0], d[1]) || 1;
            d = [d[0] / l, d[1] / l];
            last = q;
        }
        return last;
    }
    function snapTips() {
        let n = 0;
        bones.forEach((b, i) => {
            if (bones.some(c => c.p === i) || !['arm', 'arm2', 'elbow', 'leg', 'knee', 'wave', 'flap'].includes(b.r))
                return;
            const dx = b.t[0] - b.h[0], dy = b.t[1] - b.h[1], len = Math.hypot(dx, dy) || 1, dir = [dx / len, dy / len], e = traceLimb(b.t, dir, len * 1.5 + spr.height * .12);
            if ((e[0] - b.t[0]) * dir[0] + (e[1] - b.t[1]) * dir[1] > 1) {
                b.t = e;
                n++;
            }
        });
        return n;
    }
    /* --------------------------------------------------------------------------
     * 03.1 · COLOR-REGION FEATURES
     * -------------------------------------------------------------------------- */
    function segmentRegions() {
        const W = spr.width, H = spr.height, N = W * H, reg = new Int32Array(N).fill(-1), stack = [], T = +v('ct') || 40, N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let nr = 0;
        for (let i = 0; i < N; i++) {
            if (reg[i] >= 0 || A[i] <= 10)
                continue;
            let r = SD[i * 4], g = SD[i * 4 + 1], b = SD[i * 4 + 2], n = 1;
            reg[i] = nr;
            stack.length = 0;
            stack.push(i);
            while (stack.length) {
                const p = stack.pop(), x = p % W, y = (p / W) | 0;
                for (const [ox, oy] of N4) {
                    const xx = x + ox, yy = y + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (reg[j] >= 0 || A[j] <= 10)
                        continue;
                    if (Math.abs(SD[j * 4] - r / n) + Math.abs(SD[j * 4 + 1] - g / n) + Math.abs(SD[j * 4 + 2] - b / n) <= T) {
                        reg[j] = nr;
                        r += SD[j * 4];
                        g += SD[j * 4 + 1];
                        b += SD[j * 4 + 2];
                        n++;
                        stack.push(j);
                    }
                }
            }
            nr++;
        }
        regionOf = reg;
        regionCount = nr;
        /* v5.2: per-region statistics — mean colour, area, elongation and principal
           axis — the fuel for the colour guard, overlap resolution and thin-part
           completion. Computed here once so every later stage is O(1) per region. */
        const stats = new Array(nr).fill(null).map(() => ({ n: 0, r: 0, g: 0, b: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0 }));
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = reg[i];
                if (r < 0)
                    continue;
                const s = stats[r];
                s.n++;
                s.r += SD[i * 4];
                s.g += SD[i * 4 + 1];
                s.b += SD[i * 4 + 2];
                s.sx += x;
                s.sy += y;
                s.sxx += x * x;
                s.syy += y * y;
                s.sxy += x * y;
            }
        partStats = stats.map(s => {
            const n = s.n || 1, mx = s.sx / n, my = s.sy / n;
            const cxx = s.sxx / n - mx * mx, cyy = s.syy / n - my * my, cxy = s.sxy / n - mx * my;
            const tr = cxx + cyy, det = cxx * cyy - cxy * cxy;
            // Eigenvalues of the covariance matrix -> elongation + major axis angle.
            const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc);
            const ang = Math.abs(cxy) > 1e-9 ? .5 * Math.atan2(2 * cxy, cxx - cyy) : (cxx >= cyy ? 0 : Math.PI / 2);
            return { n: s.n, mean: [Math.round(s.r / n), Math.round(s.g / n), Math.round(s.b / n)], cx: mx, cy: my,
                elong: Math.sqrt(l1 / l2), axis: [Math.cos(ang), Math.sin(ang)],
                major: 2 * Math.sqrt(l1), minor: 2 * Math.sqrt(l2) };
        });
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const cx = c.getContext('2d'), im = cx.createImageData(W, H), d = im.data;
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = reg[i];
                if (r < 0)
                    continue;
                if ((x < W - 1 && reg[i + 1] !== r) || (y < H - 1 && reg[i + W] !== r)) {
                    d[i * 4] = 0;
                    d[i * 4 + 1] = 0;
                    d[i * 4 + 2] = 0;
                    d[i * 4 + 3] = 170;
                }
            }
        cx.putImageData(im, 0, 0);
        regionEdgeCanvas = c;
    }
