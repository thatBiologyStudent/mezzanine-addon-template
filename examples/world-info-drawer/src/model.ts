/**
 * Lorebook data model for the World Info Drawer port.
 *
 * A book is either a card's lorebook (Mezzanine keeps it on the card as
 * `data.character_book.entries`, CCv3) or a standalone lorebook
 * (`mz.lorebooks.*`, Mezzanine 0.10.0+). Both expose the same entry fields, so
 * the addon holds one flat entry shape for both; only the save path differs
 * (see host.ts). The host's card parser keeps only { id, name, keys, content,
 * enabled, priority, constant } per entry on `cards.save` — everything else
 * a SillyTavern entry carries (keysecondary, position, depth, sticky, …) is
 * dropped. This module normalizes whatever `cards.get`/`lorebooks.get`
 * returns into a flat entry shape and serializes back to exactly the fields
 * the host keeps.
 *
 * Field mapping (verified against Mezzanine's card parser):
 *   SillyTavern `uid`      -> `id` (string, kept stable across saves)
 *   SillyTavern `key[]`    -> `keys[]`
 *   SillyTavern `comment`  -> `name`
 *   SillyTavern `disable`  -> `enabled` (inverted; `disable !== true`)
 *   `priority`             -> default 10 when missing
 */
import type { CharacterCard, LorebookData, LorebookEntryData } from '../sdk/mezzanine';

export type SortMode = 'order' | 'name' | 'recent';

export const SORT_MODES: SortMode[] = ['order', 'name', 'recent'];

export const DEFAULT_PRIORITY = 10;

export interface LorebookEntry {
  id: string;
  name: string;
  keys: string[];
  content: string;
  enabled: boolean;
  constant: boolean;
  priority: number;
}

/** Fields shared by every book, card-attached or standalone. */
interface BookBase {
  /**
   * The book's key everywhere in the addon (selection, folders, tags, book
   * meta, collapsed state): the card id for card books, the lorebook id for
   * standalone books.
   */
  cardId: string;
  /** The display name (the card's name, or the lorebook's name). */
  cardName: string;
  /** Entries in stored order. */
  entries: LorebookEntry[];
  /** True when there are in-memory edits not yet written to the host. */
  dirty: boolean;
  /** Bumped on every edit; a save only clears `dirty` if no edit landed while it ran. */
  rev: number;
}

/** One card's lorebook as the addon holds it in memory. */
export interface CardBook extends BookBase {
  source: 'card';
  kind: 'character' | 'world';
  /** The full card as returned by `cards.get` — the base for read-modify-write saves. */
  card: CharacterCard;
  /** Whether the stored `entries` was an array or an object map; preserved on save. */
  entriesShape: 'array' | 'map';
}

/** A standalone lorebook (`mz.lorebooks.*`) as the addon holds it in memory. */
export interface LorebookBook extends BookBase {
  source: 'lorebook';
  kind: 'lorebook';
  /** The last saved lorebook data — the base for read-modify-write saves. */
  book: LorebookData;
}

export type Book = CardBook | LorebookBook;

type RawEntry = Record<string, unknown>;

/**
 * World cards returned by `cards.get` embed their NPCs and locations in
 * `character_book.entries` as generated entries (`extensions.foliorp.generated`
 * = 'npc' | 'location'). They are projections of the card's NPC/location lists
 * (managed by the host, e.g. via `cards.images`), not user lorebook entries:
 * the import parser skips them on save, so edits to them would silently vanish.
 * They are filtered out when reading a book.
 */
export function isGeneratedEntry(raw: RawEntry): boolean {
  const extensions = raw.extensions as Record<string, unknown> | undefined;
  const foliorp = extensions?.foliorp as Record<string, unknown> | undefined;
  return foliorp?.generated === 'npc' || foliorp?.generated === 'location';
}

export function newEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v)).filter((v) => v.length > 0);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

/** Normalize one raw entry (CCv3 shape or a SillyTavern-imported shape) to LorebookEntry. */
export function normalizeEntry(raw: RawEntry): LorebookEntry {
  const enabled =
    raw.enabled !== undefined
      ? raw.enabled === true
      : raw.disable !== undefined
        ? raw.disable !== true
        : true;
  return {
    id: raw.id !== undefined ? String(raw.id) : raw.uid !== undefined ? String(raw.uid) : newEntryId(),
    name: asString(raw.name) || asString(raw.comment),
    keys: asStringArray(raw.keys !== undefined ? raw.keys : raw.key),
    content: asString(raw.content),
    enabled,
    constant: raw.constant === true,
    priority: asNumber(raw.priority, DEFAULT_PRIORITY),
  };
}

/** Read a card's lorebook entries, preserving whether `entries` was an array or a map. */
export function readBookEntries(
  card: CharacterCard
): { entries: LorebookEntry[]; shape: 'array' | 'map' } {
  const data = card.data as Record<string, unknown> | undefined;
  const book = data?.character_book as { entries?: unknown } | undefined;
  const raw = book?.entries;
  const items = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.values(raw as Record<string, RawEntry>)
      : [];
  const entries = items
    .filter((e) => !isGeneratedEntry(e as RawEntry))
    .map((e) => normalizeEntry(e as RawEntry));
  if (Array.isArray(raw)) return { entries, shape: 'array' };
  if (raw && typeof raw === 'object') return { entries, shape: 'map' };
  return { entries: [], shape: 'array' };
}

/**
 * Serialize one entry to exactly the fields Mezzanine keeps: { id, name,
 * keys, content, enabled, priority, constant } — the card parser's kept
 * fields and the standalone lorebook entry shape are the same.
 */
export function serializeEntry(entry: LorebookEntry): LorebookEntryData {
  return {
    id: entry.id,
    name: entry.name,
    keys: entry.keys,
    content: entry.content,
    enabled: entry.enabled,
    constant: entry.constant,
    priority: entry.priority,
  };
}

/**
 * Return a copy of the card with its lorebook entries replaced. Other
 * `character_book` fields (and the rest of the card) are preserved so the
 * read-modify-write round trip does not destroy them.
 */
export function writeBookEntries(
  card: CharacterCard,
  entries: LorebookEntry[],
  shape: 'array' | 'map'
): CharacterCard {
  const clone = JSON.parse(JSON.stringify(card)) as CharacterCard;
  const data = clone.data as Record<string, unknown>;
  const hasBook =
    !!data.character_book && typeof data.character_book === 'object';
  const existing = (hasBook ? data.character_book : {}) as Record<string, unknown>;
  const serialized = entries.map(serializeEntry);
  data.character_book = {
    // A card without a lorebook gets one on first save, named like the host's
    // own card export does.
    ...(hasBook ? existing : { name: `${asString(data.name) || 'Card'} Lorebook` }),
    entries:
      shape === 'map'
        ? Object.fromEntries(serialized.map((e) => [String(e.id), e]))
        : serialized,
  };
  return clone;
}

/**
 * Mirror of what Mezzanine's card parser does with entries on `cards.save`:
 * entries with no content and no keys are discarded, and an empty name falls
 * back to the first key (or 'Lore Entry'). Returns the entries that survive
 * (names defaulted) plus how many were dropped, so the UI can stay consistent
 * with what the host actually stored.
 */
export function sanitizeEntriesForSave(
  entries: LorebookEntry[]
): { entries: LorebookEntry[]; dropped: number } {
  const kept: LorebookEntry[] = [];
  let dropped = 0;
  for (const entry of entries) {
    if (!entry.content && entry.keys.length === 0) {
      dropped += 1;
      continue;
    }
    kept.push({ ...entry, name: entry.name || entry.keys[0] || 'Lore Entry' });
  }
  return { entries: kept, dropped };
}

/** Parse the editor's comma-separated keys input. */
export function parseKeysInput(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function formatKeys(keys: string[]): string {
  return keys.join(', ');
}

/** The label shown for an entry in lists: name, else first key, else placeholder. */
export function entryTitle(entry: LorebookEntry): string {
  return entry.name.trim() || entry.keys[0] || '(untitled)';
}

/**
 * Sort entries for display. `order` keeps the stored array order (the order
 * that is written back on save); `name` is alphabetical; `recent` puts the
 * most recently edited entries first (timestamps from `updatedAt`, entries
 * never edited keep their stored relative order at the end).
 */
export function sortEntries(
  entries: LorebookEntry[],
  mode: SortMode,
  updatedAt: Record<string, number>
): LorebookEntry[] {
  if (mode === 'order') return entries;
  if (mode === 'name') {
    // Sort by the display title (name, else first key) so untitled entries
    // sort where they appear in the list, not as empty strings first.
    return [...entries].sort(
      (a, b) => entryTitle(a).localeCompare(entryTitle(b)) || a.id.localeCompare(b.id)
    );
  }
  return [...entries].sort((a, b) => {
    const ta = updatedAt[a.id];
    const tb = updatedAt[b.id];
    if (ta === undefined && tb === undefined) return 0; // stable: keep stored order
    if (ta === undefined) return 1;
    if (tb === undefined) return -1;
    return tb - ta;
  });
}
