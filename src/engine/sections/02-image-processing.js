/* ============================================================================
     * 02 · IMAGE INGESTION AND PREPROCESSING
     *    Source loading, trimming, background detection, and edge cleanup.
     * ============================================================================ */
    function trim() {
        const c = document.createElement('canvas');
        c.width = src.width;
        c.height = src.height;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(src, 0, 0);
        const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
        /* v5.3.1: validated background removal (see engine header below). */
        const alpha = new Uint8Array(c.width * c.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
        if (ch('rm') && hasOpaquePerimeter(alpha, c.width, c.height, 10))
            smartRemoveBackground(d, c.width, c.height, +v('bgTol') > 0 ? 2 + (+v('bgTol')) * 0.4 : 0);
        else
            bgStats = null;
        x.putImageData(im, 0, 0);
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++)
            for (let i = 0; i < c.width; i++)
                if (d[(y * c.width + i) * 4 + 3] > 10) {
                    if (i < x0)
                        x0 = i;
                    if (i > x1)
                        x1 = i;
                    if (y < y0)
                        y0 = y;
                    if (y > y1)
                        y1 = y;
                }
        if (x1 < 0) {
            x0 = 0;
            y0 = 0;
            x1 = c.width - 1;
            y1 = c.height - 1;
        }
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        spr = document.createElement('canvas');
        spr.width = w;
        spr.height = h;
        const sx = spr.getContext('2d');
        sx.drawImage(c, x0, y0, w, h, 0, 0, w, h);
        SD = sx.getImageData(0, 0, w, h).data;
        A = new Uint8Array(w * h);
        ignoreMask = new Uint8Array(w * h);
        ignoreAny = false;
        manualInfluence = new Int16Array(w * h);
        manualInfluence.fill(-2);
        manualInfluenceOwner = new Int16Array(w * h);
        manualInfluenceOwner.fill(-2);
        baseInfluenceLabels = null;
        influenceUndoStack = [];
        activeInfluenceUndo = null;
        for (let i = 0; i < w * h; i++)
            A[i] = SD[i * 4 + 3];
        // debug/test hook: the trimmed sprite + its raw pixel data + trim offset
        debugState.background = { width: w, height: h, offsetX: x0, offsetY: y0, sprite: spr, pixels: SD };
        computeDT();
        segmentRegions();
        regionOverride.clear();
        buildTextureSource();
    }
    /* --------------------------------------------------------------------------
     * 02.1 · SMART BACKGROUND REMOVAL
     * --------------------------------------------------------------------------
     * v5.3.1 smart background removal engine (v3, validated) ----------
       Diagnosed on real screenshots: flat/near-flat backgrounds where the asset's
       own outline colour sits within a few RGB units of the background colour.
       The old fixed tolerance (34) swallowed such assets almost entirely, and the
       free "gradient march" crawled through anti-aliased edges into the body.
       This engine fixes both:
       1) BORDER CLUSTERS, side-tagged: a colour is a background seed only if it
          appears on >= 3 of the 4 image sides (a weapon crossing the edge appears
          on 1-2 sides only and survives). Cluster chains within the envelope join
          gradients as extra seeds.
       2) AUTO TOLERANCE from the border's own noise: tolerance = 1.6 * p95 border
          deviation + 2, clamped to [6, 30]. A perfectly flat background gets tol 6
          (so an outline 12 units away survives); a gradient gets up to 30.
       3) CONSTRAINED MARCH: a non-seed pixel joins the background only if it is
          within a small step of a nearby background pixel AND still inside the
          colour envelope of the seeds AND at most maxDepth steps from a true seed
          (marching across a flat region is depth-capped, so the flood cannot
          wander through the interior of the character).
       4) INTERIOR REFILL: any removed region NOT connected to the image border
          (a hole eaten inside the body) is put back.
       5) de-fringe + feather remain as before (option toggles). */
    let bgStats = null;
    function smartRemoveBackground(d, W, H, userTol) {
        const N = W * H;
        const R = i => d[i * 4], G = i => d[i * 4 + 1], B = i => d[i * 4 + 2];
        /* --- 1) border ring, side-tagged greedy clustering --- */
        const sides = []; // [index, sideId]
        for (let x = 0; x < W; x++) {
            sides.push([x, 0], [(H - 1) * W + x, 1]);
        }
        for (let y = 0; y < H; y++) {
            sides.push([y * W, 2], [y * W + W - 1, 3]);
        }
        const sideLen = [W, W, H, H];
        const clusters = [];
        for (const [i, sd] of sides) {
            if (d[i * 4 + 3] < 200)
                continue;
            const c = [R(i), G(i), B(i)];
            let hit = null;
            for (const cl of clusters) {
                const dr = c[0] - cl.cent[0], dg = c[1] - cl.cent[1], db = c[2] - cl.cent[2];
                if (dr * dr + dg * dg + db * db <= 12 * 12 * 3) {
                    hit = cl;
                    break;
                }
            }
            if (hit) {
                hit.n++;
                hit.sidec[sd]++;
                hit.cent[0] += (c[0] - hit.cent[0]) / hit.n;
                hit.cent[1] += (c[1] - hit.cent[1]) / hit.n;
                hit.cent[2] += (c[2] - hit.cent[2]) / hit.n;
            }
            else {
                const cl = { cent: c, n: 1, sidec: [0, 0, 0, 0] };
                cl.sidec[sd] = 1;
                clusters.push(cl);
            }
        }
        bgStats = { clusters: [], removed: 0, enclosed: 0, W, H, tol: 0 };
        if (!clusters.length) {
            bgStats.note = 'الحدود شفافة بالكامل — مفيش خلفية تتشال';
            updateBgReport();
            return;
        }
        /* --- 2) auto tolerance from border deviation p95 --- */
        const devs = [];
        for (const [i] of sides) {
            if (d[i * 4 + 3] < 200)
                continue;
            const r = R(i), g = G(i), b = B(i);
            let best = 1e9;
            for (const cl of clusters) {
                const dr = r - cl.cent[0], dg = g - cl.cent[1], db = b - cl.cent[2], q = dr * dr + dg * dg + db * db;
                if (q < best)
                    best = q;
            }
            devs.push(Math.sqrt(best));
        }
        devs.sort((a, b) => a - b);
        const p95 = devs.length ? devs[Math.min(devs.length - 1, Math.floor(devs.length * .95))] : 0;
        let tol = userTol > 0 ? userTol : Math.max(6, Math.min(30, p95 * 1.6 + 2));
        const t2 = tol * tol * 3;
        const env = Math.max(30, tol * 2.2), env2 = env * env * 3;
        const stepBudget = t2 * .55, maxDepth = 8;
        /* --- 3) core seeds: presence on >= 3 sides --- */
        const presence = cl => { let p = 0; for (let s = 0; s < 4; s++)
            if (cl.sidec[s] >= Math.max(3, sideLen[s] * .05))
                p++; return p; };
        const cores = clusters.filter(cl => presence(cl) >= 3);
        const included = new Set(cores.map(c => c));
        if (cores.length) {
            let changed = true;
            while (changed) {
                changed = false;
                for (const cl of clusters) {
                    if (included.has(cl))
                        continue;
                    for (const inc of clusters) {
                        if (!included.has(inc))
                            continue;
                        const dr = cl.cent[0] - inc.cent[0], dg = cl.cent[1] - inc.cent[1], db = cl.cent[2] - inc.cent[2];
                        if (dr * dr + dg * dg + db * db <= env2) {
                            included.add(cl);
                            changed = true;
                            break;
                        }
                    }
                }
            }
        }
        else {
            let best = clusters[0];
            for (const cl of clusters)
                if (cl.n > best.n)
                    best = cl;
            included.add(best);
        }
        const seeds = [...included].map(cl => cl.cent);
        /* --- 4) constrained flood --- */
        const isBG = new Uint8Array(N), visited = new Uint8Array(N), depth = new Uint8Array(N);
        const q = new Int32Array(N);
        let qh = 0, qt = 0;
        const nearSeed = i => {
            const r = R(i), g = G(i), b = B(i);
            let best = 1e9;
            for (const s of seeds) {
                const dr = r - s[0], dg = g - s[1], db = b - s[2], qq = dr * dr + dg * dg + db * db;
                if (qq < best)
                    best = qq;
                if (best <= t2)
                    return best;
            }
            return best;
        };
        const push = (i, ref, dep) => {
            if (visited[i])
                return;
            visited[i] = 1;
            if (d[i * 4 + 3] < 200) {
                isBG[i] = 1;
                depth[i] = 0;
                q[qt++] = i;
                return;
            }
            const ds = nearSeed(i);
            if (ds <= t2) {
                isBG[i] = 1;
                depth[i] = 0;
                q[qt++] = i;
                return;
            }
            if (ref < 0 || dep >= maxDepth)
                return;
            if (ds > env2)
                return;
            const dr = R(i) - R(ref), dg = G(i) - G(ref), db = B(i) - B(ref);
            if (dr * dr + dg * dg + db * db <= stepBudget) {
                isBG[i] = 1;
                depth[i] = dep + 1;
                q[qt++] = i;
            }
        };
        for (let x = 0; x < W; x++) {
            push(x, -1, 0);
            push((H - 1) * W + x, -1, 0);
        }
        for (let y = 0; y < H; y++) {
            push(y * W, -1, 0);
            push(y * W + W - 1, -1, 0);
        }
        while (qh < qt) {
            const i = q[qh++], xi = i % W, yi = (i - xi) / W, dep = depth[i];
            if (xi > 0)
                push(i - 1, i, dep);
            if (xi < W - 1)
                push(i + 1, i, dep);
            if (yi > 0)
                push(i - W, i, dep);
            if (yi < H - 1)
                push(i + W, i, dep);
        }
        /* --- 5) interior refill: eaten regions not connected to the border --- */
        const reach = new Uint8Array(N);
        let qh2 = 0, qt2 = 0;
        const q2 = new Int32Array(N);
        for (let x = 0; x < W; x++)
            for (const i of [x, (H - 1) * W + x])
                if (isBG[i] && !reach[i]) {
                    reach[i] = 1;
                    q2[qt2++] = i;
                }
        for (let y = 0; y < H; y++)
            for (const i of [y * W, y * W + W - 1])
                if (isBG[i] && !reach[i]) {
                    reach[i] = 1;
                    q2[qt2++] = i;
                }
        while (qh2 < qt2) {
            const i = q2[qh2++], xi = i % W, yi = (i - xi) / W;
            if (xi > 0 && isBG[i - 1] && !reach[i - 1]) {
                reach[i - 1] = 1;
                q2[qt2++] = i - 1;
            }
            if (xi < W - 1 && isBG[i + 1] && !reach[i + 1]) {
                reach[i + 1] = 1;
                q2[qt2++] = i + 1;
            }
            if (yi > 0 && isBG[i - W] && !reach[i - W]) {
                reach[i - W] = 1;
                q2[qt2++] = i - W;
            }
            if (yi < H - 1 && isBG[i + W] && !reach[i + W]) {
                reach[i + W] = 1;
                q2[qt2++] = i + W;
            }
        }
        let refilled = 0;
        for (let i = 0; i < N; i++)
            if (isBG[i] && !reach[i]) {
                isBG[i] = 0;
                refilled++;
            }
        /* --- 6) apply + de-fringe + feather --- */
        let removed = 0;
        for (let i = 0; i < N; i++)
            if (isBG[i] && d[i * 4 + 3] > 10) {
                d[i * 4 + 3] = 0;
                removed++;
            }
        bgStats.removed = removed;
        bgStats.refilled = refilled;
        bgStats.tol = Math.round(tol * 10) / 10;
        bgStats.seeds = seeds.length;
        bgStats.clusters = seeds.map(s => ({ col: [Math.round(s[0]), Math.round(s[1]), Math.round(s[2])] }));
        if (ch('bgFringe'))
            defringe(d, W, H, isBG);
        if (ch('bgFeather'))
            featherEdge(d, W, H, isBG);
        /* enclosed survivors: kept pixels that match a seed colour tightly */
        let enc = 0;
        for (let i = 0; i < N; i++) {
            if (d[i * 4 + 3] <= 10 || isBG[i])
                continue;
            if (nearSeed(i) <= t2)
                enc++;
        }
        bgStats.enclosed = enc;
        updateBgReport();
    }
    /* Un-mix background colour from the outermost asset pixels: estimate the local
       background from removed neighbours and pull the pixel colour away from it. */
    function defringe(d, W, H, isBG) {
        const alpha = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++)
            alpha[i] = d[i * 4 + 3] / 255;
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (d[i * 4 + 3] <= 10 || isBG[i])
                    continue;
                const nbg = validCardinalNeighbors(i, W, H).some(j => isBG[j]);
                if (!nbg)
                    continue;
                let br = 0, bg = 0, bb = 0, bn = 0;
                const acc = j => { if (j >= 0 && j < W * H && isBG[j]) {
                    br += d[j * 4];
                    bg += d[j * 4 + 1];
                    bb += d[j * 4 + 2];
                    bn++;
                } };
                for (const j of validCardinalNeighbors(i, W, H)) acc(j);
                if (!bn)
                    continue;
                br /= bn;
                bg /= bn;
                bb /= bn;
                const a = Math.max(.35, alpha[i]);
                d[i * 4] = Math.max(0, Math.min(255, (d[i * 4] - (1 - a) * br) / a));
                d[i * 4 + 1] = Math.max(0, Math.min(255, (d[i * 4 + 1] - (1 - a) * bg) / a));
                d[i * 4 + 2] = Math.max(0, Math.min(255, (d[i * 4 + 2] - (1 - a) * bb) / a));
            }
    }
    /* Soften fully-opaque stragglers sitting right on the boundary. */
    function featherEdge(d, W, H, isBG) {
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (isBG[i] || d[i * 4 + 3] <= 10 || d[i * 4 + 3] >= 250)
                    continue;
                let bgNear = false;
                if (x > 0 && isBG[i - 1])
                    bgNear = true;
                if (x < W - 1 && isBG[i + 1])
                    bgNear = true;
                if (y > 0 && isBG[i - W])
                    bgNear = true;
                if (y < H - 1 && isBG[i + W])
                    bgNear = true;
                if (!bgNear)
                    continue;
                if (d[i * 4 + 3] === 255)
                    d[i * 4 + 3] = 200;
            }
    }
    function updateBgReport() {
        const element = $('bgReport');
        if (!element)
            return;
        if (!bgStats) {
            element.style.display = 'none';
            element.replaceChildren();
            return;
        }
        element.style.display = 'block';
        element.replaceChildren();
        if (bgStats.note) {
            element.textContent = bgStats.note;
            return;
        }
        const removedPercent = (bgStats.removed / Math.max(1, bgStats.W * bgStats.H) * 100).toFixed(1);
        const text = document.createTextNode(`اتشالت ${bgStats.removed} بكسل خلفية (${removedPercent}%) · ألوان الخلفية: ${bgStats.clusters.length} `);
        element.append(text);
        for (const cluster of bgStats.clusters) {
            const swatch = document.createElement('span');
            swatch.setAttribute('aria-label', `RGB ${cluster.col.join(', ')}`);
            swatch.title = `RGB ${cluster.col.join(', ')}`;
            swatch.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:3px;border:1px solid #999;vertical-align:-1px;margin-inline:2px';
            swatch.style.backgroundColor = `rgb(${cluster.col.join(',')})`;
            element.append(swatch);
        }
        element.append(document.createTextNode(` · تسامح مستخدم: ${bgStats.tol} (تلقائي من ضوضاء الحدود) · ${bgStats.refilled} بكسل جوه الجسم اترجعوا بعد ما الفيضان حاول ياخدهم · ${bgStats.enclosed} بكسل بلون الخلفية محميّين جوه الأسيت (لمعة/بياض عين).`));
    }
    /* --------------------------------------------------------------------------
     * 02.2 · TEXTURE EDGE PADDING
     * -------------------------------------------------------------------------- */
    function buildTextureSource() {
        if (!spr) {
            textureSpr = null;
            return;
        }
        if (!ch('pad')) {
            textureSpr = spr;
            return;
        }
        const W = spr.width, H = spr.height, c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(spr, 0, 0);
        const im = cx.getImageData(0, 0, W, H), d = im.data, known = new Uint8Array(W * H);
        for (let i = 0; i < known.length; i++)
            known[i] = d[i * 4 + 3] > 8 ? 1 : 0;
        // Copy only RGB into nearby transparent texels; alpha remains transparent.
        for (let pass = 0; pass < 3; pass++) {
            const next = known.slice(), updates = [];
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (known[i])
                        continue;
                    let rr = 0, gg = 0, bb = 0, n = 0;
                    for (let oy = -1; oy <= 1; oy++)
                        for (let ox = -1; ox <= 1; ox++) {
                            if (!ox && !oy)
                                continue;
                            const xx = x + ox, yy = y + oy;
                            if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                                continue;
                            const j = yy * W + xx;
                            if (!known[j])
                                continue;
                            rr += d[j * 4];
                            gg += d[j * 4 + 1];
                            bb += d[j * 4 + 2];
                            n++;
                        }
                    if (n) {
                        updates.push([i, Math.round(rr / n), Math.round(gg / n), Math.round(bb / n)]);
                        next[i] = 1;
                    }
                }
            for (const [i, r, g, b] of updates) {
                d[i * 4] = r;
                d[i * 4 + 1] = g;
                d[i * 4 + 2] = b;
            }
            known.set(next);
        }
        cx.putImageData(im, 0, 0);
        textureSpr = c;
    }
