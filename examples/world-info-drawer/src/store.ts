/**
 * Addon-side persistence. Everything complex that Mezzanine cannot store on
 * the card itself lives in `mz.storage` (JSON, no permission needed):
 *
 *   wid.ui       — selected book, collapsed books, splitter size, tag filter
 *   wid.folders  — lorebook folders and book-to-folder assignment
 *   wid.tags     — entry tag definitions and per-entry tag assignment
 *   wid.bookMeta — per-book sort override and per-entry "recently updated" timestamps
 *
 * `localStorage` is NOT available in the sandboxed addon frame — it throws.
 */
import type { Mezzanine } from '../sdk/mezzanine';
import type { SortMode } from './model';

export type AppView = 'books' | 'manager';

export interface UiPrefs {
  selectedBookId: string | null;
  /** Ids of books whose entry list is collapsed. */
  collapsedBooks: string[];
  /** Book panel width in px; 0 means "use the default". */
  splitter: number;
  /** Active entry-tag filter (tag definition ids). */
  tagFilter: string[];
  /** Which main view is shown: the book browser or the entry manager table. */
  view: AppView;
  /** Entry manager scope: 'all', 'folder:<id>' or 'book:<cardId>'. */
  managerScope: string;
}

export const DEFAULT_UI_PREFS: UiPrefs = {
  selectedBookId: null,
  collapsedBooks: [],
  splitter: 0,
  tagFilter: [],
  view: 'books',
  managerScope: 'all',
};

export interface Folder {
  id: string;
  name: string;
  collapsed: boolean;
}

export interface FoldersState {
  folders: Folder[];
  /** Book key (card id or standalone lorebook id) -> folder id */
  assignment: Record<string, string>;
}

export const DEFAULT_FOLDERS: FoldersState = { folders: [], assignment: {} };

export interface TagDef {
  id: string;
  name: string;
  color: string;
}

export interface TagsState {
  definitions: TagDef[];
  /** Book key (card id or lorebook id) -> entryId -> tag ids */
  assignments: Record<string, Record<string, string[]>>;
}

export const DEFAULT_TAGS: TagsState = { definitions: [], assignments: {} };

export interface BookMeta {
  /** Per-book sort override; null/undefined means "inherit the global setting". */
  sort?: SortMode | null;
  /** entryId -> last edit timestamp (ms), for the "recent" sort. */
  entryUpdated?: Record<string, number>;
}

export type BookMetaState = Record<string, BookMeta>;

const UI_KEY = 'wid.ui';
const FOLDERS_KEY = 'wid.folders';
const TAGS_KEY = 'wid.tags';
const BOOK_META_KEY = 'wid.bookMeta';

async function loadJson<T>(mz: Mezzanine, key: string, fallback: T): Promise<T> {
  try {
    const value = await mz.storage.get(key);
    if (value === null || value === undefined) return fallback;
    return value as T;
  } catch {
    return fallback;
  }
}

async function saveJson(mz: Mezzanine, key: string, value: unknown): Promise<void> {
  try {
    await mz.storage.set(key, value);
  } catch (err) {
    console.warn(`[wid] storage.set(${key}) failed`, err);
  }
}

export function loadUiPrefs(mz: Mezzanine): Promise<UiPrefs> {
  return loadJson(mz, UI_KEY, DEFAULT_UI_PREFS).then((v) => ({
    ...DEFAULT_UI_PREFS,
    ...v,
    // Clone the arrays: the defaults are shared constants and the app mutates
    // these in place (push/filter would otherwise pollute the defaults).
    collapsedBooks: [...(v.collapsedBooks ?? [])],
    tagFilter: [...(v.tagFilter ?? [])],
    view: v.view === 'manager' ? 'manager' : 'books',
    managerScope: typeof v.managerScope === 'string' ? v.managerScope : 'all',
  }));
}

export function saveUiPrefs(mz: Mezzanine, ui: UiPrefs): Promise<void> {
  return saveJson(mz, UI_KEY, ui);
}

export function loadFolders(mz: Mezzanine): Promise<FoldersState> {
  return loadJson(mz, FOLDERS_KEY, DEFAULT_FOLDERS).then((v) => ({
    folders: (Array.isArray(v.folders) ? v.folders : []).map((f) => ({ ...f })),
    assignment: { ...(v.assignment ?? {}) },
  }));
}

export function saveFolders(mz: Mezzanine, folders: FoldersState): Promise<void> {
  return saveJson(mz, FOLDERS_KEY, folders);
}

export function loadTags(mz: Mezzanine): Promise<TagsState> {
  return loadJson(mz, TAGS_KEY, DEFAULT_TAGS).then((v) => ({
    definitions: (Array.isArray(v.definitions) ? v.definitions : []).map((t) => ({ ...t })),
    // Clone per card so in-place assignment updates never touch the defaults.
    assignments: Object.fromEntries(
      Object.entries(v.assignments ?? {}).map(([cardId, entryMap]) => [
        cardId,
        { ...(entryMap as Record<string, string[]>) },
      ])
    ),
  }));
}

export function saveTags(mz: Mezzanine, tags: TagsState): Promise<void> {
  return saveJson(mz, TAGS_KEY, tags);
}

export function loadBookMeta(mz: Mezzanine): Promise<BookMetaState> {
  return loadJson(mz, BOOK_META_KEY, {});
}

export function saveBookMeta(mz: Mezzanine, meta: BookMetaState): Promise<void> {
  return saveJson(mz, BOOK_META_KEY, meta);
}
