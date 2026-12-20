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

- `sdk/mezzanine.ts` — the SDK: `connect()` plus typed wrappers for every API method (v1–v3). One dependency-free file; copy it into any project.
- `sdk/mock.ts` — the mock host used standalone.
- `ui/` — Mezzanine's design tokens and tiny DOM helpers (optional).
- `src/` — the example app.
- `manifest.json` — the addon manifest (validated by `npm run check` against the same rules as Mezzanine's Rust validator).
- `scripts/pack.mjs` — zips `dist/` into `release/<id>-<version>.mzaddon`.
- `docs/porting-from-sillytavern.md` — step-by-step guide for porting a SillyTavern extension to a Mezzanine addon (World Info Drawer as the case study).

## API v2: tools, image editing, blobs

Hosts with `mz.apiVersion >= 2` (current Mezzanine) add, on top of v1:

- `mz.llm.connections()` / `mz.llm.models(id)` — the user's text connections and
  models (names only, never keys or URLs), and `llm.chat` fields `connectionId`,
  `model`, `system`, `tools`, `toolChoice` plus v2 message shapes (image parts,
  assistant `toolCalls`, tool results) for a full tool loop;
- the image engine: `mz.images.connections()/models()/samplers()/upscalers()/
  modelDefaults()`, `images.edit` (img2img, inpaint, reference mode),
  `images.upscale`, `images.interrogate`, extra `images.generate` fields
  (`steps`, `cfg`, `sampler`, `seed`, `count`, `pose`) and `onProgress` ticks;
- `mz.blobs.put/get/remove/list/usage` — large binary storage (50 MB per blob,
  2 GB per addon, no permission needed);
- saved models on the connection lists: `llm.connections()` and
  `images.connections()` entries carry `models` (the user's saved models on that
  connection) and `defaultModel` (the Default Models pick for the chat/image
  task), so pickers can offer what the user actually saved;
- world images: `mz.cards.images(id)` lists a world card's portrait, NPCs and
  locations (chat-discovered entries need `chat.read` too), and
  `mz.cards.setImage({ id, target, targetId?, chatId?, image })` sets a portrait,
  NPC portrait or location backdrop — with an Undo toast in the app.

Tiny tool loop:

```ts
const result = await mz.llm.chat({
  messages: [{ role: 'user', content: 'Weather in Paris?' }],
  tools: [{ name: 'get_weather', description: 'Get weather', parameters: {
    type: 'object', properties: { city: { type: 'string' } }, required: ['city'],
  } }],
});
for (const call of result.toolCalls ?? []) {
  const args = call.args as { city: string };
  const weather = await lookUpWeather(args.city); // your own code
  await mz.llm.chat({
    messages: [
      { role: 'user', content: 'Weather in Paris?' },
      { role: 'assistant', content: '', toolCalls: [call] },
      { role: 'tool', results: [{ callId: call.id, name: call.name, content: JSON.stringify(weather) }] },
    ],
    tools: [/* same tools */],
  });
}
```

Feature-detect and degrade on older hosts:

```ts
if (mz.supports(2)) {
  const connections = await mz.llm.connections();
  // …use connectionId / tools / images.edit / blobs
} else {
  // API v1 host: plain mz.llm.chat / mz.images.generate only
}
```

## Extensions (API v3)

An **extension** runs in the background instead of opening a page: set
`"background": true` and `"apiVersion": 2` in the manifest, and declare `slots`
and/or `events` plus the permissions each one needs. When the extension is on,
Mezzanine calls your slot handlers instead of its built-in steps — and falls
back to the built-in step per call when yours fails.

```json
"slots": ["scene.prompt"],
"events": ["reply.finished"],
"permissions": ["pipeline.provide", "chat.read"]
```

```ts
const mz = await connect();
if (mz.supports(3)) {
  mz.slots.handle('scene.prompt', (input) => ({
    prompt: `A cinematic still: ${input.moment}`,
    negativePrompt: 'blurry, low detail',
  }));
  mz.events.on('reply.finished', ({ chatId }) => console.log('reply done', chatId));
}
```

Standalone, the mock host exposes the same things: register a handler with
`mz.slots.handle`, then call it from the browser console with
`window.mz.mock.runSlot('scene.prompt', { ... })`.

`mz.slots.available()` lists the slots the host knows, and
`mz.slots.available(slot)` checks one. The mock reports every slot this SDK knows.

Full reference: **Extensions (API v3)** in the Mezzanine repo's
[addon docs](https://github.com/thatBiologyStudent/mezzanine-roleplay-frontend/blob/main/docs/addons/api.md).

## Phase 2 slots

On top of the phase 1 slots (`summary`, `memory.*`, `relations`, `scene.prompt`),
a background extension can take over the story-state and prompt slots. All of
them need `pipeline.provide`; each kind replaces the host's built-in step,
except `prompt.block`, which is extend (every provider's block is concatenated
into the prompt). The exact input and output fields are in `sdk/mezzanine.ts`
(`SlotInputs` / `SlotOutputs`).

| Slot | Kind | Permissions besides `pipeline.provide` | Input | Output | Timeout |
| --- | --- | --- | --- | --- | --- |
| `threads` | replace | `chat.read`, `memory.write` | threads, opened/resolved/dropped, reply, branchLength, maxOpen | `{ threads }` | 30 s |
| `storyPlan.create` | replace | `chat.read`, `memory.write` | story, questions, answers | `{ premise?, steps }` | 120 s |
| `storyPlan.check` | replace | `chat.read`, `memory.write` | plan, stepIndex, step, reply, storyTime, tagSaysDone, pushed | `{ done }` | 30 s |
| `clock` | replace | `chat.read`, `memory.write` | previousTime, taggedTime, reply, opening | `{ time }` | 30 s |
| `discovery` | replace | `chat.read`, `memory.write` | reply, context?, knownNames/Places, personaName, candidates, speakers | `{ npcs, places }` | 60 s |
| `presence` | replace | `chat.read`, `memory.write` | roster, recentText | `{ changes }` | 10 s |
| `prompt.block` | extend | `chat.read`, `prompt.write` | recentText, cardName, personaName, storyTime, location | `{ text }` | 5 s |
| `lorebook.match` | replace | `chat.read`, `prompt.write` | entries, recentText, scanDepth | `{ ids }` | 5 s |

A tiny `prompt.block` handler that stamps the scene header:

```ts
const mz = await connect();
if (mz.supports(3)) {
  mz.slots.handle('prompt.block', (input) => ({
    text: `You are ${input.personaName} at ${input.location ?? 'an unknown place'}.`,
  }));
}
```

Standalone, register the handler with `mz.slots.handle` and drive it from the
browser console with `window.mz.mock.runSlot('prompt.block', { ... })`.

## Phase 3 slots

These slots cover speaker choice, replies and images. All of them need
`pipeline.provide`; the permissions column lists the additional requirements.

| Slot | Description | Kind | Permissions besides `pipeline.provide` | Input | Output | Timeout |
| --- | --- | --- | --- | --- | --- | --- |
| `speaker.pick` | Choose who speaks next. | replace | `chat.read` | cast, recentText, personaName, location, direction | `{ speaker }` | 10 s |
| `impersonate` | Write the user's message from a draft. | replace | `chat.read` | draft, recentText, personaName, personaBio | `{ text }` | 60 s |
| `scene.trigger` | Decide whether to make a scene picture. | replace | `chat.read` | cadence/AI facts and reply | `{ illustrate }` | 10 s |
| `backdrop.prompt` | Write a location backdrop prompt. | replace | `chat.read` | location, worldVisualTags, imageBackend, tagBased | `{ prompt, negativePrompt? }` | 60 s |
| `reply.post` | Polish a finished reply. | extend (chain) | `chat.read`, `prompt.write` | text, speaker, recentText, personaName | `{ text }` | 30 s |
| `prompt.final` | Check or adjust the complete final prompt. | replace | `chat.read`, `prompt.write` | messages, model, spicy | `{ messages }` | 10 s |

`reply.post` providers run one after another in the user's order, each receiving
the previous provider's text. `prompt.final` sees the whole prompt, including
character cards and chat history; it is the most powerful slot and requires
`prompt.write`.

## Phase 4 slots

These slots cover card editing, world conversion and chat import. All of them need
`pipeline.provide`; the permissions column lists the additional requirements.

| Slot | Description | Kind | Permissions besides `pipeline.provide` | Input | Output | Timeout |
| --- | --- | --- | --- | --- | --- | --- |
| `card.assist` | Help with card or persona fields. | replace | `cards.read`; persona fields also need `personas.read` | target, card, fieldName, currentValue, action, formattingRules | `{ text }` | 120 s |
| `world.convert` | Turn a chat into a world draft. | replace | `chat.read`, `memory.read`, `cards.read` | card, characterName, personaName, sources | `{ name, premise, rules, npcs, locations }` | 240 s |
| `import.format` | Claim a custom text import format. | extend (first claim) | none | fileName, text | `{ chat }` or `{ chat: null }` | 30 s |

`import.format` providers run in the user's order, and the first non-null `chat`
wins. Return `{ chat: null }` for files you do not handle; only text files are
passed to this slot. With an `import.format` addon installed, the file picker
accepts any file. The host drops `world.convert` draft names that match the
character or persona.

## Example: a custom summarizer

`examples/summarizer/` is a minimal background extension that takes over the
`summary` slot and writes the rolling summary with your utility text model.
Try it by copying its files over the template's:

```sh
cp examples/summarizer/manifest.json manifest.json
cp examples/summarizer/main.ts src/main.ts
npm run dev
```

The manifest declares `"background": true`, `"slots": ["summary"]` and one
number setting `max_words` (50–400, default 150); the handler reads it from
`input.settings` and returns `{ summary }`. There is no separate build for the
example — when you are done, restore the template's own `manifest.json` and
`src/main.ts` (or keep the example as your starting point).

## Example: World Info Drawer (a ported SillyTavern extension)

`examples/world-info-drawer/` is a proof-of-concept **port of the SillyTavern
extension [World Info Drawer](https://github.com/lazuli-s/SillyTavern-WorldInfoDrawer)**
(originally by LenAnderson, forked and extended by Lazuli — neither original
repo carries a license; published with full attribution, taken down on
request). It is the reference implementation for the porting guide
[`docs/porting-from-sillytavern.md`](docs/porting-from-sillytavern.md): a book
browser over every card's lorebook and the standalone lorebooks, an entry
editor, an entry-manager table, folders, tags and sorting — built on
`mz.cards.*`, `mz.lorebooks.*` and `mz.storage`.

```sh
cp examples/world-info-drawer/manifest.json manifest.json
cp examples/world-info-drawer/index.html index.html
cp examples/world-info-drawer/sdk/mock.ts sdk/mock.ts
rm -rf src && cp -r examples/world-info-drawer/src src
npm run build && npm run pack
```

A ready-built package is attached to the [`wid-v0.2.0` release](https://github.com/thatBiologyStudent/mezzanine-addon-template/releases):
download `io.github.thatbiologystudent.worldinfodrawer-0.2.0.mzaddon` and
install it via **Settings → Addons → Install from file…** (it is also listed
in Mezzanine's Discover catalog; requires Mezzanine 0.10.0+ for the
standalone-lorebooks API). See the example's own
[README](examples/world-info-drawer/README.md) for restore instructions and
the list of SillyTavern features that have no Mezzanine equivalent.

> **Maintainer note:** do not push `v*` tags on this repo. The World Info
> Drawer entry in the Mezzanine repo's `catalog.json` points here, and the
> workflow below packs the root example — a `v*` release would become the
> newest `.mzaddon` release and Discover installs / WID update checks would
> resolve to the wrong addon. Re-point the catalog entry first if a `v*`
> release is ever needed (see "Maintainer notes" in the Mezzanine repo's
> `docs/addons/catalog.md`).

## Release

1. Bump `version` in `manifest.json`.
2. Commit, then push a tag that matches: `git tag v0.2.0 && git push origin v0.2.0`.
3. The GitHub workflow builds, packs and attaches the `.mzaddon` to a release. Tags with a `-` (like `v1.0.0-beta.1`) become pre-releases.

Users install the `.mzaddon` from **Settings → Addons → Install from file…**, or from a GitHub repo via **Add an addon**.

## Get verified

To get the Verified badge and a place in the **Discover** list, [apply for verification](https://discord.gg/xmERHKqrb5) in the **#addon-verification** forum on our Discord. One post per addon: name and id, repo link, what it does, which permissions and sites it asks for and why, and a screenshot. The checks are listed in [the catalog docs](https://github.com/thatBiologyStudent/mezzanine-roleplay-frontend/blob/main/docs/addons/catalog.md).

## Docs

Addon API reference and guides: <https://github.com/thatBiologyStudent/mezzanine-roleplay-frontend/blob/main/docs/addons/getting-started.md>

## License

MIT — see [LICENSE](LICENSE).
