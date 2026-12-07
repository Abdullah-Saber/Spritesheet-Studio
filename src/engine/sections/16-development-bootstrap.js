/* ============================================================================
     * 16 · DEVELOPMENT BOOTSTRAP
     *    A tiny built-in sample keeps the editor usable immediately on first open.
     * ============================================================================ */
    (() => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 48;
        const x = c.getContext('2d');
        [['#f2c9a0', 10, 2, 12, 12], ['#4a2b1a', 10, 0, 12, 5], ['#222', 13, 8, 2, 2], ['#222', 18, 8, 2, 2], ['#3b6fd4', 8, 14, 16, 16], ['#3b6fd4', 4, 15, 4, 13], ['#3b6fd4', 24, 15, 4, 13], ['#f2c9a0', 4, 28, 4, 3], ['#f2c9a0', 24, 28, 4, 3], ['#2c2c44', 9, 30, 6, 16], ['#2c2c44', 17, 30, 6, 16], ['#111', 8, 45, 7, 3], ['#111', 17, 45, 7, 3]]
            .forEach(([f, a, b, w, h]) => { x.fillStyle = f; x.fillRect(a, b, w, h); });
        setSrc(c);
        rigAnalysis = analyzeSilhouette();
        rigCenterX = rigAnalysis.centerX;
        autoPairBones();
        updateOrientBox();
        st('جاهز — جرّب التعديل مباشرة: أيسر للتوسيع، أيمن للتقليص، Shift+سحب للرسم الحر.');
    })();
