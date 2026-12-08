/* ============================================================================
     * 00 · APPLICATION BOOTSTRAP
     *    Runtime metadata, DOM accessors, configuration, and shared application state.
     * ============================================================================ */
    const APP_VERSION = '5.9.1';
    const APP_BUILD = 'modular-source-build';
    const $ = id => document.getElementById(id);
    const v = id => $(id).value;
    const ch = id => $(id).checked;
    const st = message => { $('st').textContent = message; };
    const ANIMS = Object.freeze(['idle', 'walk', 'run', 'jump', 'attack', 'hurt']);
    const debugState = { background: null, orientation: null, sourcePose: null, rig: null };
