# Changelog

## 0.1.0 — Modular source baseline

- Established a source project from the v5.9.1 Engineering Build.
- Split the UI shell and styles into separate files.
- Separated 18 engine responsibilities into ordered source sections.
- Extracted pure bone, color, and affine-transform helpers into imported ES modules.
- Added deterministic build, single-file offline build, local development server, and structural checks.
- Added browser smoke coverage for the built-in sample and PNG / JSON / atlas exports.
- Preserved the original engine behavior and private shared runtime scope during this first migration pass.
