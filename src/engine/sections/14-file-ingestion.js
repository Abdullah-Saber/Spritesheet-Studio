/* ============================================================================
     * 14 · FILE INGESTION
     *    Drag/drop, paste, and local image selection.
     * ============================================================================ */
    function setSrc(im) {
        const m = Math.min(1, 512 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * m));
        c.height = Math.max(1, Math.round(im.height * m));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        src = c;
        if (c.width <= 128)
            $('px').checked = true;
        trim();
        preset('human');
    }
    function loadFile(f) {
        if (!f)
            return;
        st('بحمّل ' + f.name + '...');
        const r = new FileReader();
        r.onerror = () => st('مقدرتش أقرا الملف');
        r.onload = () => {
            const im = new Image();
            im.onerror = () => st('الصيغة مش مدعومة، جرّب PNG/JPG/WebP');
            im.onload = () => { try {
                setSrc(im);
                st('✓ ' + f.name + ' (' + im.width + '×' + im.height + ')');
            }
            catch (err) {
                st('خطأ: ' + err.message);
            } };
            im.src = r.result;
        };
        r.readAsDataURL(f);
    }
    const dr = $('drop');
    dr.onclick = () => $('f').click();
    $('f').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
    addEventListener('dragover', e => { e.preventDefault(); dr.classList.add('h'); });
    addEventListener('dragleave', () => dr.classList.remove('h'));
    addEventListener('drop', e => { e.preventDefault(); dr.classList.remove('h'); loadFile(e.dataTransfer.files[0]); });
    addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f)
        loadFile(f); });
    document.querySelectorAll('.o').forEach(e => {
        const begin = () => { if (!history.transaction) historyBegin('setting: ' + e.id); };
        e.addEventListener('pointerdown', begin);
        e.addEventListener('focus', begin);
        e.addEventListener('input', () => { begin();
        if (e.id === 'rm' || e.id === 'bgTol' || e.id === 'bgFringe' || e.id === 'bgFeather') {
            if (src) {
                trim();
                dirtyRig = 1;
            }
            else if (!ch('rm'))
                $('bgReport').style.display = 'none';
        }
        if (e.id === 'ov' || e.id === 'mc' || e.id === 'soft' || e.id === 'jr' || e.id === 'mode' || e.id === 'ui' || e.id === 'uiRange' || e.id === 'strictRig' || e.id === 'colGuard' || e.id === 'ovlFix' || e.id === 'thinFix')
            dirtyRig = 1;
        if ((e.id === 'orient' || e.id === 'facing' || e.id === 'pose') && src) {
            orientLock = 1;
            rigAnalysis = analyzeSilhouette();
            rigCenterX = rigAnalysis.centerX;
            updateOrientBox();
            dirtyRig = 1;
            dirtyEd = 1;
        }
        if (e.id === 'clSwing')
            dirtyRig = 1;
        if (e.id === 'pad' && src)
            buildTextureSource();
        if (e.id === 'ct' && src) {
            segmentRegions();
            regionOverride.clear();
            dirtyRig = 1;
        }
        dirty = 1;
        dirtyEd = 1;
        });
        e.addEventListener('change', () => historyCommit());
    });
