/* ============================================================================
     * 08 · DEFORMATION DATA AND LAYER BUILDING
     *    Mesh topology, rigid layers, joint caps, and occlusion underlays.
     * ============================================================================ */
    function buildMesh() {
        const W = spr.width, H = spr.height, nb = bones.length, step = Math.max(4, +v('mc') || 12);
        const xs = [], ys = [];
        for (let x = 0; x < W; x += step)
            xs.push(x);
        if (xs[xs.length - 1] !== W - 1)
            xs.push(W - 1);
        for (let y = 0; y < H; y += step)
            ys.push(y);
        if (ys[ys.length - 1] !== H - 1)
            ys.push(H - 1);
        const cols = xs.length, rows = ys.length, vertices = [], fieldPoints = [], jointBlend = Math.max(3, H * (+v('jr') / 100) * .30);
        const maxInf = MAX_INFLUENCES;
        for (let y = 0; y < rows; y++)
            for (let x = 0; x < cols; x++) {
                const px = xs[x], py = ys[y], ix = Math.max(0, Math.min(W - 1, Math.round(px))), iy = Math.max(0, Math.min(H - 1, Math.round(py))), pix = iy * W + ix;
                const inside = A[pix] > 10;
                if (!nb) {
                    vertices.push({ x: px, y: py, inf: [], out: inside ? 0 : 1 });
                    fieldPoints.push(null);
                    continue;
                }
                // Manual influence edits take priority over automatic corridor ownership
                // so painted corrections always win over generated weights.
                const manual = manualInfluence ? manualInfluence[pix] : -2;
                const lab = lastLabels ? lastLabels[pix] : -1;
                let owner = manual === -1 ? -1 : ((manual >= 0 && manual < nb) ? manual : ((lab >= 0 && lab < nb) ? lab : -1));
                if (owner < 0 && manual !== -1) {
                    let bd = Infinity;
                    for (let b = 0; b < nb; b++) {
                        const q = bones[b], d = ds(px, py, q.h, q.t) / Math.max(2, q.autoHalfWidth || 3);
                        if (d < bd) { bd = d; owner = b; }
                    }
                }
                if (!inside || manual === -1) {
                    // Outside the sprite silhouette: carry no influence so the deformer
                    // leaves the vertex at its rest pose, and mark it so the renderer
                    // skips fully-exterior triangles (no texture work outside the body).
                    vertices.push({ x: px, y: py, inf: [], out: inside ? 0 : 1, owner });
                    fieldPoints.push({ x: px, y: py, inside: false, owner, manual, allowed: [] });
                    continue;
                }
                // Allowed bones: the owner plus hierarchy-connected neighbours whose
                // shared joint lies within the joint-blend radius. Siblings (bones that
                // share the owner's parent) may blend only at that parent's tail joint,
                // so two legs meet smoothly at the pelvis or two arms at the clavicle
                // without an arm ever borrowing weight from a leg. This connectivity
                // gate is what prevents leakage across nearby but disconnected limbs.
                const allowed = [owner];
                for (let bi = 0; bi < nb; bi++) {
                    if (bi === owner) continue;
                    let joint = null;
                    if (bones[bi].p === owner) joint = bones[bi].h;
                    else if (bones[owner].p === bi) joint = bones[owner].h;
                    else if (bones[owner].p >= 0 && bones[bi].p === bones[owner].p) joint = bones[bones[owner].p].t;
                    if (!joint) continue;
                    const jr = jointBlend + Math.max(2, (bones[bi].autoHalfWidth || 2) * .22);
                    if (Math.hypot(px - joint[0], py - joint[1]) <= jr) allowed.push(bi);
                }
                fieldPoints.push({ x: px, y: py, inside, owner, manual, allowed });
                vertices.push({ x: px, y: py, inf: [], out: 0, owner });
            }
        if (nb) {
            const field = buildInfluenceField(fieldPoints, bones, { maxInfluences: maxInf, jointBlend,
                ownerBoost: 1.35, connectivityBoost: 1.18 });
            for (let i = 0; i < vertices.length; i++)
                if (fieldPoints[i]) vertices[i].inf = field.vertices[i];
            mesh = { cols, rows, xs, ys, vertices, tris: [], influenceStats: field.stats };
        }
        const tris = [];
        for (let y = 0; y < rows - 1; y++)
            for (let x = 0; x < cols - 1; x++) {
                const a = y * cols + x, b = a + 1, c = a + cols, d = c + 1;
                tris.push([a, b, d], [a, d, c]);
            }
        if (!mesh || mesh.cols !== cols)
            mesh = { cols, rows, xs, ys, vertices, tris, influenceStats: { totalVertices: vertices.length, influencedVertices: 0, multiInfluenceVertices: 0, averageWeight: 0, byBone: bones.map(() => ({ vertices: 0, averageWeight: 0, maxWeight: 0, bounds: null })) } };
        else mesh.tris = tris;
    }
    /* ---------- gap fillers: swept joint caps + inpainted underlays ---------- */
    function buildFillLayers(labels, W, H, mult) {
        const nb = bones.length, N = W * H;
        capLayers = [];
        underLayers = [];
        underStats = [];
        const crop = (data, bb) => {
            if (bb.x1 < bb.x0)
                return null;
            const w = bb.x1 - bb.x0 + 1, h = bb.y1 - bb.y0 + 1, out = new Uint8ClampedArray(w * h * 4);
            for (let y = 0; y < h; y++) {
                const q = ((y + bb.y0) * W + bb.x0) * 4;
                out.set(data.subarray(q, q + w * 4), y * w * 4);
            }
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            c.getContext('2d').putImageData(new ImageData(out, w, h), 0, 0);
            return { c, x: bb.x0, y: bb.y0 };
        };
        // 1) Swept joint caps: preserve the original local pixels around each pivot.
        for (let ci = 0; ci < nb; ci++) {
            const b = bones[ci];
            if (b.p < 0 || b.p >= nb || b.free) {
                capLayers.push(null);
                continue;
            }
            const pw = Math.max(2, bones[b.p].autoHalfWidth || 2), cw = Math.max(2, b.autoHalfWidth || 2), R = Math.max(pw, cw) * 1.3 * mult, R2 = R * R;
            const data = new Uint8ClampedArray(N * 4), bb = { x0: W, y0: H, x1: -1, y1: -1 };
            for (let y = Math.max(0, Math.floor(b.h[1] - R)); y <= Math.min(H - 1, Math.ceil(b.h[1] + R)); y++)
                for (let x = Math.max(0, Math.floor(b.h[0] - R)); x <= Math.min(W - 1, Math.ceil(b.h[0] + R)); x++) {
                    const i = y * W + x;
                    if (A[i] <= 3 || ignoreMask[i] || labels[i] !== ci)
                        continue;
                    const dx = x - b.h[0], dy = y - b.h[1];
                    if (dx * dx + dy * dy > R2)
                        continue;
                    const q = i * 4;
                    data[q] = SD[q];
                    data[q + 1] = SD[q + 1];
                    data[q + 2] = SD[q + 2];
                    data[q + 3] = SD[q + 3];
                    if (x < bb.x0)
                        bb.x0 = x;
                    if (x > bb.x1)
                        bb.x1 = x;
                    if (y < bb.y0)
                        bb.y0 = y;
                    if (y > bb.y1)
                        bb.y1 = y;
                }
            capLayers.push(crop(data, bb));
        }
        // 2) Palette-preserving occlusion reconstruction.
        // Every child/held-object pixel that lies inside the parent's support envelope
        // is a hidden-surface candidate. The envelope is based on the parent's actual
        // silhouette bounds AND its bone capsule, so a shield over the chest is filled
        // while an arm hanging outside the torso does not create a fake body patch.
        const isDescendant = (child, parent) => { for (let q = child; q >= 0; q = bones[q].p)
            if (q === parent)
                return child !== parent; return false; };
        const n8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
        const range = Math.max(.8, Math.min(1.9, +v('uiRange') / 100 || 1.35));
        for (let pi = 0; pi < nb; pi++) {
            const P = bones[pi];
            if (!ch('ui') || P.free) {
                underLayers.push(null);
                underStats.push({ pixels: 0, reason: 'disabled' });
                continue;
            }
            const pdx = P.t[0] - P.h[0], pdy = P.t[1] - P.h[1], plen2 = pdx * pdx + pdy * pdy || 1, plen = Math.sqrt(plen2);
            const phw = Math.max(3, P.autoHalfWidth || measureBoneProfile(P).half || 3);
            const role = String(P.r || '').toLowerCase(), name = String(P.n || '').toLowerCase();
            const torsoLike = role === 'body' || name.includes('torso') || name.includes('body') || name.includes('spine');
            const capsuleHalf = phw * (torsoLike ? 1.48 : 1.28) * range + H * .012;
            // Visible parent pixels define the real patch extent; use a small margin to
            // permit reconstruction just beneath accessories that overlap the boundary.
            const pb = { x0: W, y0: H, x1: -1, y1: -1 };
            for (let i = 0; i < N; i++)
                if (labels[i] === pi && A[i] > 10) {
                    const x = i % W, y = (i / W) | 0;
                    if (x < pb.x0)
                        pb.x0 = x;
                    if (x > pb.x1)
                        pb.x1 = x;
                    if (y < pb.y0)
                        pb.y0 = y;
                    if (y > pb.y1)
                        pb.y1 = y;
                }
            if (pb.x1 < pb.x0) {
                underLayers.push(null);
                underStats.push({ pixels: 0, reason: 'no visible parent pixels' });
                continue;
            }
            const margin = Math.max(3, Math.round(phw * .35 * range));
            const target = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                const child = labels[i];
                if (child < 0 || child === pi || !isDescendant(child, pi) || A[i] <= 10 || ignoreMask[i])
                    continue;
                const x = i % W, y = (i / W) | 0;
                const tt = ((x - P.h[0]) * pdx + (y - P.h[1]) * pdy) / plen2;
                if (tt < -.22 || tt > 1.22)
                    continue;
                const perp = Math.abs((x - P.h[0]) * pdy - (y - P.h[1]) * pdx) / plen;
                if (perp > capsuleHalf)
                    continue;
                if (x < pb.x0 - margin || x > pb.x1 + margin || y < pb.y0 - margin || y > pb.y1 + margin)
                    continue;
                target[i] = 1;
            }
            let count = 0;
            for (let i = 0; i < N; i++)
                count += target[i];
            if (!count) {
                underLayers.push(null);
                underStats.push({ pixels: 0, reason: 'no child overlap inside parent envelope' });
                continue;
            }
            // Keep only connected candidate patches that actually touch visible parent
            // pixels. This avoids filling detached limbs or exterior accessories.
            const visited = new Uint8Array(N), queue = new Int32Array(N), keep = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                if (!target[i] || visited[i])
                    continue;
                let h = 0, t = 0, touchesParent = false;
                queue[t++] = i;
                visited[i] = 1;
                while (h < t) {
                    const q = queue[h++], x = q % W, y = (q / W) | 0;
                    for (const [ox, oy] of n8) {
                        const xx = x + ox, yy = y + oy;
                        if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                            continue;
                        const j = yy * W + xx;
                        if (labels[j] === pi && A[j] > 10)
                            touchesParent = true;
                        if (target[j] && !visited[j]) {
                            visited[j] = 1;
                            queue[t++] = j;
                        }
                    }
                }
                if (touchesParent)
                    for (let k = 0; k < t; k++)
                        keep[queue[k]] = 1;
            }
            let kept = 0;
            for (let i = 0; i < N; i++)
                kept += keep[i];
            if (!kept) {
                underLayers.push(null);
                underStats.push({ pixels: 0, reason: 'candidate did not touch parent' });
                continue;
            }
            // Multi-source flood from visible parent pixels into the hidden mask. Rather
            // than averaging RGB values, propagate the nearest real parent texel. Every
            // generated pixel therefore stays exactly inside the sprite's existing
            // colour palette (including its outline, highlights and fabric accents).
            const source = new Int32Array(N);
            source.fill(-1);
            const qfill = new Int32Array(N);
            let head = 0, tail = 0;
            for (let i = 0; i < N; i++)
                if (keep[i]) {
                    const x = i % W, y = (i / W) | 0;
                    let best = -1, bestD = 1e9;
                    for (let oy = -2; oy <= 2; oy++)
                        for (let ox = -2; ox <= 2; ox++) {
                            if (!ox && !oy)
                                continue;
                            const xx = x + ox, yy = y + oy;
                            if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                                continue;
                            const j = yy * W + xx;
                            if (labels[j] !== pi || A[j] <= 10)
                                continue;
                            const d = ox * ox + oy * oy;
                            if (d < bestD) {
                                bestD = d;
                                best = j;
                            }
                        }
                    if (best >= 0) {
                        source[i] = best;
                        qfill[tail++] = i;
                    }
                }
            while (head < tail) {
                const i = qfill[head++], x = i % W, y = (i / W) | 0;
                for (const [ox, oy] of n8) {
                    const xx = x + ox, yy = y + oy;
                    if (xx < 0 || yy < 0 || xx >= W || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (keep[j] && source[j] < 0) {
                        source[j] = source[i];
                        qfill[tail++] = j;
                    }
                }
            }
            const data = new Uint8ClampedArray(N * 4), bb = { x0: W, y0: H, x1: -1, y1: -1 };
            let filled = 0;
            for (let i = 0; i < N; i++)
                if (keep[i] && source[i] >= 0) {
                    const q = i * 4, z = source[i] * 4;
                    data[q] = SD[z];
                    data[q + 1] = SD[z + 1];
                    data[q + 2] = SD[z + 2];
                    data[q + 3] = 255;
                    const x = i % W, y = (i / W) | 0;
                    if (x < bb.x0)
                        bb.x0 = x;
                    if (x > bb.x1)
                        bb.x1 = x;
                    if (y < bb.y0)
                        bb.y0 = y;
                    if (y > bb.y1)
                        bb.y1 = y;
                    filled++;
                }
            underLayers.push(crop(data, bb));
            underStats.push({ pixels: filled, candidates: kept, parent: P.n, method: 'nearest-palette-texel' });
        }
    }
    function rebuild() {
        const W = spr.width, H = spr.height, nb = bones.length;
        layers = [];
        legacyLayers = [];
        rigidLayers = [];
        jointZones = [];
        capLayers = [];
        underLayers = [];
        underStats = [];
        edgeCanvas = null;
        lastLabels = null;
        if (nb) {
            calibrateRigInfluence();
            const labels = buildSmartInfluenceMap();
            lastLabels = labels;
            const topologySplits = splitCrossBoneRegions.lastCount || 0;
            const legacy = bones.map(() => new Uint8ClampedArray(W * H * 4));
            const smart = bones.map(() => new Uint8ClampedArray(W * H * 4)), rigid = bones.map(() => new Uint8ClampedArray(W * H * 4));
            const d = new Float32Array(nb);
            const mult = v('jr') / 100 * 10;
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (A[i] <= 3 || labels[i] < 0 || labels[i] >= nb)
                        continue;
                    let m = 1e9;
                    for (let b = 0; b < nb; b++) {
                        const q = bones[b];
                        d[b] = ds(x, y, q.h, q.t) / Math.max(.25, q.rw || 1);
                        if (d[b] < m)
                            m = d[b];
                    }
                    const q = i * 4, win = labels[i];
                    // Smart geodesic region for the inspector; legacy Euclidean region stays available for comparison.
                    const sm = smart[win];
                    sm[q] = SD[q];
                    sm[q + 1] = SD[q + 1];
                    sm[q + 2] = SD[q + 2];
                    sm[q + 3] = SD[q + 3];
                    const manual = manualInfluence ? manualInfluence[i] : -2;
                    if (manual !== -2) {
                        const owner = manual >= 0 && manual < nb ? manual : -1;
                        if (owner >= 0) {
                            const o = legacy[owner];
                            o[q] = SD[q];
                            o[q + 1] = SD[q + 1];
                            o[q + 2] = SD[q + 2];
                            o[q + 3] = SD[q + 3];
                        }
                    }
                    else
                        for (let b = 0; b < nb; b++)
                            if (d[b] <= m + H * (+v('ov') / 100)) {
                                const o = legacy[b];
                                o[q] = SD[q];
                                o[q + 1] = SD[q + 1];
                                o[q + 2] = SD[q + 2];
                                o[q + 3] = SD[q + 3];
                            }
                    const ro = rigid[win];
                    ro[q] = SD[q];
                    ro[q + 1] = SD[q + 1];
                    ro[q + 2] = SD[q + 2];
                    ro[q + 3] = SD[q + 3];
                }
            // Build a coloured boundary overlay so the user can see each bone's range
            // as a crisp outline, not only a tinted fill.
            const edge = new Uint8Array(W * H);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (A[i] <= 10)
                        continue;
                    const lb = labels[i];
                    if (lb < 0 || lb >= nb)
                        continue;
                    let e = false;
                    if (x === 0 || x === W - 1 || y === 0 || y === H - 1)
                        e = true;
                    else {
                        const n4 = [i - 1, i + 1, i - W, i + W];
                        for (const ni of n4) {
                            if (A[ni] <= 10 || labels[ni] !== lb) {
                                e = true;
                                break;
                            }
                        }
                    }
                    if (e)
                        edge[i] = lb + 1;
                }
            const ec = document.createElement('canvas');
            ec.width = W;
            ec.height = H;
            const ecx = ec.getContext('2d');
            const eim = ecx.createImageData(W, H), ed = eim.data;
            for (let i = 0; i < W * H; i++) {
                const e = edge[i];
                if (e) {
                    const rgb = hslToRgb(e - 1);
                    ed[i * 4] = rgb[0];
                    ed[i * 4 + 1] = rgb[1];
                    ed[i * 4 + 2] = rgb[2];
                    ed[i * 4 + 3] = 255;
                }
            }
            ecx.putImageData(eim, 0, 0);
            edgeCanvas = ec;
            const toCanvases = arr => arr.map(a => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(a, W, H), 0, 0); return c; });
            layers = toCanvases(smart);
            legacyLayers = toCanvases(legacy);
            rigidLayers = toCanvases(rigid);
            buildFillLayers(labels, W, H, mult);
            const manualCount = manualInfluence ? manualInfluence.reduce((n, v) => n + (v !== -2 ? 1 : 0), 0) : 0;
            let opaquePixels = 0, mappedPixels = 0;
            for (let i = 0; i < W * H; i++)
                if (A[i] > 10) {
                    opaquePixels++;
                    if (labels[i] >= 0 && labels[i] < nb)
                        mappedPixels++;
                }
            const unmappedPixels = opaquePixels - mappedPixels, coveragePercent = opaquePixels ? 100 * mappedPixels / opaquePixels : 0;
            debugState.rig = {
                width: W,
                height: H,
                totalOpaquePixels: opaquePixels,
                mappedPixels,
                unmappedPixels,
                coveragePercent,
                orientation: { ...orientation },
                poseAnalysis: {
                    leftArm: rigAnalysis?.armPoseL ? {
                        end: rigAnalysis.armPoseL.end,
                        elbow: rigAnalysis.armPoseL.elbow,
                        confidence: rigAnalysis.armPoseL.confidence
                    } : null,
                    rightArm: rigAnalysis?.armPoseR ? {
                        end: rigAnalysis.armPoseR.end,
                        elbow: rigAnalysis.armPoseR.elbow,
                        confidence: rigAnalysis.armPoseR.confidence
                    } : null
                },
                bones: bones.map((b, i) => ({
                    index: i, name: b.n, parent: b.p, head: b.h.slice(), tail: b.t.slice(),
                    pixels: b.influencePixels || 0, percent: b.influencePercent || 0,
                    bounds: b.influenceBounds, poseClass: b.poseClass, poseMobility: b.poseMobility,
                    contactLock: b.contactLock, restAngle: b.restAngle, restLength: b.restLength,
                    underlay: underStats[i] || null
                })),
                labels: new Int16Array(labels),
                underlayPixels: underStats.reduce((sum, item) => sum + (item.pixels || 0), 0),
                regions: regionCount,
                manualOverridePixels: manualCount,
                influenceField: mesh?.influenceStats || null
            };
            computeSwingLimits();
            if (sel >= 0 && sel < nb)
                updateBoneInfluenceInfo();
            const corridorMoved = enforceBoneSupport.lastMoved || 0;
            const corridorUnclaimed = enforceBoneSupport.unclaimed || 0;
            const uncertain = bones.filter(b => (b.influenceConfidence || 0) < .35).length;
            const misplaced = bones.filter(b => b.insideSilhouette === false).length;
            const ovMoves = resolveColorOverlaps.lastMoves || 0, thinFixed = completeThinParts.lastFixed || 0, topologyMoves = splitCrossBoneRegions.lastMoved || 0;
            const ovlTxt = (ch('ovlFix') && ovMoves) ? ` تم تحويل ${ovMoves} جزء لوني متداخل للعظمة الأقرب لونًا.` : '';
            const thinTxt = (ch('thinFix') && thinFixed) ? ` اتصلحت ${thinFixed} منطقة دقيقة (خيوط/ملحقات).` : '';
            const topologyTxt = topologySplits ? ` تم تقسيم ${topologySplits} منطقة لونية متصلة مكانيًا على ${topologyMoves} بكسل حدودي/داخلي حسب أقرب أجزاء تشريحية.` : '';
            const clamped = swingLimits ? bones.filter((_, i) => swingLimits[i]).length : 0;
            const clampTxt = clamped ? ` حدود تأرجح آمنة اتحددت لـ ${clamped} عظمة.` : '';
            const hiddenPixels = underStats.reduce((a, q) => a + (q.pixels || 0), 0), hiddenParents = underStats.filter(q => (q.pixels || 0) > 0).length;
            const hiddenTxt = !ch('ui') ? ' ترميم المناطق المخفية متوقف.' : hiddenPixels ? ` أعيد بناء ${hiddenPixels} بكسل مخفي من ألوان أصلية في الباليت خلف ${hiddenParents} منطقة/عظمة أم.` : ' لم يُكتشف تداخل مؤكد يحتاج ترميمًا خلف العظام؛ جرّب زيادة مدى الترميم أو راجع ترتيب الأب/الابن.';
            const fieldStats = mesh?.influenceStats;
            const fieldTxt = fieldStats ? ` شبكة التأثير: ${fieldStats.multiInfluenceVertices} نقطة متعددة التأثير من ${fieldStats.influencedVertices}، بمتوسط وزن ${fieldStats.averageWeight.toFixed(2)}.` : '';
            $('rigReport').textContent = `تم تحليل ${nb} عظمة: توزيع بملكية بكسل حصرية وممرات تشريحية خاصة بكل عظمة.${fieldTxt} تغطية السيلويت ${coveragePercent.toFixed(1)}% (${unmappedPixels} بكسل غير مسند — غالبًا ظلال أو تفاصيل بعيدة عن محور العظام).${topologyTxt}${ovlTxt}${thinTxt}${clampTxt} تم تصحيح ${corridorMoved} بكسل خرج عن الممرات قبل التثبيت.${hiddenTxt}${uncertain ? ` توجد ${uncertain} عظمة بثقة هندسية منخفضة.` : ''}${misplaced ? ` ${misplaced} عظمة خطها بره حدود الجسم — راجع لون منطقتها.` : ''}`;
        }
        buildMesh();
        if (debugState.rig)
            debugState.rig.influenceField = mesh?.influenceStats || null;
    }
