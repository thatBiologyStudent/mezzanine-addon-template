# Example: World Info Drawer (a ported SillyTavern extension)

A proof-of-concept **port of the SillyTavern extension
[World Info Drawer](https://github.com/lazuli-s/SillyTavern-WorldInfoDrawer)**
to a Mezzanine addon. It is the reference implementation for
[../../docs/porting-from-sillytavern.md](../../docs/porting-from-sillytavern.md),
the step-by-step guide for porting SillyTavern extensions to Mezzanine.

## Attribution

Port of **World Info Drawer for SillyTavern**, originally by
**LenAnderson** (<https://github.com/LenAnderson/SillyTavern-WorldInfoDrawer>),
forked and extended by **Lazuli**
(<https://github.com/lazuli-s/SillyTavern-WorldInfoDrawer>). Neither original
repository carries a license; this port is published with full attribution and
will be taken down on request of the original authors. The port itself was
built by thatBiologyStudent.

## What it does

- **Book browser** — lists every card (character and world) with its lorebook
  (`mz.cards.list` + `cards.get`) plus the **standalone lorebooks**
  (`mz.lorebooks.list` + `lorebooks.get`), marked with a "standalone" badge,
  with search, refresh, collapse/expand all, and **folders** (create/rename/
  delete, per-book assignment, import/export folder sets as JSON via the
  user's file dialogs).
- **Entry list and editor** — add, delete, reorder and edit the fields
  Mezzanine keeps on a card: **name, keys, content, enabled, constant,
  priority**. Multi-select (Ctrl/Shift) with **Move to… / Copy to…** another
  book. "Fill empty titles" auto-names untitled entries.
- **Entry manager** — a table view across all books / one folder / one book
  with inline editing, bulk enable/disable/constant/priority, move/copy and
  delete for the selected rows.
- **Entry tags** — tag definitions, per-entry assignment and filter pills
  (stored in `mz.storage`, because the host's card parser drops entry
  `extensions` on save).
- **Save flow** — every change is a read-modify-write of the whole card via
  `mz.cards.save` (or of the whole lorebook via `mz.lorebooks.save` for
  standalone books), serialized per book; dirty tracking with an
  unsaved-changes guard; success/error toasts.
- **Card action launch** — the "Edit lorebook" button on a card opens the
  addon straight into that book; **New world card** creates one; **New
  lorebook** creates a standalone lorebook.
- **Sorting** — global default (manifest setting) plus per-book override;
  splitter layout persisted in `mz.storage`.

## Try it

Swap it into the template root (the repo is git, so restoring is one command):

```sh
cp examples/world-info-drawer/manifest.json manifest.json
cp examples/world-info-drawer/index.html index.html
cp examples/world-info-drawer/sdk/mock.ts sdk/mock.ts
rm -rf src && cp -r examples/world-info-drawer/src src

npm run build && npm run pack
# pack runs tsc + the manifest/dist checks, then writes
# release/io.github.thatbiologystudent.worldinfodrawer-0.2.0.mzaddon
```

`npm run dev` then shows the addon standalone against the mock host (the
swapped-in `sdk/mock.ts` adds demo lorebooks to the demo cards and two
standalone lorebooks). Simulate the
card-action launch with
`http://localhost:5173/?action=cardAction&cardId=demo-harbour`.

Restore the template root afterwards:

```sh
rm -rf src && git checkout -- src manifest.json index.html sdk/mock.ts
npm run build
```

Install the packed `.mzaddon` in Mezzanine via **Settings → Addons → Install
from file…** — or download a ready-built one from the
[releases page](https://github.com/thatBiologyStudent/mezzanine-addon-template/releases)
(asset `io.github.thatbiologystudent.worldinfodrawer-0.2.0.mzaddon`, tag
`wid-v0.2.0`). Requires **Mezzanine 0.10.1 or newer** (the manifest's
`minMezzanine`) for the standalone-lorebooks API; older hosts refuse the
install with a clear version message. Always test the packed build: developer
mode does not enforce the addon CSP.

## Not ported (no Mezzanine equivalent)

Chat/persona-attached lorebook source icons (standalone lorebooks are exposed
via `mz.lorebooks.*` since Mezzanine 0.10.1, but chat/persona-attached books
are not); filters/columns for entry fields the host's card
parser drops on save (`keysecondary`, `position`, `depth`, `sticky`,
`cooldown`, `automationId`, `characterFilter`, recursion flags,
`extensions.*`); third-party extension integrations (Bulk Edit, wiee, STLO);
slash commands; `originalData` mirroring; reusing the host editor DOM;
deleting whole cards (no card-delete API); host event-bus reconciliation
(app addons are not resident — the addon re-reads on refresh/focus instead).
See [../../docs/porting-from-sillytavern.md](../../docs/porting-from-sillytavern.md)
for why each of these has no equivalent and what to do instead.
