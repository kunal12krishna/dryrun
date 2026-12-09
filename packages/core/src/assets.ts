import type { LoadProgress } from './runtime';

/**
 * Self-hosted runtime assets (Pyodide, clang): downloaded once with real progress, kept in a
 * versioned Cache Storage cache, and served from there on later visits. Works in workers.
 * See ADR 001 (loading rules) and ADR 003 (self-hosting).
 */

export interface AssetFile {
  /** Path relative to the manifest's directory, e.g. `pyodide.asm.wasm`. */
  path: string;
  /** Size in bytes as served, used for progress before any byte arrives. */
  bytes: number;
}

export interface AssetManifest {
  name: string;
  version: string;
  files: AssetFile[];
}

const CACHE_PREFIX = 'dryrun-runtime-';

export function cacheNameFor(manifest: Pick<AssetManifest, 'name' | 'version'>): string {
  return `${CACHE_PREFIX}${manifest.name}-${manifest.version}`;
}

/** Drop caches of older versions of the same runtime. */
export async function pruneOldCaches(manifest: AssetManifest): Promise<void> {
  const keep = cacheNameFor(manifest);
  const mine = `${CACHE_PREFIX}${manifest.name}-`;
  for (const name of await caches.keys()) {
    if (name.startsWith(mine) && name !== keep) await caches.delete(name);
  }
}

/**
 * Make sure every file is in the cache, downloading what's missing. Progress counts bytes of
 * the whole set, so the bar moves smoothly across files; cached files count as already loaded.
 */
export async function ensureAssets(
  baseUrl: string,
  manifest: AssetManifest,
  onProgress: (p: LoadProgress) => void,
  stage = `Downloading ${manifest.name}`,
): Promise<{ downloadedBytes: number }> {
  const cache = await caches.open(cacheNameFor(manifest));
  const totalBytes = manifest.files.reduce((sum, f) => sum + f.bytes, 0);
  let loadedBytes = 0;
  let downloadedBytes = 0;
  const report = () => onProgress({ stage, loadedBytes, totalBytes, downloadedBytes });

  for (const file of manifest.files) {
    const url = new URL(file.path, baseUrl).href;
    if (await cache.match(url)) {
      loadedBytes += file.bytes;
      report();
      continue;
    }
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      throw new Error(`Couldn't download ${file.path} (HTTP ${response.status}).`);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loadedBytes += value.byteLength;
      downloadedBytes += value.byteLength;
      report();
    }
    const body = new Blob(chunks as BlobPart[]);
    await cache.put(url, new Response(body, { headers: response.headers }));
  }
  report();
  return { downloadedBytes };
}

/**
 * Route `fetch` calls for URLs under `baseUrl` to the cache (falling back to the network).
 * Third-party loaders like Pyodide call `fetch` themselves; this lets them hit the cache
 * without knowing about it. Returns a function that restores the original `fetch`.
 */
export function installCachedFetch(baseUrl: string, manifest: AssetManifest): () => void {
  const original = globalThis.fetch;
  const cacheName = cacheNameFor(manifest);
  const wrapped: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(baseUrl)) {
      const hit = await (await caches.open(cacheName)).match(url);
      if (hit) return hit;
    }
    return original(input, init);
  };
  globalThis.fetch = wrapped;
  return () => {
    globalThis.fetch = original;
  };
}
