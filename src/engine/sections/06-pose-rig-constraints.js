/* ============================================================================
     * 06 · POSE RIG AND CONTACT CONSTRAINTS
     *    Rest-pose capture, pose classification, mobility, and IK contact solving.
     * ============================================================================ */
    function initializeAdaptivePoseRig() {
        if (!bones.length)
            return;
        bones.forEach(b => { captureBoneRestPose(b); refreshBonePoseMetadata(b); });
    }
    function captureAllRestPoses() {
        bones.forEach(b => { captureBoneRestPose(b); refreshBonePoseMetadata(b); });
        dirtyRig = 1;
        dirty = 1;
        dirtyEd = 1;
        uiProps();
        st('تم اعتماد الوضعية الحالية كـ Rest Pose لكل العظام');
    }
