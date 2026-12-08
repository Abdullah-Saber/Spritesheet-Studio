import { mkdir, readFile, readdir, copyFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(projectRoot, 'src');
const outputRoot = path.join(projectRoot, 'dist');
const singleFileRequested = process.argv.includes('--single');

const sectionFiles = [
  '00-application-bootstrap.js',
  '01-core-state.js',
  '02-image-processing.js',
  '03-pose-analysis.js',
  '04-segmentation-topology.js',
  '05-anatomical-influence.js',
  '06-pose-rig-constraints.js',
  '07-rig-operations.js',
  '08-layer-building.js',
  '09-motion-generation.js',
  '10-geometry-deformation.js',
  '11-rendering.js',
  '12-editor-interaction.js',
  '13-ui-lifecycle.js',
  '14-file-ingestion.js',
  '15-serialization-export.js',
  '16-development-bootstrap.js',
  '17-diagnostics.js'
];

const read = relativePath => readFile(path.join(sourceRoot, relativePath), 'utf8');
const write = async (relativePath, content) => {
  const destination = path.join(outputRoot, relativePath);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, content, 'utf8');
};

async function buildRuntime() {
  const sections = [];
  for (const file of sectionFiles) {
    const content = await read(`engine/sections/${file}`);
    if (!content.trim()) throw new Error(`Engine section is empty: ${file}`);
    sections.push(`// ===== Source section: ${file} =====\n${content.trim()}`);
  }

  const imports = [
    "import { col, hslToRgb } from './core/colors.js';",
    "import { mul, rotAbout, scaleAbout, ds } from './core/transforms.js';",
    "import { B } from './core/bones.js';",
    "import { HistoryManager, cloneHistoryValue } from './core/history.js';",
    "import { classifySourcePose, SOURCE_POSE_LABELS } from './core/pose.js';",
    "import { hasOpaquePerimeter, validCardinalNeighbors } from './core/image-processing.js';",
    "import { MAX_INFLUENCES, applyMat, triangleArea, normalizeWeights, packInfluences, weightedDeform, foldoverSeverity, stretchSeverity, mitigateFoldover, mitigateMeshFoldovers, computeInfluenceWeights, buildInfluenceField } from './core/skinning.js';"
  ].join('\n');

  return `${imports}\n\n(() => {\n  'use strict';\n\n${sections.join('\n\n')}\n\n  requestAnimationFrame(loop);\n})();\n`;
}

async function buildSingleFile() {
  const [colors, transforms, bones, skinning, history, pose, imageProcessing] = await Promise.all([
    read('engine/core/colors.js'),
    read('engine/core/transforms.js'),
    read('engine/core/bones.js'),
    read('engine/core/skinning.js'),
    read('engine/core/history.js'),
    read('engine/core/pose.js'),
    read('engine/core/image-processing.js')
  ]);
  const coreCode = [colors, transforms, bones, skinning, history, pose, imageProcessing]
    .map(source => source.replace(/^export\s+/gm, ''))
    .join('\n');
  const chunks = [];
  for (const file of sectionFiles) chunks.push((await read(`engine/sections/${file}`)).trim());
  const bundledScript = `(() => {\n  'use strict';\n\n${coreCode}\n\n${chunks.join('\n\n')}\n\n  requestAnimationFrame(loop);\n})();`;

  const html = await read('index.html');
  const cssFiles = ['styles/tokens.css', 'styles/base.css', 'styles/components.css'];
  const css = (await Promise.all(cssFiles.map(read))).join('\n');
  return html
    .replace(/<link rel="stylesheet" href="\.\/styles\/tokens\.css">\s*/i, '')
    .replace(/<link rel="stylesheet" href="\.\/styles\/base\.css">\s*/i, '')
    .replace(/<link rel="stylesheet" href="\.\/styles\/components\.css">\s*/i, '')
    .replace('</head>', `<style>\n${css}\n</style>\n</head>`)
    .replace('<script type="module" src="./main.js"></script>', `<script>\n${bundledScript}\n</script>`)
    .replace('Spritesheet Studio — Source Project', 'Spritesheet Studio v5.9.1 — Single-file Test Build');
}

async function build() {
  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(outputRoot, { recursive: true });

  await write('index.html', await read('index.html'));
  await write('main.js', await read('main.js'));
  await write('engine/runtime.js', await buildRuntime());

  for (const file of ['index.js', 'colors.js', 'transforms.js', 'bones.js', 'skinning.js', 'history.js', 'pose.js', 'image-processing.js']) {
    await write(`engine/core/${file}`, await read(`engine/core/${file}`));
  }
  for (const file of ['tokens.css', 'base.css', 'components.css']) {
    await write(`styles/${file}`, await read(`styles/${file}`));
  }

  if (singleFileRequested) {
    await write('Spritesheet_Studio.html', await buildSingleFile());
  }

  const generatedRuntime = await readFile(path.join(outputRoot, 'engine/runtime.js'), 'utf8');
  const runtimeBytes = Buffer.byteLength(generatedRuntime);
  console.log(`Built modular app in dist/ (${runtimeBytes.toLocaleString()} byte runtime).`);
  if (singleFileRequested) console.log('Built dist/Spritesheet_Studio.html for offline single-file testing.');
}

await build();
