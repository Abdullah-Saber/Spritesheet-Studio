# Contributing

Thanks for helping improve Spritesheet Studio. The project is being modularized incrementally; please preserve engine behavior while moving responsibilities behind clearer interfaces.

## Before changing code

1. Read the runtime architecture section in `README.md`.
2. Identify the owning engine section under `src/engine/sections/` or the relevant core module under `src/engine/core/`.
3. Do not edit generated files in `dist/`; edit source files and rebuild instead.
4. Keep all processing local. Do not introduce CDN dependencies into the offline build.

## Validation

Run these checks before opening a pull request:

```bash
npm test
npm run build
```

For browser-level coverage, install Python Playwright and Chromium, then run `npm run test:browser`.

## Change guidelines

- Keep pure geometry, color, and bone-construction helpers side-effect free.
- Keep DOM interaction out of image-analysis and influence algorithms when practical.
- Preserve the private runtime boundary until stateful subsystems have explicit interfaces.
- Add focused tests for bug fixes and new algorithms.
- Document changes to export metadata and project format.
- Do not add user-provided sprite art or test assets to the repository without explicit permission.
