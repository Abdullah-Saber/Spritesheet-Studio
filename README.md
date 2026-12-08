# Spritesheet Studio

A browser-based 2D sprite rigging, pose analysis, animation, and spritesheet authoring tool.

**Current baseline:** `v5.9.1` — Pose-Aware Adaptive Rig, Rest Pose, contact locking, direct influence painting, anatomical influence mapping, occlusion reconstruction, and PNG / JSON / atlas export.

## Quick start

Requirements: **Node.js 20+**. There are no runtime npm dependencies.

```bash
npm run dev
```

Open the local URL printed by the command (normally `http://127.0.0.1:4173`). The development server rebuilds the project before serving it.

## Build

```bash
npm run build
```

This creates a multi-file application in `dist/`:

- `dist/index.html` — application shell
- `dist/main.js` — ES module entry point
- `dist/engine/runtime.js` — assembled private engine runtime
- `dist/engine/core/*.js` — imported pure helper modules
- `dist/styles/*.css` — separated design system and UI styles

For the portable, offline, single-file test build:

```bash
npm run build:single
```

The output is `dist/Spritesheet_Studio.html`. It embeds the CSS and JavaScript and does not require a server or external network resources.

## Project structure

```text
src/
├── index.html
├── main.js
├── styles/
│   ├── tokens.css
│   ├── base.css
│   └── components.css
└── engine/
    ├── core/
    │   ├── index.js
    │   ├── bones.js
    │   ├── colors.js
    │   ├── transforms.js
    │   └── skinning.js
    └── sections/
        ├── 00-application-bootstrap.js
        ├── 01-core-state.js
        ├── 02-image-processing.js
        ├── 03-pose-analysis.js
        ├── 04-segmentation-topology.js
        ├── 05-anatomical-influence.js
        ├── 06-pose-rig-constraints.js
        ├── 07-rig-operations.js
        ├── 08-layer-building.js
        ├── 09-motion-generation.js
        ├── 10-geometry-deformation.js
        ├── 11-rendering.js
        ├── 12-editor-interaction.js
        ├── 13-ui-lifecycle.js
        ├── 14-file-ingestion.js
        ├── 15-serialization-export.js
        ├── 16-development-bootstrap.js
        └── 17-diagnostics.js
.github/workflows/
└── ci.yml
scripts/
├── build.mjs
├── check.mjs
└── dev.mjs
tests/
├── smoke_test.py
├── skinning.test.mjs
└── history.test.mjs
```

## Runtime architecture

The engine originated as a single, proven JavaScript runtime with many cooperating functions sharing private state. To avoid a risky rewrite, the first source-organization pass separates that runtime into **18 ordered responsibility sections**. `scripts/build.mjs` assembles those sections into one private runtime scope. This preserves existing execution order and shared-state semantics while making the source easier to navigate, review, and change in focused areas.

Stable, stateless helpers have already been extracted into real ES modules (`core/index.js`, `core/bones.js`, `core/colors.js`, `core/transforms.js`, and `core/skinning.js`) and are imported by the runtime. The UI shell and styles are also separate files.

This is an intentional migration step, not a claim that every engine section is already an independently-instantiable module. Future changes should gradually move stateful subsystems behind explicit interfaces (for example `ImagePipeline`, `PoseAnalyzer`, `RigEngine`, `MotionEngine`, and `SpriteRenderer`) rather than mechanically splitting shared variables or introducing a framework prematurely.

## Multi-bone weighted skinning (v1)

The mesh deformation path now supports proper multi-bone skinning instead of the previous two-influence experimental deformation.

**Influence representation.** Each mesh vertex carries `inf = [{ b, w }, ...]` with up to `MAX_INFLUENCES` (4) significant influences. Weights are normalized so they sum to 1 for any vertex with at least one valid influence; negligible weights are pruned and vertices with no valid influence are left at their rest pose. The math lives in the pure, unit-tested `src/engine/core/skinning.js` module (`normalizeWeights`, `packInfluences`, `weightedDeform`, `computeInfluenceWeights`, `foldoverSeverity`, `stretchSeverity`, `mitigateFoldover`).

**Weight assignment** is not "four nearest bones by Euclidean distance." The mesh builder (`08-layer-building.js`) restricts each vertex to its owner bone plus hierarchy-connected neighbours (parent, child, or a sibling sharing the owner's parent) whose shared joint lies within the joint-blend radius. This connectivity gate is what prevents an arm from borrowing weight from a nearby leg. The owner is taken from manual influence edits first, then the anatomical corridor labels, then nearest-segment fallback.

**Deformation** (`renderMeshFrameWeighted` in `10-geometry-deformation.js`) applies the per-vertex influence list against the posed bone-transform cache, then runs iterative fold-over and excessive-stretch mitigation that blends unstable triangles back toward their rest pose. Rest-pose invariance holds: with zero contact angles the transform cache collapses to identity and every vertex returns to its rest position.

**Renderers.** The motion-engine selector exposes `mesh` (Multi-Bone Weighted Skinning V1) and `mesh-legacy` (the previous two-influence renderer, kept for comparison). The `articulated` rigid + joint-overlap renderer remains the recommended default and the production fallback; selecting `mesh` does not change any default behavior.

**Manual corrections** remain authoritative: painted influence edits override automatic ownership at the vertex level, and bone selection, movement, pairing, and rig editing are unchanged.

## Validation

```bash
npm test
```

Checks deterministic section ordering, module presence, generated output, and JavaScript syntax.

Optional browser smoke test (requires Python Playwright and a Chromium browser):

```bash
python -m pip install playwright
python tests/smoke_test.py
```

The browser smoke test exercises the built-in sample, Auto-Rig, Rest Pose UI, and PNG / JSON / atlas downloads in the single-file build. It also starts the multi-file development server and verifies that the HTML entry, JavaScript modules, helper modules, and stylesheets are served successfully.

## Design principles

- Preserve working engine behavior before refactoring internals.
- Keep image processing and rendering local; no CDN or network dependency is required.
- Keep UI interactions separate from domain algorithms where practical.
- Make exports deterministic and keep project metadata versioned.
- Add automated checks before making structural changes to the engine.

## License

No license has been assigned yet. Add one before accepting external contributions or redistributing the project publicly.
