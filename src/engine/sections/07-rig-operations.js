/* ============================================================================
     * 07 · RIG PRESETS AND USER RIG OPERATIONS
     *    Preset construction, pairing, mirroring, and Smart Auto-Rig orchestration.
     * ============================================================================ */
    function preset(k) {
        resetManualInfluenceState();
        const W = spr.width, H = spr.height, f = (x, y) => [x * W, y * H];
        let L = [];
        if (k === 'human') {
            const j = humJ();
            if (j.horizontal) {
                /* v5.2 horizontal body (fish / flying bird / crawler): the rig runs
                   head->spine->tail along the actual body axis, fins flap vertically. */
                const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                const mid1 = lerp(j.neck, j.hipC, .5);
                L = [
                    B('spine1', -1, j.neck, mid1, 'body', .4, 0, 2),
                    B('spine2', 0, mid1, j.hipC, 'body', .4, .5, 2),
                    B('head', 1, j.neck, j.head, 'head', 1, 0, 3),
                    B('tail1', 0, j.hipC, lerp(j.hipC, j.ftL, .5), 'wave', 1, 0, 1),
                    B('tail2', 3, lerp(j.hipC, j.ftL, .5), j.ftL, 'wave', 1, .12, 1),
                    B('finTop', 1, mid1, j.finTop, 'flap', 1, 0, 0),
                    B('finBot', 1, mid1, j.finBot, 'flap', -1, .5, 0)
                ];
                bones = L;
                initializeAdaptivePoseRig();
                sel = -1;
                pairMap.clear();
                regionOverride.clear();
                uiList();
                uiProps();
                dirtyRig = 1;
                return;
            }
            const pt = [j.hipC[0], j.hipC[1] - .07 * H];
            L = [
                B('pelvis', -1, j.hipC, pt, 'none'), B('torso', 0, pt, j.neck, 'body', 1, 0, 2), B('head', 1, j.neck, j.head, 'head', 1, 0, 3),
                B('upperArmL', 1, j.shL, j.elL, 'arm2', 1, 0, 0),
                B('forearmL', 3, j.elL, j.hdL, 'elbow', 1, 0, 0),
                B('upperArmR', 1, j.shR, j.elR, 'arm', 1, .5, 4),
                B('forearmR', 5, j.elR, j.hdR, 'elbow', 1, .5, 4),
                B('thighL', 0, j.hpL, j.knL, 'leg', 1, 0, 0), B('shinL', 7, j.knL, j.ftL, 'knee', 1, 0, 0),
                B('thighR', 0, j.hpR, j.knR, 'leg', 1, .5, 1), B('shinR', 9, j.knR, j.ftR, 'knee', 1, .5, 1)
            ];
        }
        else if (k === 'quad')
            L = [
                B('body', -1, f(.2, .45), f(.75, .45), 'body', .3, 0, 2), B('head', 0, f(.75, .42), f(.97, .3), 'head', 1, 0, 3),
                B('tail1', 0, f(.2, .45), f(.07, .38), 'wave', 1, 0, 1), B('tail2', 2, f(.07, .38), f(0, .3), 'wave', 1, .12, 1),
                B('legBL', 0, f(.28, .52), f(.28, .76), 'leg', 1, 0, 0), B('shinBL', 4, f(.28, .76), f(.28, 1), 'knee', 1, 0, 0),
                B('legBR', 0, f(.38, .52), f(.38, .76), 'leg', 1, .5, 5), B('shinBR', 6, f(.38, .76), f(.38, 1), 'knee', 1, .5, 5),
                B('legFL', 0, f(.62, .52), f(.62, .76), 'leg', 1, .5, 0), B('shinFL', 8, f(.62, .76), f(.62, 1), 'knee', 1, .5, 0),
                B('legFR', 0, f(.72, .52), f(.72, .76), 'leg', 1, 0, 5), B('shinFR', 10, f(.72, .76), f(.72, 1), 'knee', 1, 0, 5)
            ];
        else if (k === 'bird')
            L = [
                B('body', -1, f(.5, .7), f(.5, .35), 'body', .5, 0, 2), B('head', 0, f(.5, .35), f(.5, .08), 'head', 1, 0, 3),
                B('wingL', 0, f(.42, .45), f(.05, .3), 'flap', -1, 0, 0), B('wingR', 0, f(.58, .45), f(.95, .3), 'flap', 1, 0, 4),
                B('legL', 0, f(.45, .72), f(.45, 1), 'leg', 1, 0, 0), B('legR', 0, f(.55, .72), f(.55, 1), 'leg', 1, .5, 1)
            ];
        else if (k === 'chain')
            for (let i = 0; i < 7; i++)
                L.push(B('seg' + i, i ? i - 1 : -1, f(.04 + i * .13, .5), f(.04 + (i + 1) * .13, .5), 'wave', 1, i * .09, i));
        else if (k === 'blob')
            L = [B('body', -1, f(.5, .9), f(.5, .3), 'body', 1, 0, 1)];
        bones = L;
        initializeAdaptivePoseRig();
        sel = -1;
        pairMap.clear();
        regionOverride.clear();
        uiList();
        uiProps();
        dirtyRig = 1;
    }
    function setPair(a, b) {
        if (a === b || a < 0 || b < 0 || a >= bones.length || b >= bones.length)
            return;
        for (const [k, val] of [...pairMap])
            if (k === a || val === a || k === b || val === b)
                pairMap.delete(k);
        pairMap.set(a, b);
        pairMap.set(b, a);
    }
    function replaceSelectOptions(select, options, selectedValue = '') {
        const fragment = document.createDocumentFragment();
        for (const optionData of options) {
            const option = document.createElement('option');
            option.value = String(optionData.value);
            option.textContent = optionData.label;
            fragment.append(option);
        }
        select.replaceChildren(fragment);
        select.value = String(selectedValue);
    }
    function updatePairSelector() {
        const select = $('bpair');
        if (!select)
            return;
        const selected = pairMap.has(sel) ? String(pairMap.get(sel)) : '';
        const options = [{ value: '', label: 'بدون زوج' }];
        bones.forEach((bone, index) => {
            if (index !== sel)
                options.push({ value: index, label: bone.n });
        });
        replaceSelectOptions(select, options, selected);
    }
    function autoPairBones() {
        pairMap.clear();
        const used = new Set();
        const clean = n => n.replace(/(?:left|right|_?l|_?r)$/i, '').replace(/[_\-\s]+$/, '').toLowerCase();
        const side = n => { if (/left$/i.test(n) || /[_\-]l$/i.test(n) || /l$/i.test(n))
            return 'L'; if (/right$/i.test(n) || /[_\-]r$/i.test(n) || /r$/i.test(n))
            return 'R'; return ''; };
        const byName = new Map();
        bones.forEach((b, i) => { const sd = side(b.n); if (!sd)
            return; const key = clean(b.n); if (!byName.has(key))
            byName.set(key, {}); byName.get(key)[sd] = i; });
        for (const q of byName.values())
            if (q.L !== undefined && q.R !== undefined) {
                setPair(q.L, q.R);
                used.add(q.L);
                used.add(q.R);
            }
        // Fallback: pair same-role bones on opposite sides with similar height/length.
        const eligible = bones.map((b, i) => ({ b, i })).filter(o => !used.has(o.i) && ['arm', 'arm2', 'elbow', 'leg', 'knee', 'flap'].includes(o.b.r));
        for (const a of eligible) {
            if (used.has(a.i))
                continue;
            const ax = (a.b.h[0] + a.b.t[0]) / 2, aside = ax < rigCenterX ? 'L' : ax > rigCenterX ? 'R' : '';
            if (!aside)
                continue;
            let best = -1, score = 1e9;
            for (const z of eligible) {
                if (z.i === a.i || used.has(z.i))
                    continue;
                const zx = (z.b.h[0] + z.b.t[0]) / 2, zside = zx < rigCenterX ? 'L' : zx > rigCenterX ? 'R' : '';
                if (zside === aside || !zside)
                    continue;
                const ay = (a.b.h[1] + a.b.t[1]) / 2, zy = (z.b.h[1] + z.b.t[1]) / 2, al = Math.hypot(a.b.t[0] - a.b.h[0], a.b.t[1] - a.b.h[1]), zl = Math.hypot(z.b.t[0] - z.b.h[0], z.b.t[1] - z.b.h[1]);
                const sc = Math.abs(ay - zy) / Math.max(1, spr.height) + Math.abs(al - zl) / Math.max(1, spr.height) + (a.b.r === z.b.r ? 0 : .35);
                if (sc < score) {
                    score = sc;
                    best = z.i;
                }
            }
            if (best >= 0 && score < .8) {
                setPair(a.i, best);
                used.add(a.i);
                used.add(best);
            }
        }
        updatePairSelector();
        const count = [...pairMap.keys()].filter(i => i < pairMap.get(i)).length;
        $('rigReport').textContent = `تم اكتشاف ${count} زوج/أزواج محتملة. راجع الربط من قائمة «الزوج المقابل» قبل تفعيل المزامنة.`;
    }
    function mirrorBoneGeometry(sourceIndex) {
        if (!pairMap.has(sourceIndex) || !spr)
            return;
        const mate = bones[pairMap.get(sourceIndex)];
        if (!mate)
            return;
        const b = bones[sourceIndex], mx = 2 * rigCenterX;
        mate.h = [mx - b.h[0], b.h[1]];
        mate.t = [mx - b.t[0], b.t[1]];
        mate.a = b.a;
        mate.rw = b.rw;
    }
    function runSmartAutoRig() {
        if (!spr) {
            st('حمّل صورة الأول');
            return;
        }
        historyBegin('Smart Auto-Rig');
        const k = v('ps');
        preset(k);
        const snapped = snapTips();
        if (k === 'human') {
            // preset uses analyzed landmarks; calibrate each segment's coverage from nearby silhouette pixels.
            calibrateRigInfluence();
            autoPairBones();
        }
        else {
            rigAnalysis = analyzeSilhouette();
            rigCenterX = rigAnalysis.centerX;
            calibrateRigInfluence();
            autoPairBones();
        }
        dirtyRig = 1;
        dirty = 1;
        dirtyEd = 1;
        uiList();
        uiProps();
        updateOrientBox();
        const pct = Math.round((rigAnalysis?.confidence || 0) * 100);
        const orientTxt = orientationLine();
        const poseTxt = sourcePoseLine();
        const poseArms = rigAnalysis?.armPoseL || rigAnalysis?.armPoseR ? ` تتبّع الذراعين من وضعية السيلويت: يسار ${rigAnalysis?.armPoseL ? Math.round(rigAnalysis.armPoseL.confidence * 100) + '%' : 'fallback'}، يمين ${rigAnalysis?.armPoseR ? Math.round(rigAnalysis.armPoseR.confidence * 100) + '%' : 'fallback'}.` : '';
        const poseContacts = bones.filter(b => b.contactLock && b.contactAuto).length;
        $('rigReport').textContent = (k === 'human' ? `اكتمل Pose-Aware Auto-Rig — وضوح هندسي عام ${pct}%. تم حفظ Rest Pose وطول وزاوية كل عظمة، وتكييف حرية الحركة حسب الوضعية.${poseArms}${poseContacts ? ` تم اقتراح ${poseContacts} نقطة تلامس تلقائيًا (يد داخل الجذع/وضعية مطوية).` : ''} راجع نقاط الكوع والرسغ قبل اعتماد الحركة؛ التحليل هندسي وليس نموذج رؤية تشريحيًا مدرّبًا.` : `تم تطبيق ${k} preset مع حفظ Rest Pose وتكييف الحركة حسب نوع العظمة.`) + ` ${orientTxt} ${poseTxt}`;
        st('Smart Auto-Rig اكتمل — اتمدّت ' + snapped + ' عظمة لآخر الطرف. راجع المفاصل والأزواج.');
        historyCommit();
    }
