/* ============================================================================
     * 11 · RENDERING PIPELINE
     *    Articulated, cutout, and mesh renderers; frame and atlas composition.
     * ============================================================================ */
    function footBones() {
        let f = bones.map((b, i) => i).filter(i => bones[i].r === 'knee' && !bones.some(c => c.p === i));
        if (!f.length)
            f = bones.map((b, i) => i).filter(i => bones[i].r === 'leg' && !bones.some(c => c.p === i));
        return f;
    }
    function closeGaps(ctx, S, R) {
        const im = ctx.getImageData(0, 0, S, S), d = im.data, o = new Uint8ClampedArray(d), dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const i = (y * S + x) * 4;
                if (o[i + 3] > 40)
                    continue;
                for (let r = 1; r <= R; r++) {
                    let done = false;
                    for (const [dx, dy] of dirs) {
                        const x1 = x + dx * r, y1 = y + dy * r, x2 = x - dx * r, y2 = y - dy * r;
                        if (x1 < 0 || y1 < 0 || x1 >= S || y1 >= S || x2 < 0 || y2 < 0 || x2 >= S || y2 >= S)
                            continue;
                        const a = (y1 * S + x1) * 4, b = (y2 * S + x2) * 4;
                        if (o[a + 3] > 128 && o[b + 3] > 128) {
                            d[i] = (o[a] + o[b]) >> 1;
                            d[i + 1] = (o[a + 1] + o[b + 1]) >> 1;
                            d[i + 2] = (o[a + 2] + o[b + 2]) >> 1;
                            d[i + 3] = Math.min(o[a + 3], o[b + 3]);
                            done = true;
                            break;
                        }
                    }
                    if (done)
                        break;
                }
            }
        ctx.putImageData(im, 0, 0);
    }
    function renderArticulatedFrame(ctx, anim, t, S, o, F, G0, g) {
        if (!bones.length) {
            ctx.setTransform(...mul(F, G0));
            ctx.drawImage(textureSpr || spr, 0, 0);
            return;
        }
        const W = spr.width, H = spr.height, ang = solveContactConstraints(boneAngles(anim, t, o));
        const build = G => { const M = [], get = b => M[b] || (M[b] = mul(bones[b].p < 0 ? G : get(bones[b].p), rotAbout(ang[b], bones[b].h))); bones.forEach((_, b) => get(b)); return M; };
        let G = G0, M = build(G);
        const feet = footBones();
        let ref = H - 1, lift = Math.max(0, -g.y * H);
        const lowest = () => Math.max(...feet.map(b => tp(M[b], bones[b].t[0], bones[b].t[1])[1]));
        if (feet.length) {
            ref = Math.max(...feet.map(b => bones[b].t[1]));
            if (o.gl) {
                G = mul([1, 0, 0, 1, 0, (ref - lowest()) * g.lock], G);
                M = build(G);
            }
            lift = Math.max(0, ref - lowest());
        }
        if (o.sd) {
            const sc = 1 / (1 + lift / H * 4), cx = F[0] * (W / 2 + G[4]) + F[4], cy = F[3] * ref + F[5], rx = Math.abs(F[3]) * W * .3 * sc;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = `rgba(0,0,0,${.3 * sc})`;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, rx * .22, 0, 0, 7);
            ctx.fill();
        }
        const order = bones.map((b, i) => i).sort((a, b) => bones[a].z - bones[b].z || a - b), T = m => ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
        // 1) underlays: inpainted parent colour that shows when a limb leaves
        if (o.ui)
            for (const b of order) {
                const L = underLayers[b];
                if (L) {
                    T(mul(F, M[b]));
                    ctx.drawImage(L.c, L.x, L.y);
                }
            }
        // 2) swept caps: child's joint pixels repeated along the rotation arc (closes the wedge gap)
        if (o.sw)
            for (const b of order) {
                const L = capLayers[b];
                if (!L)
                    continue;
                const th = ang[b], m = Math.min(10, Math.max(1, Math.ceil(Math.abs(th) / .1))), PM = bones[b].p < 0 ? G : M[bones[b].p];
                for (let j = 0; j < m; j++) {
                    T(mul(F, mul(PM, rotAbout(th * j / m, bones[b].h))));
                    ctx.drawImage(L.c, L.x, L.y);
                }
            }
        // 3) rigid layers on top, in z order
        for (const b of order) {
            if (!rigidLayers[b])
                continue;
            T(mul(F, M[b]));
            ctx.drawImage(rigidLayers[b], 0, 0);
        }
    }
    /* ---------- render ---------- */
    function gen(anim, n, S, o) {
        const W = spr.width, H = spr.height, k = Math.min(S * .66 / W, S * .76 / H), fs = o.flip ? -1 : 1, out = [], F = [k * fs, 0, 0, k, S / 2 - W / 2 * k * fs, S * .92 - H * k];
        const order = bones.map((b, i) => i).sort((a, b) => bones[a].z - bones[b].z);
        for (let i = 0; i < n; i++) {
            const t = i / n, g = glob(anim, t, o.amp, o.mode === 'articulated' && o.gl), cv = document.createElement('canvas');
            cv.width = cv.height = S;
            const x = cv.getContext('2d', { willReadFrequently: true });
            x.imageSmoothingEnabled = !o.pixel;
            const G = o.mode === 'articulated' ? [1, 0, 0, 1, g.x * H, g.y * H] : mul([1, 0, 0, 1, g.x * H, g.y * H], scaleAbout(g.sx, g.sy, W / 2, H));
            const T = m => x.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
            if (o.mode === 'mesh')
                renderMeshFrameWeighted(x, anim, t, S, o, F, G);
            else if (o.mode === 'mesh-legacy')
                renderMeshFrameLegacy(x, anim, t, S, o, F, G);
            else if (o.mode === 'articulated')
                renderArticulatedFrame(x, anim, t, S, o, F, G, g);
            else {
                const M = [], contactAngles = solveContactConstraints(boneAngles(anim, t, o)), get = b => M[b] || (M[b] = mul(bones[b].p < 0 ? G : get(bones[b].p), rotAbout(contactAngles[b], bones[b].h)));
                if (!bones.length) {
                    T(mul(F, G));
                    x.drawImage(spr, 0, 0);
                }
                else
                    order.forEach(b => { if (!legacyLayers[b])
                        return; T(mul(F, get(b))); x.drawImage(legacyLayers[b], 0, 0); });
            }
            if (o.mode === 'articulated' && o.cl)
                closeGaps(x, S, o.clr);
            if (g.fl > 0) {
                x.setTransform(1, 0, 0, 1, 0, 0);
                x.globalCompositeOperation = 'source-atop';
                x.fillStyle = `rgba(255,255,255,${g.fl})`;
                x.fillRect(0, 0, S, S);
            }
            out.push(cv);
        }
        return out;
    }
    function render() {
        document.querySelectorAll('input[type=range]').forEach(r => { if (r.nextElementSibling)
            r.nextElementSibling.textContent = r.value; });
        O = opts();
        frames = gen(O.anim, O.n, O.S, O);
        const rows = Math.ceil(O.n / O.cols), sh = $('sh');
        sh.width = O.S * O.cols;
        sh.height = O.S * rows;
        const x = sh.getContext('2d');
        frames.forEach((f, i) => x.drawImage(f, (i % O.cols) * O.S, Math.floor(i / O.cols) * O.S));
        $('pv').width = $('pv').height = O.S;
        // Large previews: crisp for pixel art, smooth otherwise.
        $('pv').style.imageRendering = $('sh').style.imageRendering = O.pixel ? 'pixelated' : 'auto';
        $('shInfo').textContent = `${sh.width}×${sh.height}px · ${O.n} فريم · ${O.S}px`;
        cur = 0;
    }
