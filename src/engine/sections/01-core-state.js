/* ============================================================================
     * 01 · CORE STATE AND CONFIGURATION
     *    The engine intentionally shares one runtime state to preserve the proven
     *    single-file build. State is private to this IIFE; only diagnostics escape.
     * ============================================================================ */
    let src, spr, A, SD, textureSpr, bones = [], layers = [], legacyLayers = [], rigidLayers = [], jointZones = [], mesh = null, sel = -1, add = false, drag = null, frames = [], cur = 0, last = 0, O = {}, dirty = 0, dirtyRig = 0, dirtyEd = 0;
    let rigCenterX = 0, rigAnalysis = null, pairMap = new Map(), lastLabels = null, baseInfluenceLabels = null, manualInfluence = null, manualInfluenceOwner = null, edgeCanvas = null, capLayers = [], underLayers = [], underStats = [], ignoreMask = null, ignoreAny = false, brush = false, brushDown = false, DT = null, regionOf = null, regionCount = 0, regionOverride = new Map(), partPick = false, regionEdgeCanvas = null;
    let influencePaintDown = false, influenceLastPoint = null, influenceHoverPoint = null, lassoPoints = [], activeInfluenceUndo = null, influenceUndoStack = [];
    let directEdit = null, directBrushSize = 6, directEditChanged = false;
    let orientation = { mode: 'front', facing: 1, symmetry: 1, confidence: 0, reasons: [] }, partStats = null, swingLimits = null, orientLock = 0;
    const opts = () => ({ anim: v('anim'), n: +v('n'), S: +v('S'), fps: +v('fps'), amp: v('amp') / 100, pixel: ch('px'), flip: ch('fl'), mode: v('mode'), meshCell: +v('mc'), soft: +v('soft') / 100, jointRadius: +v('jr') / 100, pad: ch('pad'), gl: ch('gl'), sw: ch('sw'), ui: ch('ui'), cl: ch('cl'), clr: +v('clr'), sd: ch('sd'), sec: +v('sec') / 100, cols: Math.min(Math.max(1, +v('cols') || 8), +v('n')), colGuard: ch('colGuard'), ovlFix: ch('ovlFix'), thinFix: ch('thinFix'), clSwing: ch('clSwing'), strictRig: ch('strictRig'), uiRange: +v('uiRange') / 100, orient: v('orient') });
