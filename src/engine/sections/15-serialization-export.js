/* ============================================================================
     * 15 · SERIALIZATION AND EXPORT
     *    PNG, JSON metadata, and multi-animation atlas.
     * ============================================================================ */
    function serializeManualInfluence() {
        if (!manualInfluence || !manualInfluenceOwner)
            return { width: spr?.width || 0, height: spr?.height || 0, runs: [] };
        const runs = [];
        let i = 0;
        while (i < manualInfluence.length) {
            if (manualInfluence[i] === -2) {
                i++;
                continue;
            }
            const start = i, target = manualInfluence[i], owner = manualInfluenceOwner[i];
            i++;
            while (i < manualInfluence.length && manualInfluence[i] === target && manualInfluenceOwner[i] === owner)
                i++;
            runs.push([start, i - start, target, owner]);
        }
        return { width: spr.width, height: spr.height, runs };
    }
    function dl(b, n) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; a.click(); }
    $('dp').onclick = () => $('sh').toBlob(b => dl(b, `sheet_${O.anim}.png`));
    $('dj').onclick = () => dl(new Blob([JSON.stringify({ tool: 'Spritesheet Studio v5.9.1', influenceModel: 'pose-aware-anatomical-corridor-v5.9.1', motionModel: 'rest-pose-mobility-contact-ik-v1', animation: O.anim, frameWidth: O.S, frameHeight: O.S, frames: O.n, columns: O.cols, fps: O.fps, renderMode: O.mode, mesh: { cellSize: O.meshCell, jointSoftness: O.soft, edgePadding: O.pad }, jointRadius: O.jointRadius, influence: { anisotropy: 1.6, jointBarrier: 4.5, tipPenalty: 2.2, jointAllowance: 0.4, jointPatch: 'oriented-ellipse', colorGuard: ch('colGuard'), overlapResolve: ch('ovlFix'), thinPartCompletion: ch('thinFix') }, pairMode: ch('pairMode'), pairs: [...pairMap.entries()].filter(([a, b]) => a < b), orientation, swingClamp: ch('clSwing'), strictRig: ch('strictRig'), occlusionReconstruction: ch('ui'), occlusionRange: +v('uiRange'), occlusionFill: underStats, manualInfluenceEdits: serializeManualInfluence(), rigAnalysis, mirrorAxis: rigCenterX, bones }, null, 2)], { type: 'application/json' }), `sheet_${O.anim}.json`);
    $('da').onclick = () => {
        const o = opts(), c = document.createElement('canvas');
        c.width = o.S * o.n;
        c.height = o.S * ANIMS.length;
        const x = c.getContext('2d'), meta = { tool: 'Spritesheet Studio v5.9.1', influenceModel: 'pose-aware-anatomical-corridor-v5.9.1', motionModel: 'rest-pose-mobility-contact-ik-v1', frameWidth: o.S, frameHeight: o.S, fps: o.fps, renderMode: o.mode, mesh: { cellSize: o.meshCell, jointSoftness: o.soft, edgePadding: o.pad }, jointRadius: o.jointRadius, influence: { anisotropy: 1.6, jointBarrier: 4.5, tipPenalty: 2.2, jointAllowance: 0.4, jointPatch: 'oriented-ellipse', colorGuard: ch('colGuard'), overlapResolve: ch('ovlFix'), thinPartCompletion: ch('thinFix') }, pairMode: ch('pairMode'), pairs: [...pairMap.entries()].filter(([a, b]) => a < b), orientation, swingClamp: ch('clSwing'), strictRig: ch('strictRig'), occlusionReconstruction: ch('ui'), occlusionRange: +v('uiRange'), occlusionFill: underStats, manualInfluenceEdits: serializeManualInfluence(), mirrorAxis: rigCenterX, bones: bones.map(b => ({ name: b.n, parent: b.p, role: b.r, head: b.h, tail: b.t, restAngle: b.restAngle, restLength: b.restLength, mobility: b.mobility, poseClass: b.poseClass, poseMobility: b.poseMobility, contactLock: b.contactLock, contactPoint: b.contactPoint, z: b.z })), animations: {} };
        ANIMS.forEach((a, r) => { gen(a, o.n, o.S, o).forEach((f, i) => x.drawImage(f, i * o.S, r * o.S)); meta.animations[a] = { row: r, frames: o.n }; });
        c.toBlob(b => { dl(b, 'atlas.png'); dl(new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' }), 'atlas.json'); });
    };
