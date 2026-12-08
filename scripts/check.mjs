import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sectionsDir = path.join(root, 'src/engine/sections');
const sectionFiles = (await readdir(sectionsDir)).filter(file => file.endsWith('.js')).sort();
if (sectionFiles.length !== 18) throw new Error(`Expected 18 engine sections, found ${sectionFiles.length}`);

const runtimeMarkers = [];
for (const file of sectionFiles) {
  const source = await readFile(path.join(sectionsDir, file), 'utf8');
  const marker = source.match(/\*\s*(\d{2})\s*·/);
  if (!marker) throw new Error(`Missing numbered section marker: ${file}`);
  runtimeMarkers.push(Number(marker[1]));
}
if (runtimeMarkers.some((value, index) => value !== index)) {
  throw new Error('Runtime sections are not in deterministic 00–17 order.');
}

const helpers = ['index.js', 'colors.js', 'transforms.js', 'bones.js', 'skinning.js', 'history.js', 'pose.js', 'image-processing.js'];
for (const file of helpers) {
  const helperPath = path.join(root, 'src/engine/core', file);
  const source = await readFile(helperPath, 'utf8');
  if (!source.includes('export ')) throw new Error(`Core helper is not an ES module: ${file}`);
  const syntax = spawnSync(process.execPath, ['--check', helperPath], { encoding: 'utf8' });
  if (syntax.status !== 0) throw new Error(syntax.stderr || `Syntax check failed: ${file}`);
}

for (const file of sectionFiles) {
  const sectionPath = path.join(sectionsDir, file);
  const syntax = spawnSync(process.execPath, ['--check', sectionPath], { encoding: 'utf8' });
  if (syntax.status !== 0) throw new Error(syntax.stderr || `Syntax check failed: ${file}`);
}

const core = await import(pathToFileURL(path.join(root, 'src/engine/core/index.js')).href);
assert.deepEqual(core.mul([1, 0, 0, 1, 0, 0], [1, 0, 0, 1, 7, 9]), [1, 0, 0, 1, 7, 9]);
assert.deepEqual(core.rotAbout(0, [10, 20]), [1, 0, -0, 1, 0, 0]);
assert.equal(core.ds(5, 3, [0, 0], [10, 0]), 3);
const sampleBone = core.B('test', -1, [0, 0], [3, 4], 'arm');
assert.equal(sampleBone.restLength, 5);
assert.equal(sampleBone.poseClass, 'unclassified');

// Multi-bone skinning smoke checks (full suite in tests/skinning.test.mjs).
assert.equal(core.MAX_INFLUENCES, 4);
assert.deepEqual(core.applyMat([1, 0, 0, 1, 5, 7], 2, 3), [7, 10]);
const packed = core.packInfluences([{ b: 0, w: 5 }, { b: 1, w: 3 }, { b: 2, w: 0.00001 }, { b: 3, w: 1 }], 4, 1e-4);
assert.equal(packed.length, 3);
assert.ok(Math.abs(packed.reduce((s, it) => s + it.w, 0) - 1) < 1e-9);
const rest = core.weightedDeform(10, 20, [{ b: 0, w: 1 }], { 0: [1, 0, 0, 1, 0, 0] });
assert.deepEqual(rest, [10, 20]);
assert.ok(core.foldoverSeverity(10, -10) > 0.5);
assert.equal(core.foldoverSeverity(10, 10), 0);
assert.equal(core.hasOpaquePerimeter(new Uint8Array([0, 0, 0, 255]), 2, 2), true);
assert.equal(core.hasOpaquePerimeter(new Uint8Array(4), 2, 2), false);
assert.deepEqual(core.validCardinalNeighbors(0, 2, 2), [1, 2]);
const field = core.buildInfluenceField([{ x: 4, y: 0, inside: true, owner: 0, manual: -2, allowed: [0, 1] }, { x: 0, y: 0, inside: false, owner: 0, manual: -2, allowed: [0] }], [{ h: [0, 0], t: [10, 0], autoHalfWidth: 4, p: -1 }, { h: [10, 0], t: [20, 0], autoHalfWidth: 4, p: 0 }]);
assert.equal(field.vertices[1].length, 0);
assert.ok(Math.abs(field.vertices[0].reduce((s, it) => s + it.w, 0) - 1) < 1e-9);

const build = spawnSync(process.execPath, [path.join(root, 'scripts/build.mjs'), '--single'], {
  cwd: root,
  encoding: 'utf8'
});
if (build.status !== 0) throw new Error(build.stderr || build.stdout || 'Build failed');

const runtimePath = path.join(root, 'dist/engine/runtime.js');
const runtimeCheck = spawnSync(process.execPath, ['--check', runtimePath], { encoding: 'utf8' });
if (runtimeCheck.status !== 0) throw new Error(runtimeCheck.stderr || 'Runtime syntax check failed');

const singleFile = await readFile(path.join(root, 'dist/Spritesheet_Studio.html'), 'utf8');
if (!singleFile.includes('Spritesheet Studio v5.9.1 — Single-file Test Build')) throw new Error('Single-file build title mismatch.');
if (!singleFile.includes("defineProperty(window, 'SpritesheetStudio'")) throw new Error('Diagnostics API missing from single-file build.');
if (/<script[^>]+src=|<link[^>]+href="https?:/i.test(singleFile)) throw new Error('Single-file build unexpectedly references external assets.');

console.log('Checks passed: 18 ordered engine sections, 7 ES modules, pure-helper unit checks, source/runtime syntax, modular build, and standalone build.');
