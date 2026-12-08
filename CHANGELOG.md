# Changelog

## Unreleased — Multi-bone weighted skinning v1

- Added a pure `src/engine/core/skinning.js` module: per-vertex multi-bone influence representation (up to 4 influences, normalized weights summing to 1, negligible-weight pruning, safe no-influence handling), weighted deform, fold-over / collapse / stretch detection and mitigation, and a connectivity-aware weight computation.
- Mesh construction (`08-layer-building.js`) now assigns up to four significant influences per vertex instead of two. The allowed-bone set is restricted to the owner plus hierarchy-connected neighbours (parent / child / sibling-at-shared-joint) within the joint-blend radius, so weights never leak across nearby but disconnected limbs. Manual influence edits take priority over automatic ownership, and vertices outside the silhouette carry no influence and are skipped at render time.
- Added `renderMeshFrameWeighted` (`10-geometry-deformation.js`): reliable weighted 2D skinning using the rest-pose transform cache, with iterative fold-over and excessive-stretch mitigation and rest-pose invariance. The previous renderer is kept as `renderMeshFrameLegacy` for comparison.
- The motion-engine selector now exposes `mesh` (Multi-Bone Weighted Skinning V1) and `mesh-legacy` (Legacy 2-Influence) alongside the production `articulated` renderer, which remains the recommended default and fallback.
- Added `tests/skinning.test.mjs` (weight normalization, packing, invalid influences, rest-pose invariance, weighted-transform correctness, fold-over / stretch detection, anti-leakage). `npm test` now runs the structural checks and the skinning suite.
- Backward compatible: existing rigs, manual influence editing, bone selection / movement, serialization, and the articulated / cutout renderers are unchanged.

## Unreleased — Workspace layout redesign

- Replaced the long single-column control card with a fixed-viewport workspace: top bar, tabbed sidebar (Rig / Animation / Image / Quality), and a stage that gives the editor and preview all remaining space.
- The editor canvas now fits its pane (`editorScale`) instead of the old 340x400 cap, re-fits on resize, and renders crisp pixels when Pixel art is on.
- Editor tools (add / delete bone, part picker, ignore brush, region overlays) moved into the editor toolbar; export buttons and the animation selector live in the top bar.
- Long explanatory text is behind a "تلميحات" switch; live status lines stay visible. The spritesheet strip can be hidden for maximum editor height.
- No engine behaviour changed; every existing element id is preserved.

## 0.1.0 — Modular source baseline

- Established a source project from the v5.9.1 Engineering Build.
- Split the UI shell and styles into separate files.
- Separated 18 engine responsibilities into ordered source sections.
- Extracted pure bone, color, and affine-transform helpers into imported ES modules.
- Added deterministic build, single-file offline build, local development server, and structural checks.
- Added browser smoke coverage for the built-in sample and PNG / JSON / atlas exports.
- Preserved the original engine behavior and private shared runtime scope during this first migration pass.
