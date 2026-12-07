import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distRoot = path.join(projectRoot, 'dist');
const buildResult = spawnSync(process.execPath, [path.join(projectRoot, 'scripts/build.mjs')], {
  cwd: projectRoot,
  stdio: 'inherit'
});
if (buildResult.status !== 0) process.exit(buildResult.status ?? 1);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url ?? '/', 'http://localhost');
    const relativePath = decodeURIComponent(requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname);
    const targetPath = path.resolve(distRoot, `.${relativePath}`);
    if (!targetPath.startsWith(`${distRoot}${path.sep}`) && targetPath !== path.join(distRoot, 'index.html')) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    const targetStat = await stat(targetPath);
    if (!targetStat.isFile()) throw new Error('Not a file');
    const body = await readFile(targetPath);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(targetPath)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});

const port = Number(process.env.PORT ?? 4173);
server.listen(port, '127.0.0.1', () => {
  console.log(`Spritesheet Studio is running at http://127.0.0.1:${port}`);
  console.log('Press Ctrl+C to stop the development server.');
});
