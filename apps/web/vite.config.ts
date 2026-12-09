// Relative import on purpose: Vite bundles relative files into the config, but loads
// workspace packages through Node, which can't resolve their extensionless TS imports.
import { APP_NAME } from '../../packages/core/src/brand.ts';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { runtimeAssets } from './build/runtime-assets.ts';
import { crossOriginIsolationHeaders, productionHeaders } from './security-headers.ts';

export default defineConfig({
  plugins: [
    react(),
    runtimeAssets(),
    {
      name: 'app-name',
      transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
    },
  ],
  server: { headers: crossOriginIsolationHeaders },
  preview: { headers: productionHeaders },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Fonts stay as files: inlining them as data: URLs would need a looser CSP (ADR 003).
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
});
