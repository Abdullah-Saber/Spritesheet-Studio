# Changelog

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
