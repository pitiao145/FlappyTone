import { resolve } from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { prerenderLanding } from './src/dev/prerender.ts'
import { prettyUrls } from './src/dev/prettyUrls.ts'
import { dropDevFixtures } from './src/dev/dropDevFixtures.ts'

// https://vite.dev/config/
// basic-ssl serves the dev server over HTTPS (self-signed cert) so
// getUserMedia works when testing on a phone over the LAN — browsers
// only allow mic access in a secure context.
//
// FT_NO_SSL=1 drops the cert (plain HTTP), for headless browser checks.
const noSsl = process.env.FT_NO_SSL === "1"

// npm run dev:api starts a functions-only `vercel dev` on this port
// (scripts/dev-api.sh) and Vite proxies /api to it, so the app and the API
// share one origin (one localStorage) and a phone on the LAN only needs Vite.
const apiPort = process.env.FT_API_PORT

// Vercel's build env, as statically replaced import.meta.env values: a preview
// build (VITE_VERCEL_ENV === "preview") mounts the viewport diagnostics panel
// (src/app/viewportDiag.ts); production and local builds drop it entirely.
process.env.VITE_VERCEL_ENV = process.env.VERCEL_ENV ?? ""
process.env.VITE_COMMIT_SHA = (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7)

export default defineConfig({
  // prerenderLanding writes the landing copy into index.html so a crawler (and
  // every link-preview bot, none of which run JS) sees more than an empty root.
  // prettyUrls gives dev and preview the /app and /record URLs vercel.json
  // rewrites in production, so a link never has to spell the .html filename.
  plugins: [
    react(),
    ...(noSsl ? [] : [basicSsl()]),
    prerenderLanding(),
    prettyUrls(),
    dropDevFixtures(),
  ],
  // Reachable from the phone on the LAN, for on-device testing.
  server: {
    host: true,
    proxy: apiPort ? { '/api': `http://127.0.0.1:${apiPort}` } : undefined,
  },
  build: {
    rollupOptions: {
      input: {
        // The marketing site's home page (route "/" in src/site/routes.ts).
        main: resolve(import.meta.dirname, 'index.html'),
        // The game. A separate entry so the marketing page does not carry the
        // audio/pitch/game engine. Reached at /app via the rewrite in
        // vercel.json.
        app: resolve(import.meta.dirname, 'app.html'),
        // Jane's recording booth — a separate entry so neither page carries
        // the other's code. Reached at /record via the rewrite in vercel.json.
        record: resolve(import.meta.dirname, 'record.html'),
        // Legal pages: prerendered, indexable, content from docs/legal/*.md.
        // Separate entries (not routes on `main`) so they carry no game code
        // either, same reasoning as `app`/`record`.
        'terms-of-service': resolve(import.meta.dirname, 'terms-of-service.html'),
        'privacy-policy': resolve(import.meta.dirname, 'privacy-policy.html'),
        // The shared shell for every `shell: "site"` route in
        // src/site/routes.ts. prerender.ts copies it to dist/<path>/index.html
        // once per route and then deletes dist/site.html.
        site: resolve(import.meta.dirname, 'site.html'),
      },
      output: {
        // The getUserMedia code gets one stable chunk name, `mic-*.js`, shared
        // by /app, /record and the tone checker's lazy engine — so
        // `npm run check:mic-chunks` (and CLAUDE.md's grep) can name it.
        // A manual chunk also takes in its dependencies, so anything mic.ts
        // imports that site pages load up front needs a chunk of its own:
        // `currentDisplayMode` (analytics' `display_mode` property, imported
        // by mic.ts via platform.ts) once pulled `mic-*.js` into 17 site pages.
        manualChunks(id) {
          if (id.endsWith('/src/audio/mic.ts')) return 'mic'
          if (id.endsWith('/src/lib/displayMode.ts')) return 'displayMode'
        },
      },
    },
  },
  // workers/clips is its own npm workspace with its own vitest config/runner
  // (`npm run worker:test`) — this repo's own `test` script must not also
  // collect it, since it's a separate Worker runtime environment.
  // `.claude/worktrees/` holds other branches' checkouts (Claude worktrees);
  // their tests belong to those branches, not this run.
  test: {
    exclude: [...configDefaults.exclude, 'workers/**', '.claude/worktrees/**'],
  },
})
