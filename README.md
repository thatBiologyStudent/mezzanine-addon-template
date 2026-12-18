# Mezzanine addon template

A starter for building [Mezzanine](https://github.com/thatBiologyStudent/mezzanine-roleplay-frontend) addons: small web apps that run in a sandboxed frame inside Mezzanine and talk to it through a typed postMessage SDK.

The example addon is a **name generator**: pick a genre and a count, get names from your text AI (streamed), and save one as a character card.

## Develop

```sh
npm install
npm run dev
```

Open http://localhost:5173 in a plain browser tab — the SDK falls back to a mock host, so everything works standalone.

To run it inside Mezzanine: **Settings → Addons → Developer**, enter `http://localhost:5173` and confirm the permissions. The dev server sends CORS headers because Mezzanine's addon frames are sandboxed (origin `null`).

## Project layout

- `sdk/mezzanine.ts` — the SDK: `connect()` plus typed wrappers for every API v1 method. One dependency-free file; copy it into any project.
- `sdk/mock.ts` — the mock host used standalone.
- `ui/` — Mezzanine's design tokens and tiny DOM helpers (optional).
- `src/` — the example app.
- `manifest.json` — the addon manifest (validated by `npm run check` against the same rules as Mezzanine's Rust validator).
- `scripts/pack.mjs` — zips `dist/` into `release/<id>-<version>.mzaddon`.

## Release

1. Bump `version` in `manifest.json`.
2. Commit, then push a tag that matches: `git tag v0.2.0 && git push origin v0.2.0`.
3. The GitHub workflow builds, packs and attaches the `.mzaddon` to a release. Tags with a `-` (like `v1.0.0-beta.1`) become pre-releases.

Users install the `.mzaddon` from **Settings → Addons → Install from file…**, or from a GitHub repo via **Add an addon**.

## Docs

Addon API reference and guides: <https://github.com/thatBiologyStudent/mezzanine-roleplay-frontend/blob/main/docs/addons/getting-started.md>

## License

MIT — see [LICENSE](LICENSE).
