/* ============================================================================
     * 12 · EDITOR INTERACTION
     *    Canvas overlays, bone handles, direct influence painting, and undo.
     * ============================================================================ */
    const ed = $('ed');
    historyUi = { undo: $('undo'), redo: $('redo') };
    historyUi.undo.onclick = () => historyUndo();
    historyUi.redo.onclick = () => historyRedo();
    updateHistoryUi();
    /* Fit the editor canvas to whatever room the stage gives it, so the whole asset is always visible. */
    function editorScale(W, H) {
        const box = ed.parentElement;
        const bw = Math.max(160, box.clientWidth - 16), bh = Math.max(160, box.clientHeight - 16);
        return Math.max(.25, Math.min(bw / W, bh / H));
    }
    function drawEd() {
        const W = spr.width, H = spr.height, es = editorScale(W, H);
        const hr = Math.max(5, Math.min(10, es * .9)); // handle radius grows a little with zoom
        ed.width = Math.round(W * es);
        ed.height = Math.round(H * es);
        ed._es = es;
        const x = ed.getContext('2d');
        x.imageSmoothingEnabled = !ch('px'); // crisp pixels when zoomed in on pixel art
        x.globalAlpha = .9;
        x.drawImage(spr, 0, 0, ed.width, ed.height);
        x.globalAlpha = 1;
        if (ch('infHeat') && mesh && sel >= 0 && !drag) {
            x.save();
            const radius = Math.max(2, Math.min(7, es * 2.2));
            for (const q of mesh.vertices) {
                if (q.out || !q.inf?.length) continue;
                const hit = q.inf.find(it => it.b === sel);
                const w = hit?.w || 0;
                if (w <= 0) continue;
                // Blue = weak, yellow = medium, red = strong; alpha preserves the sprite.
                const hue = 235 - Math.round(Math.min(1, w) * 235);
                x.fillStyle = `hsla(${hue}, 95%, 55%, ${Math.min(.72, .18 + w * .58)})`;
                x.beginPath();
                x.arc(q.x * es, q.y * es, radius * (.65 + w), 0, Math.PI * 2);
                x.fill();
            }
            x.restore();
        }
        if (ch('rg') && !drag && !brushDown)
            bones.forEach((b, i) => {
                if (!layers[i])
                    return;
                const c = document.createElement('canvas');
                c.width = W;
                c.height = H;
                const cx = c.getContext('2d');
                cx.drawImage(layers[i], 0, 0);
                cx.globalCompositeOperation = 'source-atop';
                cx.globalAlpha = .5;
                cx.fillStyle = col(i);
                cx.fillRect(0, 0, W, H);
                x.drawImage(c, 0, 0, ed.width, ed.height);
            });
        // Crisp coloured outlines of each bone's actual territory boundary.
        if (ch('rg') && edgeCanvas && !drag) {
            x.globalAlpha = .9;
            x.drawImage(edgeCanvas, 0, 0, ed.width, ed.height);
            x.globalAlpha = 1;
        }
        // Make the selected bone's exact editable boundary stand out from the other territories.
        if (ch('rg') && sel >= 0 && lastLabels && !drag) {
            const hi = document.createElement('canvas');
            hi.width = W;
            hi.height = H;
            const hx = hi.getContext('2d'), him = hx.createImageData(W, H), hd = him.data;
            for (let y = 0; y < H; y++)
                for (let xx = 0; xx < W; xx++) {
                    const i = y * W + xx;
                    if (lastLabels[i] !== sel)
                        continue;
                    let edge = xx === 0 || y === 0 || xx === W - 1 || y === H - 1;
                    if (!edge)
                        edge = lastLabels[i - 1] !== sel || lastLabels[i + 1] !== sel || lastLabels[i - W] !== sel || lastLabels[i + W] !== sel;
                    if (edge) {
                        hd[i * 4] = 255;
                        hd[i * 4 + 1] = 255;
                        hd[i * 4 + 2] = 255;
                        hd[i * 4 + 3] = 255;
                    }
                }
            hx.putImageData(him, 0, 0);
            x.drawImage(hi, 0, 0, ed.width, ed.height);
        }
        if (ch('mg') && mesh && v('mode') === 'mesh') {
            x.save();
            x.strokeStyle = 'rgba(30,180,220,.55)';
            x.lineWidth = .65;
            for (let y = 0; y < mesh.rows; y++) {
                x.beginPath();
                for (let xx = 0; xx < mesh.cols; xx++) {
                    const q = mesh.vertices[y * mesh.cols + xx];
                    if (xx === 0)
                        x.moveTo(q.x * es, q.y * es);
                    else
                        x.lineTo(q.x * es, q.y * es);
                }
                x.stroke();
            }
            for (let xx = 0; xx < mesh.cols; xx++) {
                x.beginPath();
                for (let y = 0; y < mesh.rows; y++) {
                    const q = mesh.vertices[y * mesh.cols + xx];
                    if (y === 0)
                        x.moveTo(q.x * es, q.y * es);
                    else
                        x.lineTo(q.x * es, q.y * es);
                }
                x.stroke();
            }
            x.restore();
        }
        if (ch('rgp') && regionEdgeCanvas) {
            x.imageSmoothingEnabled = false;
            x.drawImage(regionEdgeCanvas, 0, 0, ed.width, ed.height);
            x.imageSmoothingEnabled = true;
        }
        if (ignoreAny && ignoreMask) {
            const c = document.createElement('canvas');
            c.width = W;
            c.height = H;
            const cx = c.getContext('2d'), im = cx.createImageData(W, H), d = im.data;
            for (let i = 0; i < W * H; i++)
                if (ignoreMask[i]) {
                    d[i * 4] = 255;
                    d[i * 4 + 1] = 40;
                    d[i * 4 + 2] = 40;
                    d[i * 4 + 3] = 130;
                }
            cx.putImageData(im, 0, 0);
            x.drawImage(c, 0, 0, ed.width, ed.height);
        }
        if (directEdit && (directEdit.mode === 'lasso' || directEdit.mode === 'lassoShrink') && lassoPoints.length > 1) {
            x.save();
            x.strokeStyle = '#fff';
            x.lineWidth = 2;
            x.setLineDash([5, 3]);
            x.shadowColor = '#111';
            x.shadowBlur = 3;
            x.beginPath();
            x.moveTo(lassoPoints[0][0] * es, lassoPoints[0][1] * es);
            for (let k = 1; k < lassoPoints.length; k++)
                x.lineTo(lassoPoints[k][0] * es, lassoPoints[k][1] * es);
            x.closePath();
            x.stroke();
            x.restore();
        }
        if (influenceHoverPoint && !directEdit) {
            x.save();
            x.strokeStyle = '#fff';
            x.lineWidth = 1.25;
            x.setLineDash([3, 2]);
            x.beginPath();
            x.arc(influenceHoverPoint[0] * es, influenceHoverPoint[1] * es, directBrushSize * es, 0, Math.PI * 2);
            x.stroke();
            x.restore();
        }
        bones.forEach((b, i) => {
            x.strokeStyle = col(i);
            x.lineWidth = i === sel ? 4 : 2;
            x.beginPath();
            x.moveTo(b.h[0] * es, b.h[1] * es);
            x.lineTo(b.t[0] * es, b.t[1] * es);
            x.stroke();
            x.fillStyle = i === sel ? '#fff' : col(i);
            x.strokeStyle = '#000';
            x.lineWidth = 1;
            x.beginPath();
            x.arc(b.h[0] * es, b.h[1] * es, hr, 0, 7);
            x.fill();
            x.stroke();
            x.fillRect(b.t[0] * es - hr * .6, b.t[1] * es - hr * .6, hr * 1.2, hr * 1.2);
            x.strokeRect(b.t[0] * es - hr * .6, b.t[1] * es - hr * .6, hr * 1.2, hr * 1.2);
        });
        // v5.2: facing arrow — shows the detected body orientation & facing direction.
        if (spr && orientation) {
            const b = rigAnalysis && rigAnalysis.bounds;
            if (b) {
                const ay = (b.minY + Math.max(0, b.minY + (b.maxY - b.minY) * .16)) / 2;
                const axL = b.minX + 2, axR = b.maxX - 2;
                x.save();
                x.strokeStyle = 'rgba(255,255,255,.95)';
                x.fillStyle = 'rgba(255,255,255,.95)';
                x.lineWidth = 2;
                x.shadowColor = 'rgba(0,0,0,.8)';
                x.shadowBlur = 3;
                const drawArrow = (x0, x1) => {
                    x.beginPath();
                    x.moveTo(x0 * es, ay * es);
                    x.lineTo(x1 * es, ay * es);
                    x.stroke();
                    const s = Math.sign(x1 - x0) || 1;
                    x.beginPath();
                    x.moveTo(x1 * es, ay * es);
                    x.lineTo((x1 - 6 * s) * es, (ay - 4) * es);
                    x.lineTo((x1 - 6 * s) * es, (ay + 4) * es);
                    x.closePath();
                    x.fill();
                };
                if (orientation.mode === 'side') {
                    orientation.facing >= 0 ? drawArrow(axL, axR) : drawArrow(axR, axL);
                }
                else if (orientation.mode === 'horizontal') {
                    (rigAnalysis && rigAnalysis.headIsLeft) ? drawArrow(axL, axR) : drawArrow(axR, axL);
                }
                else {
                    drawArrow(axL, (axL + axR) / 2);
                    drawArrow(axR, (axL + axR) / 2);
                } // front: double outward arrows
                x.restore();
            }
        }
    }
    const edp = e => { const r = ed.getBoundingClientRect(), sc = ed.width / r.width; return [(e.clientX - r.left) * sc, (e.clientY - r.top) * sc]; };
    function ensureManualInfluence() {
        const N = spr.width * spr.height;
        if (!manualInfluence || manualInfluence.length !== N) {
            manualInfluence = new Int16Array(N);
            manualInfluence.fill(-2);
            manualInfluenceOwner = new Int16Array(N);
            manualInfluenceOwner.fill(-2);
            influenceUndoStack = [];
        }
        if (!manualInfluenceOwner || manualInfluenceOwner.length !== N) {
            manualInfluenceOwner = new Int16Array(N);
            manualInfluenceOwner.fill(-2);
        }
    }
    function beginInfluenceUndo() { activeInfluenceUndo = new Map(); historyBegin('influence stroke'); }
    function setManualInfluencePixel(i, target, owner) {
        if (!manualInfluence || i < 0 || i >= manualInfluence.length)
            return;
        if (activeInfluenceUndo && !activeInfluenceUndo.has(i))
            activeInfluenceUndo.set(i, [manualInfluence[i], manualInfluenceOwner[i]]);
        manualInfluence[i] = target;
        manualInfluenceOwner[i] = owner;
    }
    function fallbackInfluenceBone(i, excluded) {
        const auto = baseInfluenceLabels && baseInfluenceLabels[i];
        if (auto !== undefined && auto >= 0 && auto !== excluded)
            return auto;
        const b = bones[excluded];
        if (b && b.p >= 0 && b.p < bones.length && b.p !== excluded)
            return b.p;
        const x = i % spr.width, y = (i / spr.width) | 0;
        let best = -1, score = Infinity;
        for (let bi = 0; bi < bones.length; bi++)
            if (bi !== excluded) {
                const q = bones[bi], sc = ds(x, y, q.h, q.t) / Math.max(.35, (q.rw || 1) * (q.autoRangeFactor || 1));
                if (sc < score) {
                    score = sc;
                    best = bi;
                }
            }
        return best;
    }
    function currentInfluenceOwner(i) {
        if (!lastLabels || i < 0 || i >= lastLabels.length)
            return -1;
        const m = manualInfluence && manualInfluence[i] !== -2 ? manualInfluence[i] : lastLabels[i];
        return m >= 0 && m < bones.length ? m : -1;
    }
    function boneAtPoint(p) {
        if (!lastLabels || !spr)
            return -1;
        const W = spr.width, H = spr.height, cx = Math.floor(p[0]), cy = Math.floor(p[1]);
        // The exact pixel under the pointer wins. Neighbour voting is only a fallback
        // for transparent antialiasing gaps, never a way for a large torso to steal a sleeve click.
        if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
            const i = cy * W + cx;
            if (A[i] > 10) {
                const exact = currentInfluenceOwner(i);
                if (exact >= 0)
                    return exact;
            }
        }
        const votes = new Map();
        for (let y = cy - 2; y <= cy + 2; y++)
            for (let x = cx - 2; x <= cx + 2; x++) {
                if (x < 0 || y < 0 || x >= W || y >= H)
                    continue;
                const i = y * W + x;
                if (A[i] <= 10)
                    continue;
                const b = currentInfluenceOwner(i);
                if (b < 0)
                    continue;
                const d = Math.hypot(x + .5 - p[0], y + .5 - p[1]), w = 1 / (1 + d * d);
                votes.set(b, (votes.get(b) || 0) + w);
            }
        let best = -1, bv = 0;
        for (const [b, v] of votes)
            if (v > bv) {
                best = b;
                bv = v;
            }
        return best;
    }
    function stampDirectDisk(p, mode, bone) {
        ensureManualInfluence();
        if (bone < 0 || bone >= bones.length)
            return;
        const W = spr.width, H = spr.height, r = directBrushSize, cx = p[0], cy = p[1], r2 = r * r;
        const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
                const dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy > r2)
                    continue;
                const i = y * W + x;
                if (A[i] <= 10)
                    continue;
                let target = bone;
                if (mode === 'shrink') {
                    // Shrink only the selected bone's own current pixels; never steal a neighbour's territory.
                    if (currentInfluenceOwner(i) !== bone)
                        continue;
                    target = fallbackInfluenceBone(i, bone);
                }
                if (target < 0)
                    continue;
                const before = manualInfluence[i];
                if (before === target)
                    continue;
                setManualInfluencePixel(i, target, bone);
                directEditChanged = true;
            }
    }
    function stampDirectSegment(a, b, mode, bone) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(len / Math.max(1, directBrushSize * .28)));
        for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            stampDirectDisk([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], mode, bone);
        }
    }
    function pointInPolygon(x, y, poly) { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        const hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi);
        if (hit)
            inside = !inside;
    } return inside; }
    function applyDirectLasso(poly, mode, bone) {
        if (poly.length < 3 || bone < 0)
            return;
        ensureManualInfluence();
        const W = spr.width, H = spr.height, x0 = Math.max(0, Math.floor(Math.min(...poly.map(p => p[0])))), x1 = Math.min(W - 1, Math.ceil(Math.max(...poly.map(p => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...poly.map(p => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...poly.map(p => p[1]))));
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++)
                if (pointInPolygon(x + .5, y + .5, poly)) {
                    const i = y * W + x;
                    if (A[i] <= 10)
                        continue;
                    let target = bone;
                    if (mode === 'lassoShrink') {
                        if (currentInfluenceOwner(i) !== bone)
                            continue;
                        target = fallbackInfluenceBone(i, bone);
                    }
                    if (target < 0)
                        continue;
                    if (manualInfluence[i] !== target) {
                        setManualInfluencePixel(i, target, bone);
                        directEditChanged = true;
                    }
                }
    }
    function finishDirectEdit(commit = true) {
        if (!directEdit)
            return;
        if (!commit && activeInfluenceUndo) {
            for (const [i, q] of activeInfluenceUndo) {
                manualInfluence[i] = q[0];
                manualInfluenceOwner[i] = q[1];
            }
        }
        else if (activeInfluenceUndo && activeInfluenceUndo.size)
            historyCommit();
        const changed = commit && directEditChanged;
        activeInfluenceUndo = null;
        influencePaintDown = false;
        influenceLastPoint = null;
        lassoPoints = [];
        directEdit = null;
        directEditChanged = false;
        if (changed) {
            dirtyRig = 1;
            dirty = 1;
            dirtyEd = 1;
            st('تم تعديل حدود المنطقة. Ctrl+Z للتراجع.');
        }
        if (!commit || !changed) history.cancel();
        updateInfluenceStatus();
    }
    function updateInfluenceStatus() {
        const el = $('infStatus');
        if (!el)
            return;
        const name = sel >= 0 && bones[sel] ? bones[sel].n : '—';
        const hover = influenceHoverPoint && lastLabels ? boneAtPoint(influenceHoverPoint) : -1;
        const hoverName = hover >= 0 && bones[hover] ? bones[hover].n : 'لا توجد منطقة تحت المؤشر';
        el.textContent = `العظمة المحددة: ${name} · تحت المؤشر: ${hoverName} · حجم الفرشاة: ${directBrushSize}px · زر أيسر: توسيع | زر أيمن: تقليص | Shift+سحب: تحديد حر | Ctrl+Z: تراجع`;
    }
    function cancelDirectEdit() { finishDirectEdit(false); dirtyEd = 1; }
    function bpaint(e) {
        const [px, py] = edp(e), es = ed._es, r = +v('brs') / es, W = spr.width, H = spr.height, val = e.shiftKey ? 0 : 1, cx = px / es, cy = py / es;
        for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++)
            for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++)
                if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r)
                    ignoreMask[y * W + x] = val;
        if (val)
            ignoreAny = true;
        dirtyEd = 1;
    }
    function nearbyJointHandle(px, py, es) {
        let best = 9, hit = null;
        bones.forEach((b, i) => ['h', 't'].forEach(k => { const d = Math.hypot(b[k][0] * es - px, b[k][1] * es - py); if (d <= best) {
            best = d;
            hit = [i, k];
        } }));
        return hit;
    }
    ed.onpointerdown = e => {
        if (!spr)
            return;
        const [px, py] = edp(e), es = ed._es, p = [px / es, py / es];
        if (add) {
            historyBegin('add bone');
            add = false;
            ed.style.cursor = 'crosshair';
            let par = -1, bd = 1e9;
            bones.forEach((b, i) => { const d = ds(p[0], p[1], b.h, b.t); if (d < bd) {
                bd = d;
                par = i;
            } });
            const h = p.slice();
            if (par >= 0 && Math.hypot(p[0] - bones[par].t[0], p[1] - bones[par].t[1]) < .04 * spr.height)
                h[0] = bones[par].t[0], h[1] = bones[par].t[1];
            bones.push(B('bone' + (bones.length + 1), par, h, h, 'none'));
            sel = bones.length - 1;
            drag = [sel, 't', 1];
            ed.setPointerCapture(e.pointerId);
            uiList();
            uiProps();
            return;
        }
        // Existing endpoint dragging stays unchanged: joint handles have priority over region sculpting.
        const handle = (e.button === 0 && !e.shiftKey && !e.altKey) ? nearbyJointHandle(px, py, es) : null;
        if (handle) {
            historyBegin('bone drag');
            sel = handle[0];
            drag = handle;
            ed.setPointerCapture(e.pointerId);
            uiList();
            uiProps();
            dirtyEd = 1;
            return;
        }
        if (partPick) {
            const cx = Math.floor(p[0]), cy = Math.floor(p[1]), W = spr.width, H = spr.height, cnt = new Map();
            for (let y = cy - 2; y <= cy + 2; y++)
                for (let x = cx - 2; x <= cx + 2; x++)
                    if (x >= 0 && y >= 0 && x < W && y < H && regionOf[y * W + x] >= 0)
                        cnt.set(regionOf[y * W + x], (cnt.get(regionOf[y * W + x]) || 0) + (x === cx && y === cy ? 5 : 1));
            let r = -1, bv = 0;
            for (const [k, c] of cnt)
                if (c > bv) {
                    bv = c;
                    r = k;
                }
            if (r >= 0) {
                historyBegin('region assignment');
                if (e.shiftKey)
                    regionOverride.delete(r);
                else if (sel >= 0)
                    regionOverride.set(r, sel);
                else {
                    st('اختار عظمة الأول');
                    return;
                }
                dirtyRig = 1; historyCommit();
            }
            return;
        }
        if (brush) {
            historyBegin('ignore brush stroke');
            brushDown = true;
            ed.setPointerCapture(e.pointerId);
            bpaint(e);
            return;
        }
        const owner = boneAtPoint(p);
        if (owner < 0) {
            if (e.button === 2)
                e.preventDefault();
            return;
        }
        // The region itself chooses its bone: no toolbar, mode selector, or prior bone selection required.
        sel = owner;
        uiList();
        uiProps();
        const mode = (e.shiftKey ? (e.button === 2 || e.altKey ? 'lassoShrink' : 'lasso') : (e.button === 2 || e.altKey ? 'shrink' : 'paint'));
        directEdit = { mode, bone: owner, start: p, last: p, moved: false, pointerId: e.pointerId };
        directEditChanged = false;
        influencePaintDown = true;
        influenceHoverPoint = p;
        beginInfluenceUndo();
        ed.setPointerCapture(e.pointerId);
        if (mode === 'lasso' || mode === 'lassoShrink')
            lassoPoints = [p];
        e.preventDefault();
        dirtyEd = 1;
        updateInfluenceStatus();
    };
    ed.onpointermove = e => {
        const [px, py] = edp(e), es = ed._es, p = [px / es, py / es];
        influenceHoverPoint = p;
        if (directEdit && influencePaintDown) {
            const d = Math.hypot(p[0] - directEdit.start[0], p[1] - directEdit.start[1]);
            if (d > 1.0)
                directEdit.moved = true;
            if (directEdit.moved) {
                if (directEdit.mode === 'lasso' || directEdit.mode === 'lassoShrink') {
                    const q = lassoPoints[lassoPoints.length - 1];
                    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.75)
                        lassoPoints.push(p);
                }
                else {
                    stampDirectSegment(directEdit.last, p, directEdit.mode, directEdit.bone);
                }
                directEdit.last = p;
            }
            dirtyEd = 1;
            return;
        }
        if (brushDown) {
            bpaint(e);
            return;
        }
        if (!drag) {
            dirtyEd = 1;
            updateInfluenceStatus();
            return;
        }
        bones[drag[0]][drag[1]] = [Math.max(0, Math.min(spr.width, px / es)), Math.max(0, Math.min(spr.height, py / es))];
        if (ch('pairMode'))
            mirrorBoneGeometry(drag[0]);
        dirtyEd = 1;
        dirty = 1;
    };
    ed.onpointerup = e => {
        if (directEdit && influencePaintDown) {
            if (directEdit.mode === 'lasso' || directEdit.mode === 'lassoShrink') {
                if (directEdit.moved)
                    applyDirectLasso(lassoPoints, directEdit.mode === 'lassoShrink' ? 'lassoShrink' : 'paint', directEdit.bone);
            }
            else if (directEdit.moved) {
                stampDirectDisk(directEdit.last, directEdit.mode, directEdit.bone);
            }
            finishDirectEdit(true);
            return;
        }
        if (brushDown) {
            brushDown = false;
            dirtyRig = 1;
            historyCommit();
            return;
        }
        if (!drag)
            return;
        const b = bones[drag[0]];
        if (drag[2] && Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]) < 6)
            b.t = [b.h[0], Math.min(spr.height, b.h[1] + .15 * spr.height)];
        captureBoneRestPose(b);
        refreshBonePoseMetadata(b);
        if (b.contactLock)
            b.contactPoint = b.t.slice();
        drag = null;
        dirtyRig = 1;
        historyCommit();
    };
    ed.onpointercancel = () => { if (directEdit) {
        cancelDirectEdit();
        return;
    } if (brushDown) {
        brushDown = false;
        historyRollback();
        dirtyRig = 1;
        return;
    } if (drag) {
        drag = null;
        historyRollback();
        return;
    } history.cancel(); };
    ed.onpointerleave = () => { if (!directEdit) {
        influenceHoverPoint = null;
        dirtyEd = 1;
        updateInfluenceStatus();
    } };
    ed.addEventListener('contextmenu', e => e.preventDefault());
    ed.addEventListener('wheel', e => {
        if (!spr)
            return;
        e.preventDefault();
        directBrushSize = Math.max(1, Math.min(36, directBrushSize + (e.deltaY < 0 ? 1 : -1)));
        dirtyEd = 1;
        updateInfluenceStatus();
    }, { passive: false });
    document.addEventListener('keydown', e => {
        const editingText = /^(input|textarea|select)$/.test(e.target?.tagName?.toLowerCase()) && e.target.type !== 'range';
        if (!editingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            e.shiftKey ? historyRedo() : historyUndo();
        }
        if (!editingText && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault(); historyRedo();
        }
        if (e.key === 'Escape' && directEdit) {
            e.preventDefault();
            cancelDirectEdit();
            st('تم إلغاء الرسمة الحالية');
        }
    });
    const desc = (index, ancestor) => {
        for (let current = index; current >= 0; current = bones[current].p) {
            if (current === ancestor)
                return true;
        }
        return false;
    };
    function selectBone(index) {
        if (!Number.isInteger(index) || index < 0 || index >= bones.length)
            return;
        sel = index;
        uiList();
        uiProps();
        dirtyEd = 1;
        updateInfluenceStatus();
    }
    function uiList() {
        const list = $('bl');
        const fragment = document.createDocumentFragment();
        bones.forEach((bone, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = index === sel ? '' : 's';
            button.style.borderInlineStart = `6px solid ${col(index)}`;
            button.setAttribute('aria-pressed', String(index === sel));
            button.title = bone.n;
            const name = document.createTextNode(bone.n);
            const role = document.createElement('small');
            role.textContent = bone.r;
            button.append(name, document.createTextNode(' '), role);
            button.addEventListener('click', () => selectBone(index));
            fragment.append(button);
        });
        list.replaceChildren(fragment);
    }
    function updateBoneInfluenceInfo() {
        const el = $('bInfluenceInfo'), b = bones[sel];
        if (!el)
            return;
        if (!b) {
            el.textContent = 'حدود التأثير المحسوبة ستظهر هنا.';
            return;
        }
        const width = b.autoHalfWidth ? Math.round(b.autoHalfWidth * 2) : '—', confidence = Math.round((b.influenceConfidence || 0) * 100), coverage = (b.influencePercent || 0).toFixed(1), box = b.influenceBounds, span = b.influenceSpan, factor = (b.autoRangeFactor || 1).toFixed(2);
        const inside = b.insideSilhouette === false ? '⚠ خط العظمة بره حدود الجسم — صحّح موضعه' : '✓ خط العظمة جوه الجسم';
        const boundsText = box ? `صندوق المنطقة: ${box.width}×${box.height}px` : 'المنطقة لم تُحسب بعد';
        const spanText = span ? ` · امتداد العظمة: ${span.start}%→${span.end}%` : '';
        let jz = '';
        if (b.p >= 0 && bones[b.p]) {
            const pw = bones[b.p].autoHalfWidth || 2, cw = b.autoHalfWidth || 2;
            const major = Math.round(Math.max(pw, cw) * 1.55 + Math.min(pw, cw) * 0.5);
            jz = ` · مفصل مع ${bones[b.p].n}: رقعة بيضوية ~${major}px`;
        }
        el.textContent = `العرض المستنتج: ${width}px · معامل تلقائي: ${factor}× · ${boundsText}${spanText} · المساحة: ${coverage}% · ثقة: ${confidence}%${jz}. ${inside}. 100%=الأساس.`;
    }
    function uiProps() {
        const b = bones[sel], p = $('pp');
        p.style.display = b ? 'block' : 'none';
        if (!b) {
            updateBoneInfluenceInfo();
            return;
        }
        $('bn').value = b.n;
        $('brole').value = b.r;
        $('bamp').value = b.a * 100;
        $('bph').value = b.ph * 100;
        $('brw').value = b.rw * 100;
        $('bz').value = b.z;
        $('bfree').checked = !!b.free;
        $('bMobility').value = Math.round((b.mobility ?? 1) * 100);
        $('bContact').checked = !!b.contactLock;
        const poseInfo = $('bPoseInfo');
        if (poseInfo)
            poseInfo.textContent = `Rest angle: ${Math.round((b.restAngle || 0) * 180 / Math.PI)}° · Rest length: ${Math.round(b.restLength || 0)}px · Pose: ${b.poseClass || '—'} · ثقة الوضعية: ${Math.round((b.poseConfidence || 0) * 100)}%${b.contactAuto ? ' · تثبيت تلقائي لنقطة التلامس' : ''}`;
        const parentOptions = [{ value: -1, label: '— root —' }];
        bones.forEach((candidate, index) => {
            if (index !== sel && !desc(index, sel))
                parentOptions.push({ value: index, label: candidate.n });
        });
        replaceSelectOptions($('bpar'), parentOptions, b.p);
        updatePairSelector();
        updateBoneInfluenceInfo();
        document.querySelectorAll('#pp input[type=range]').forEach(r => r.nextElementSibling.textContent = r.value);
        updateInfluenceStatus();
    }
    const bind = (id, fn, rig) => { const begin = () => { if (!history.transaction) historyBegin('bone property: ' + id); }; $(id).addEventListener('pointerdown', begin); $(id).addEventListener('focus', begin); $(id).addEventListener('input', () => { begin(); const b = bones[sel]; if (!b)
        return; fn(b, $(id).value); if (ch('pairMode') && pairMap.has(sel)) {
        const mate = bones[pairMap.get(sel)];
        if (id === 'bamp')
            mate.a = b.a;
        if (id === 'brw')
            mate.rw = b.rw;
    } if (rig)
        dirtyRig = 1; dirty = 1; dirtyEd = 1; uiList(); updateBoneInfluenceInfo(); document.querySelectorAll('#pp input[type=range]').forEach(r => r.nextElementSibling.textContent = r.value); }); $(id).addEventListener('change', () => historyCommit()); };
    bind('bn', (b, x) => b.n = x);
    bind('bpar', (b, x) => b.p = +x, 1);
    bind('brole', (b, x) => { b.r = x; refreshBonePoseMetadata(b); }, 1);
    bind('bamp', (b, x) => b.a = x / 100);
    bind('bph', (b, x) => b.ph = x / 100);
    bind('brw', (b, x) => { b.rw = x / 100; b.userInfluenceOverride = true; }, 1);
    bind('bMobility', (b, x) => b.mobility = x / 100);
    bind('bz', (b, x) => b.z = +x || 0);
    $('bContact').addEventListener('change', () => { const b = bones[sel]; if (!b)
        return; if (!history.transaction) historyBegin('contact lock'); b.contactLock = $('bContact').checked; b.contactManual = true; b.contactAuto = false; b.contactPoint = b.t.slice(); dirty = 1; dirtyEd = 1; uiProps(); historyCommit(); st(b.contactLock ? 'تم تثبيت نقطة نهاية العظمة الحالية' : 'تم إلغاء تثبيت نقطة النهاية'); });
    $('captureRestPose').onclick = e => { if (e.shiftKey) {
        historyBegin('capture all rest poses');
        captureAllRestPoses();
        historyCommit();
        return;
    } if (sel < 0 || !bones[sel])
        return; historyBegin('capture rest pose'); captureBoneRestPose(bones[sel]); refreshBonePoseMetadata(bones[sel]); uiProps(); dirtyRig = 1; dirty = 1; dirtyEd = 1; historyCommit(); st('تم حفظ Rest Pose للعظمة المحددة. Shift+Click لحفظ كل العظام.'); };
    $('badd').onclick = () => { add = true; ed.style.cursor = 'copy'; st('اضغط على مكان المفصل واسحب لاتجاه العظمة'); };
    $('bdel').onclick = () => { if (sel < 0)
        return; historyBegin('delete bone'); const d = sel; bones.forEach(b => { if (b.p === d)
        b.p = bones[d].p; }); bones.splice(d, 1); bones.forEach(b => { if (b.p > d)
        b.p--; }); pairMap.clear(); regionOverride.forEach((b, r) => { if (b === d)
        regionOverride.delete(r);
    else if (b > d)
        regionOverride.set(r, b - 1); }); if (manualInfluence)
        for (let i = 0; i < manualInfluence.length; i++) {
            if (manualInfluence[i] === d)
                manualInfluence[i] = -2;
            else if (manualInfluence[i] > d)
                manualInfluence[i]--;
            if (manualInfluenceOwner[i] === d) {
                manualInfluence[i] = -2;
                manualInfluenceOwner[i] = -2;
            }
        else if (manualInfluenceOwner[i] > d)
                manualInfluenceOwner[i]--;
        } influenceUndoStack = []; sel = -1; uiList(); uiProps(); dirtyRig = 1; historyCommit(); };
    $('pa').onclick = () => { if (spr) { historyBegin('rig preset');
        preset(v('ps'));
        rigAnalysis = analyzeSilhouette();
        rigCenterX = rigAnalysis.centerX;
        dirty = 1; historyCommit();
    } };
    $('autoRig').onclick = runSmartAutoRig;
    $('snapTips').onclick = () => { if (!spr)
        return; historyBegin('tip snap'); const n = snapTips(); dirtyRig = 1; dirty = 1; dirtyEd = 1; historyCommit(); st('اتمدّت ' + n + ' عظمة لآخر الطرف'); };
    $('partBtn').onclick = () => { partPick = !partPick; if (partPick) {
        brush = false;
        $('brushBtn').classList.add('s');
    } $('partBtn').classList.toggle('s', !partPick); ed.style.cursor = partPick ? 'pointer' : 'crosshair'; st(partPick ? 'اختار عظمة من القايمة، بعدين اضغط على جزء من الصورة (Shift = إلغاء)' : 'اتقفل ربط الأجزاء'); };
    $('bfree').addEventListener('change', () => { const b = bones[sel]; if (!b)
        return; if (!history.transaction) historyBegin('free bone'); b.free = $('bfree').checked; dirtyRig = 1; dirty = 1; historyCommit(); });
    $('brushBtn').onclick = () => { brush = !brush; if (brush) {
        partPick = false;
        $('partBtn').classList.add('s');
    } $('brushBtn').classList.toggle('s', !brush); ed.style.cursor = brush ? 'cell' : 'crosshair'; st(brush ? 'فرشاة التجاهل شغالة — ارسم على المناطق (Shift = مسح)' : 'فرشاة التجاهل اتقفلت'); };
    $('brushClr').onclick = () => { historyBegin('clear ignore brush'); if (ignoreMask)
        ignoreMask.fill(0); ignoreAny = false; dirtyRig = 1; dirtyEd = 1; historyCommit(); };
    $('rebuildInfluence').onclick = () => { if (!spr)
        return; historyBegin('rebuild influence'); calibrateRigInfluence(); dirtyRig = 1; dirty = 1; dirtyEd = 1; historyCommit(); st('أعيد تحليل حدود ومدى تأثير العظام (جيوديسي متباين الخواص + حاجز مفصلي)...'); };
    $('autoPair').onclick = () => { if (!spr)
        return; historyBegin('auto pair bones'); autoPairBones(); uiProps(); dirtyEd = 1; historyCommit(); st('تم اقتراح الأزواج. راجع كل زوج قبل تفعيل Pair Mode.'); };
    $('bpair').addEventListener('change', () => { if (sel < 0)
        return; const mate = +$('bpair').value; if ($('bpair').value === '') {
        if (!history.transaction) historyBegin('bone pair');
        const old = pairMap.get(sel);
        pairMap.delete(sel);
        if (old !== undefined)
            pairMap.delete(old);
    }
    else
        if (!history.transaction) historyBegin('bone pair'), setPair(sel, mate); uiProps(); dirtyEd = 1; historyCommit(); });
