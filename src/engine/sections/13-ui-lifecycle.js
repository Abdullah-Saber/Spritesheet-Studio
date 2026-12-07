/* ============================================================================
     * 13 · APPLICATION LOOP AND UI BINDINGS
     *    Dirty-state scheduling, control binding, and editor lifecycle.
     * ============================================================================ */
    function loop(ts) {
        requestAnimationFrame(loop);
        if (spr) {
            try {
                if (dirtyRig && !drag) {
                    dirtyRig = 0;
                    rebuild();
                    dirty = 1;
                    dirtyEd = 1;
                }
                if (dirtyEd) {
                    dirtyEd = 0;
                    drawEd();
                }
                if (dirty) {
                    dirty = 0;
                    render();
                }
            }
            catch (err) {
                st('خطأ: ' + err.message);
            }
        }
        if (!frames.length || ts - last < 1000 / O.fps)
            return;
        last = ts;
        cur = (cur + 1) % frames.length;
        const p = $('pv').getContext('2d');
        p.clearRect(0, 0, O.S, O.S);
        p.drawImage(frames[cur], 0, 0);
    }

    // Re-fit the editor whenever the stage is resized (window, devtools, orientation change).
    if (typeof ResizeObserver !== 'undefined')
        new ResizeObserver(() => { dirtyEd = 1; }).observe($('edBox'));
