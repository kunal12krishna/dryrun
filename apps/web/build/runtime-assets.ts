import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Self-hosts language runtimes under /runtimes/<name>/<version>/ (ADR 003), with a manifest of
 * file sizes so the loading UI can show real progress (ADR 001). Dev serves from node_modules;
 * build copies the files into the output.
 */
interface RuntimeSource {
  name: string;
  version: string;
  dir: string;
  files: string[];
}

const require = createRequire(import.meta.url);

function pyodide(): RuntimeSource {
  const pkg = require.resolve('pyodide/package.json');
  const { version } = JSON.parse(readFileSync(pkg, 'utf8')) as { version: string };
  return {
    name: 'pyodide',
    version,
    dir: dirname(pkg),
    files: ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'],
  };
}

const TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
  '.zip': 'application/zip',
  '.json': 'application/json',
};

export function runtimeBase(r: RuntimeSource): string {
  return `/runtimes/${r.name}/${r.version}/`;
}

export function runtimeAssets(): Plugin {
  const runtimes = [pyodide()];
  const manifest = (r: RuntimeSource) =>
    JSON.stringify({
      name: r.name,
      version: r.version,
      files: r.files.map((f) => ({ path: f, bytes: statSync(join(r.dir, f)).size })),
    });

  return {
    name: 'dryrun-runtime-assets',
    config: () => ({
      define: Object.fromEntries(
        runtimes.map((r) => [`__${r.name.toUpperCase()}_BASE__`, JSON.stringify(runtimeBase(r))]),
      ),
    }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        for (const r of runtimes) {
          const base = runtimeBase(r);
          if (!url.startsWith(base)) continue;
          const file = url.slice(base.length);
          if (file === 'manifest.json') {
            res.setHeader('Content-Type', 'application/json');
            res.end(manifest(r));
            return;
          }
          if (!r.files.includes(file)) break;
          const ext = file.slice(file.lastIndexOf('.'));
          res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
          res.setHeader('Content-Length', statSync(join(r.dir, file)).size);
          createReadStream(join(r.dir, file)).pipe(res);
          return;
        }
        next();
      });
    },
    generateBundle() {
      for (const r of runtimes) {
        const base = runtimeBase(r).slice(1);
        this.emitFile({ type: 'asset', fileName: `${base}manifest.json`, source: manifest(r) });
        for (const f of r.files) {
          this.emitFile({
            type: 'asset',
            fileName: `${base}${f}`,
            source: readFileSync(join(r.dir, f)),
          });
        }
      }
    },
  };
}
