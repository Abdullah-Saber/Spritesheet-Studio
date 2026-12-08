/* ============================================================================
     * 01 · CORE STATE AND CONFIGURATION
     *    The engine intentionally shares one runtime state to preserve the proven
     *    single-file build. State is private to this IIFE; only diagnostics escape.
     * ============================================================================ */
    let src, spr, A, SD, textureSpr, bones = [], layers = [], legacyLayers = [], rigidLayers = [], jointZones = [], mesh = null, sel = -1, add = false, drag = null, frames = [], cur = 0, last = 0, O = {}, dirty = 0, dirtyRig = 0, dirtyEd = 0;
    let rigCenterX = 0, rigAnalysis = null, pairMap = new Map(), lastLabels = null, baseInfluenceLabels = null, manualInfluence = null, manualInfluenceOwner = null, edgeCanvas = null, capLayers = [], underLayers = [], underStats = [], ignoreMask = null, ignoreAny = false, brush = false, brushDown = false, DT = null, regionOf = null, regionCount = 0, regionOverride = new Map(), partPick = false, regionEdgeCanvas = null;
    let influencePaintDown = false, influenceLastPoint = null, influenceHoverPoint = null, lassoPoints = [], activeInfluenceUndo = null, influenceUndoStack = [];
    let directEdit = null, directBrushSize = 6, directEditChanged = false;
    let orientation = { mode: 'front', facing: 1, symmetry: 1, confidence: 0, reasons: [] }, sourcePose = { type: 'custom', confidence: 0, metrics: {} }, partStats = null, swingLimits = null, orientLock = 0;
    const opts = () => ({ anim: v('anim'), n: +v('n'), S: +v('S'), fps: +v('fps'), amp: v('amp') / 100, pixel: ch('px'), flip: ch('fl'), mode: v('mode'), meshCell: +v('mc'), soft: +v('soft') / 100, jointRadius: +v('jr') / 100, pad: ch('pad'), gl: ch('gl'), sw: ch('sw'), ui: ch('ui'), cl: ch('cl'), clr: +v('clr'), sd: ch('sd'), sec: +v('sec') / 100, cols: Math.min(Math.max(1, +v('cols') || 8), +v('n')), colGuard: ch('colGuard'), ovlFix: ch('ovlFix'), thinFix: ch('thinFix'), clSwing: ch('clSwing'), strictRig: ch('strictRig'), uiRange: +v('uiRange') / 100, orient: v('orient') });

    const history = new HistoryManager({ limit: 100, clone: cloneHistoryValue });
    let historyUi = null;
    const historyInputIds = ['anim', 'n', 'fps', 'amp', 'sec', 'gl', 'sd', 'S', 'px', 'fl', 'rm', 'bgTol', 'bgFringe', 'bgFeather', 'orient', 'facing', 'pose', 'colGuard', 'ovlFix', 'thinFix', 'strictRig', 'clSwing', 'pad', 'ct', 'mode', 'jr', 'mc', 'soft', 'ui', 'uiRange', 'cl', 'clr', 'ov', 'brs'];
    function historySnapshot() {
        const sprite = spr ? { width: spr.width, height: spr.height, pixels: new Uint8ClampedArray(spr.getContext('2d').getImageData(0, 0, spr.width, spr.height).data) } : null;
        return { sprite, bones, pairMap: [...pairMap.entries()], regionOverride: [...regionOverride.entries()], manualInfluence, manualInfluenceOwner, ignoreMask, ignoreAny, orientation, sourcePose, rigCenterX, sel, controls: Object.fromEntries(historyInputIds.map(id => [id, $(id)?.type === 'checkbox' ? $(id).checked : $(id)?.value])) };
    }
    function restoreHistorySnapshot(snapshot) {
        if (!snapshot) return;
        for (const [id, value] of Object.entries(snapshot.controls || {})) {
            const el = $(id); if (!el) continue;
            if (el.type === 'checkbox') el.checked = !!value; else el.value = value;
        }
        if (snapshot.sprite) {
            spr = document.createElement('canvas'); spr.width = snapshot.sprite.width; spr.height = snapshot.sprite.height;
            spr.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(snapshot.sprite.pixels), spr.width, spr.height), 0, 0);
            SD = new Uint8ClampedArray(snapshot.sprite.pixels); A = new Uint8Array(spr.width * spr.height);
            for (let i = 0; i < A.length; i++) A[i] = SD[i * 4 + 3];
        }
        bones = cloneHistoryValue(snapshot.bones || []);
        pairMap = new Map(snapshot.pairMap || []); regionOverride = new Map(snapshot.regionOverride || []);
        manualInfluence = snapshot.manualInfluence ? new Int16Array(snapshot.manualInfluence) : null;
        manualInfluenceOwner = snapshot.manualInfluenceOwner ? new Int16Array(snapshot.manualInfluenceOwner) : null;
        ignoreMask = snapshot.ignoreMask ? new Uint8Array(snapshot.ignoreMask) : null; ignoreAny = !!snapshot.ignoreAny;
        orientation = cloneHistoryValue(snapshot.orientation || orientation); sourcePose = cloneHistoryValue(snapshot.sourcePose || sourcePose); rigCenterX = snapshot.rigCenterX || 0; sel = snapshot.sel ?? -1;
        if (spr) { computeDT(); segmentRegions(); buildTextureSource(); }
        uiList(); uiProps(); dirtyRig = 1; dirty = 1; dirtyEd = 1; updateHistoryUi();
    }
    function historyBegin(label) { return history.begin(label, historySnapshot()); }
    function historyCommit() { const changed = history.commit(historySnapshot()); updateHistoryUi(); return changed; }
    function historyRollback() { const snapshot = history.rollback(); if (snapshot) restoreHistorySnapshot(snapshot); updateHistoryUi(); return !!snapshot; }
    function historyUndo() { const snapshot = history.undo(); if (snapshot) restoreHistorySnapshot(snapshot); updateHistoryUi(); return !!snapshot; }
    function historyRedo() { const snapshot = history.redo(); if (snapshot) restoreHistorySnapshot(snapshot); updateHistoryUi(); return !!snapshot; }
    function updateHistoryUi() {
        if (!historyUi) return;
        historyUi.undo.disabled = !history.canUndo; historyUi.redo.disabled = !history.canRedo;
        historyUi.undo.title = history.canUndo ? 'تراجع (Ctrl+Z)' : 'لا يوجد ما يمكن التراجع عنه';
        historyUi.redo.title = history.canRedo ? 'إعادة (Ctrl+Y أو Ctrl+Shift+Z)' : 'لا يوجد ما يمكن إعادته';
    }
