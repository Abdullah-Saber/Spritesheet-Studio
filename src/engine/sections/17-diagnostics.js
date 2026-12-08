/* ============================================================================
     * 17 · PUBLIC DIAGNOSTICS SURFACE
     *    The app remains encapsulated. This read-only bridge exists for smoke tests,
     *    debugging, and future tooling; it does not expose mutable engine state.
     * ============================================================================ */
    const diagnosticsApi = Object.freeze({
        version: APP_VERSION,
        build: APP_BUILD,
        getDiagnostics() {
            return {
                version: APP_VERSION,
                build: APP_BUILD,
                spriteLoaded: Boolean(spr),
                spriteSize: spr ? { width: spr.width, height: spr.height } : null,
                boneCount: bones.length,
                selectedBone: sel,
                animation: O.anim || v('anim'),
                orientation: debugState.orientation ? { ...debugState.orientation } : { ...orientation },
                sourcePose: debugState.sourcePose ? { ...debugState.sourcePose } : { ...sourcePose },
                rig: debugState.rig ? {
                    width: debugState.rig.width,
                    height: debugState.rig.height,
                    totalOpaquePixels: debugState.rig.totalOpaquePixels,
                    mappedPixels: debugState.rig.mappedPixels,
                    unmappedPixels: debugState.rig.unmappedPixels,
                    coveragePercent: debugState.rig.coveragePercent,
                    regions: debugState.rig.regions,
                    manualOverridePixels: debugState.rig.manualOverridePixels,
                    bones: debugState.rig.bones.map(bone => ({ ...bone }))
                } : null
            };
        },
        getRigLabels() {
            return debugState.rig?.labels ? debugState.rig.labels.slice() : null;
        },
        selectBone,
        runAutoRig: runSmartAutoRig
    });
    Object.defineProperty(window, 'SpritesheetStudio', {
        value: diagnosticsApi,
        enumerable: false,
        configurable: false,
        writable: false
    });
