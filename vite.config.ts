import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Serves the project-root manifest.json at /manifest.json on the dev server and
// emits it into dist on build, so Developer mode can fetch <url>/manifest.json
// and the packed addon carries it — with the root file as the single source of
// truth (no second copy to drift out of sync). scripts/check.mjs verifies the
// dist copy matches the root one.
function rootManifest(): Plugin {
  const file = path.resolve(import.meta.dirname, 'manifest.json');
  const read = () => fs.readFileSync(file);
  return {
    name: 'root-manifest',
    configureServer(server) {
      server.middlewares.use('/manifest.json', (_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end(read());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: read() });
    },
  };
}

export default defineConfig({
  // Relative asset paths: the addon is served from a sub-path of the mzaddon
  // protocol (…/<id>/<version>/), not from a domain root.
  base: './',
  plugins: [tailwindcss(), rootManifest()],
  server: {
    port: 5173,
    // Mezzanine loads dev addons in a sandboxed iframe whose origin is "null".
    // Module scripts are fetched with CORS, and a null origin only passes when
    // the dev server answers with Access-Control-Allow-Origin: *.
    cors: { origin: '*' },
  },
});
