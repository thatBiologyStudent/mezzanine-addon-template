/**
 * The World Info Drawer app: state, host wiring and rendering orchestration.
 *
 * Port of the SillyTavern "World Info Drawer" extension (LenAnderson /
 * Lazuli) to a Mezzanine addon. A book is either a card's lorebook (read via
 * `mz.cards.list`/`cards.get`, written via `mz.cards.save`) or a standalone
 * lorebook (`mz.lorebooks.*`); both share one entry shape and one book
 * browser.
 */
import type { Mezzanine } from '../sdk/mezzanine';
import { button, inputElement, tabs } from '../ui/components';
import {
  DEFAULT_PRIORITY,
  SORT_MODES,
  newEntryId,
  sanitizeEntriesForSave,
  sortEntries,
  type Book,
  type LorebookEntry,
  type SortMode,
} from './model';
import * as host from './host';
import {
  DEFAULT_UI_PREFS,
  loadBookMeta,
  loadFolders,
  loadTags,
  loadUiPrefs,
  saveBookMeta,
  saveFolders,
  saveTags,
  saveUiPrefs,
  type AppView,
  type BookMetaState,
  type FoldersState,
  type TagsState,
  type UiPrefs,
} from './store';
import { chooseDialog, confirmDialog, promptDialog, showDialog } from './dialog';
import { initSplitter } from './splitter';
import { renderBookList } from './views/books';
import { renderEditor } from './views/editor';
import { renderManager } from './views/manager';
import { openFolderManager } from './views/folders';
import { openTagManager } from './views/tags';

export interface EntryRef {
  cardId: string;
  entryId: string;
}

export function entryKey(ref: EntryRef): string {
  return `${ref.cardId}::${ref.entryId}`;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class App {
  readonly mz: Mezzanine;
  readonly root: HTMLElement;

  books: Book[] = [];
  booksById = new Map<string, Book>();

  ui: UiPrefs = { ...DEFAULT_UI_PREFS, collapsedBooks: [], tagFilter: [] };
  folders: FoldersState = { folders: [], assignment: {} };
  tags: TagsState = { definitions: [], assignments: {} };
  bookMeta: BookMetaState = {};
  settings: { globalSort: SortMode; confirmBeforeDelete: boolean } = {
    globalSort: 'order',
    confirmBeforeDelete: true,
  };

  /** Entry opened in the editor. */
  selectedEntryKey: string | null = null;
  /** Multi-selection (ctrl/shift click), keyed by entryKey. */
  selection = new Map<string, EntryRef>();
  lastClicked: EntryRef | null = null;
  loading = false;

  // DOM handles (built in start()).
  bookListEl!: HTMLElement;
  editorEl!: HTMLElement;
  managerEl!: HTMLElement;
  selectionBarEl!: HTMLElement;
  tagFilterEl!: HTMLElement;
  searchInput!: HTMLInputElement;
  collapseAllBtn!: HTMLButtonElement;
  bookPanelEl!: HTMLElement;
  private tabsApi!: { root: HTMLElement; setActive: (id: string) => void };

  private uiSaveTimer: number | undefined;
  private metaSaveTimer: number | undefined;

  constructor(mz: Mezzanine, root: HTMLElement) {
    this.mz = mz;
    this.root = root;
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  async start(): Promise<void> {
    this.buildLayout();
    const [ui, folders, tags, bookMeta] = await Promise.all([
      loadUiPrefs(this.mz),
      loadFolders(this.mz),
      loadTags(this.mz),
      loadBookMeta(this.mz),
    ]);
    this.ui = ui;
    this.folders = folders;
    this.tags = tags;
    this.bookMeta = bookMeta;
    this.applySplitterWidth();
    this.tabsApi.setActive(this.ui.view);

    await this.reloadSettings();
    this.mz.settings.onChange(() => {
      void this.reloadSettings().then(() => this.render());
    });

    await this.refresh();

    // Card-action launch: jump straight into that card's book.
    const ctx = await this.mz.context();
    if (ctx?.action === 'cardAction') {
      const book = this.booksById.get(ctx.cardId);
      if (book) {
        this.ui.collapsedBooks = this.ui.collapsedBooks.filter((id) => id !== ctx.cardId);
        this.ui.selectedBookId = ctx.cardId;
        this.persistUi();
        this.render();
        this.bookListEl
          .querySelector(`[data-card-id="${ctx.cardId}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      } else {
        void this.mz.ui.toast({
          type: 'warning',
          title: 'No lorebook entries on that card',
          description: 'The card action opened, but this card has no lorebook entries to edit.',
        });
      }
    } else if (this.ui.selectedBookId && this.booksById.has(this.ui.selectedBookId)) {
      // Restore the previously selected book as expanded.
      this.ui.collapsedBooks = this.ui.collapsedBooks.filter(
        (id) => id !== this.ui.selectedBookId
      );
      this.render();
    }

    // App addons are not resident: re-read when the view regains focus, but
    // only when nothing is unsaved and the editor does not hold focus (a
    // re-render would steal the cursor out of an input).
    window.addEventListener('focus', () => {
      const active = document.activeElement;
      const editorFocused = !!active && this.editorEl.contains(active);
      if (!this.loading && !editorFocused && !this.books.some((b) => b.dirty)) {
        void this.refresh();
      }
    });

    document.addEventListener('keydown', (event) => this.onKeyDown(event));
  }

  private buildLayout(): void {
    this.root.className = 'mz-base wid-app';

    const header = document.createElement('header');
    header.className = 'wid-header';
    const title = document.createElement('h1');
    title.textContent = 'World Info Drawer';
    header.append(title);
    if (this.mz.isStandalone) {
      const badge = document.createElement('span');
      badge.className = 'wid-badge';
      badge.textContent = 'standalone — mock host';
      header.append(badge);
    }
    const spacer = document.createElement('span');
    spacer.className = 'wid-spacer';
    header.append(spacer);
    header.append(
      button('Refresh', {
        variant: 'secondary',
        onClick: () => void this.refresh(),
      }),
      button('Done', {
        onClick: () => void this.done(),
      })
    );

    const toolbar = document.createElement('div');
    toolbar.className = 'wid-toolbar';
    this.searchInput = inputElement(document.createElement('input'));
    this.searchInput.type = 'search';
    this.searchInput.placeholder = 'Search books and entries…';
    this.searchInput.classList.add('wid-search');
    this.searchInput.addEventListener('input', () => this.renderBookListOnly());
    toolbar.append(this.searchInput);
    this.collapseAllBtn = button('Collapse all', {
      variant: 'secondary',
      onClick: () => this.toggleCollapseAll(),
    });
    toolbar.append(
      this.collapseAllBtn,
      button('New world card', {
        variant: 'secondary',
        onClick: () => void this.createWorldCard(),
      }),
      button('New lorebook', {
        variant: 'secondary',
        onClick: () => void this.createLorebook(),
      }),
      button('Folders…', {
        variant: 'secondary',
        onClick: () => openFolderManager(this),
      }),
      button('Tags…', {
        variant: 'secondary',
        onClick: () => openTagManager(this),
      })
    );

    this.tabsApi = tabs(
      [
        { id: 'books', label: 'Books' },
        { id: 'manager', label: 'Entry manager' },
      ],
      {
        active: this.ui.view,
        onChange: (id) => this.setView(id as AppView),
      }
    );
    this.tabsApi.root.classList.add('wid-tabs');

    this.tagFilterEl = document.createElement('div');
    this.tagFilterEl.className = 'wid-tag-filter';

    const main = document.createElement('main');
    main.className = 'wid-main';
    this.bookPanelEl = document.createElement('section');
    this.bookPanelEl.className = 'wid-book-panel';
    this.bookListEl = document.createElement('div');
    this.bookListEl.className = 'wid-book-list';
    this.selectionBarEl = document.createElement('div');
    this.selectionBarEl.className = 'wid-selection-bar';
    this.bookPanelEl.append(this.bookListEl, this.selectionBarEl);
    const splitter = document.createElement('div');
    splitter.className = 'wid-splitter';
    splitter.setAttribute('role', 'separator');
    splitter.setAttribute('aria-orientation', 'vertical');
    this.editorEl = document.createElement('section');
    this.editorEl.className = 'wid-editor-panel';
    this.managerEl = document.createElement('section');
    this.managerEl.className = 'wid-manager-panel';
    main.append(this.bookPanelEl, splitter, this.editorEl, this.managerEl);

    this.root.append(header, toolbar, this.tabsApi.root, this.tagFilterEl, main);

    initSplitter({
      handle: splitter,
      panel: this.bookPanelEl,
      onResize: (width) => this.root.style.setProperty('--wid-book-width', `${width}px`),
      onCommit: (width) => {
        this.ui.splitter = Math.round(width);
        this.persistUi();
      },
    });

    void this.mz.ui.setTitle('World Info Drawer');
  }

  private applySplitterWidth(): void {
    const width = this.ui.splitter > 0 ? this.ui.splitter : 320;
    this.root.style.setProperty('--wid-book-width', `${width}px`);
  }

  // -------------------------------------------------------------------------
  // Settings and persistence
  // -------------------------------------------------------------------------

  private async reloadSettings(): Promise<void> {
    try {
      const values = await this.mz.settings.get();
      const globalSort = values.globalSort;
      this.settings.globalSort =
        typeof globalSort === 'string' && SORT_MODES.includes(globalSort as SortMode)
          ? (globalSort as SortMode)
          : 'order';
      this.settings.confirmBeforeDelete =
        typeof values.confirmBeforeDelete === 'boolean' ? values.confirmBeforeDelete : true;
    } catch {
      // Keep defaults (the mock host returns {}).
    }
  }

  persistUi(): void {
    window.clearTimeout(this.uiSaveTimer);
    this.uiSaveTimer = window.setTimeout(() => {
      void saveUiPrefs(this.mz, this.ui);
    }, 300);
  }

  private persistBookMeta(): void {
    // Debounced: entry edits fire on every keystroke.
    window.clearTimeout(this.metaSaveTimer);
    this.metaSaveTimer = window.setTimeout(() => {
      void saveBookMeta(this.mz, this.bookMeta);
    }, 500);
  }

  private persistFolders(): void {
    void saveFolders(this.mz, this.folders);
  }

  private persistTags(): void {
    void saveTags(this.mz, this.tags);
  }

  // -------------------------------------------------------------------------
  // Toasts
  // -------------------------------------------------------------------------

  toast(type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string): void {
    void this.mz.ui.toast({ type, title, ...(description ? { description } : {}) });
  }

  // -------------------------------------------------------------------------
  // Books: loading, saving, dirty tracking
  // -------------------------------------------------------------------------

  async refresh(): Promise<void> {
    if (this.loading) return;
    if (!(await this.guardDirty())) return;
    this.loading = true;
    try {
      const books = await host.loadBooks(this.mz);
      this.books = books;
      this.booksById = new Map(books.map((b) => [b.cardId, b]));
      // Drop references to books/entries that no longer exist.
      if (this.ui.selectedBookId && !this.booksById.has(this.ui.selectedBookId)) {
        this.ui.selectedBookId = null;
      }
      for (const key of [...this.selection.keys()]) {
        const ref = this.selection.get(key);
        if (!ref || !this.entryExists(ref)) this.selection.delete(key);
      }
      if (this.selectedEntryKey) {
        const ref = this.refFromKey(this.selectedEntryKey);
        if (!ref || !this.entryExists(ref)) this.selectedEntryKey = null;
      }
      this.render();
    } catch (err) {
      this.toast('error', 'Could not load books', errorMessage(err));
    } finally {
      this.loading = false;
    }
  }

  markDirty(book: Book): void {
    book.rev += 1;
    book.dirty = true;
  }

  /** Mark an entry edit: dirty flag + "recently updated" timestamp. */
  touchEntry(book: Book, entryId: string): void {
    this.markDirty(book);
    const meta = (this.bookMeta[book.cardId] ??= {});
    const updated = (meta.entryUpdated ??= {});
    updated[entryId] = Date.now();
    this.persistBookMeta();
  }

  async saveBookWithToast(book: Book): Promise<boolean> {
    // Mirror the host parser before saving a card book: Mezzanine's card
    // parser discards entries with no content and no keys and defaults empty
    // names, so apply the same rules in memory to keep the UI consistent with
    // what is stored. Standalone lorebooks keep their entries as-is.
    const { entries, dropped } =
      book.source === 'card'
        ? sanitizeEntriesForSave(book.entries)
        : { entries: book.entries, dropped: 0 };
    book.entries = entries;
    if (dropped > 0) {
      this.toast(
        'info',
        `${dropped} empty entr${dropped === 1 ? 'y' : 'ies'} not saved`,
        'Mezzanine discards entries that have no keys and no content.'
      );
    }
    try {
      await host.saveBook(this.mz, book);
      if (book.dirty) {
        this.toast('info', `Saved "${book.cardName}"`, 'Newer edits are still unsaved.');
      } else {
        this.toast('success', `Saved "${book.cardName}"`);
      }
      this.render();
      return true;
    } catch (err) {
      this.toast('error', `Could not save "${book.cardName}"`, errorMessage(err));
      return false;
    }
  }

  /** Save every dirty book, one after another (the entry manager's "Save all"). */
  async saveAllDirty(): Promise<boolean> {
    const dirty = this.books.filter((b) => b.dirty);
    if (dirty.length === 0) {
      this.toast('info', 'Nothing to save');
      return true;
    }
    let ok = true;
    for (const book of dirty) {
      ok = (await this.saveBookWithToast(book)) && ok;
    }
    return ok;
  }

  /** Unsaved-changes guard for actions that would drop in-memory edits. */
  async guardDirty(): Promise<boolean> {
    const dirty = this.books.filter((b) => b.dirty);
    if (dirty.length === 0) return true;
    const names = dirty.map((b) => `"${b.cardName}"`).join(', ');
    const choice = await showDialog({
      title: 'Unsaved changes',
      message: `${dirty.length} book(s) have unsaved changes: ${names}.`,
      actions: [
        { label: 'Save all & continue', value: 'save' },
        { label: 'Discard all', value: 'discard', variant: 'danger' },
        { label: 'Cancel', value: 'cancel', variant: 'ghost' },
      ],
    });
    if (choice === 'save') {
      let ok = true;
      for (const book of dirty) {
        ok = (await this.saveBookWithToast(book)) && ok;
      }
      return ok;
    }
    if (choice === 'discard') {
      for (const book of dirty) host.reloadBookEntries(book);
      this.render();
      return true;
    }
    return false;
  }

  async done(): Promise<void> {
    if (!(await this.guardDirty())) return;
    // Only card books have a card id to hand back; standalone lorebooks do not.
    const book = this.ui.selectedBookId ? this.booksById.get(this.ui.selectedBookId) : undefined;
    await this.mz.done(book?.source === 'card' ? { cardId: book.cardId } : undefined);
  }

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------

  isExpanded(book: Book): boolean {
    return !this.ui.collapsedBooks.includes(book.cardId);
  }

  effectiveSort(book: Book): SortMode {
    return this.bookMeta[book.cardId]?.sort ?? this.settings.globalSort;
  }

  /** Entries of a book after the tag filter and the effective sort. */
  visibleEntries(book: Book): LorebookEntry[] {
    const filter = this.ui.tagFilter;
    let entries = book.entries;
    if (filter.length > 0) {
      const assigned = this.tags.assignments[book.cardId] ?? {};
      entries = entries.filter((e) =>
        (assigned[e.id] ?? []).some((tagId) => filter.includes(tagId))
      );
    }
    return sortEntries(entries, this.effectiveSort(book), this.bookMeta[book.cardId]?.entryUpdated ?? {});
  }

  entryTags(book: Book, entryId: string): string[] {
    return this.tags.assignments[book.cardId]?.[entryId] ?? [];
  }

  entryExists(ref: EntryRef): boolean {
    const book = this.booksById.get(ref.cardId);
    return !!book && book.entries.some((e) => e.id === ref.entryId);
  }

  refFromKey(key: string): EntryRef | null {
    const sep = key.indexOf('::');
    if (sep < 0) return null;
    return { cardId: key.slice(0, sep), entryId: key.slice(sep + 2) };
  }

  selectedRef(): EntryRef | null {
    return this.selectedEntryKey ? this.refFromKey(this.selectedEntryKey) : null;
  }

  // -------------------------------------------------------------------------
  // Entry actions
  // -------------------------------------------------------------------------

  openEntry(ref: EntryRef): void {
    this.selectedEntryKey = entryKey(ref);
    this.selection.clear();
    this.lastClicked = ref;
    this.ui.selectedBookId = ref.cardId;
    this.persistUi();
    this.render();
  }

  closeEditor(): void {
    this.selectedEntryKey = null;
    this.render();
  }

  toggleSelection(ref: EntryRef): void {
    const key = entryKey(ref);
    if (this.selection.has(key)) this.selection.delete(key);
    else this.selection.set(key, ref);
    this.lastClicked = ref;
    this.renderBookListOnly();
  }

  rangeSelect(ref: EntryRef): void {
    const last = this.lastClicked;
    if (last && last.cardId === ref.cardId) {
      const book = this.booksById.get(ref.cardId);
      if (book) {
        const visible = this.visibleEntries(book);
        const from = visible.findIndex((e) => e.id === last.entryId);
        const to = visible.findIndex((e) => e.id === ref.entryId);
        if (from >= 0 && to >= 0) {
          const [a, b] = from <= to ? [from, to] : [to, from];
          for (let i = a; i <= b; i++) {
            const entryRef = { cardId: ref.cardId, entryId: visible[i].id };
            this.selection.set(entryKey(entryRef), entryRef);
          }
          this.lastClicked = ref;
          this.renderBookListOnly();
          return;
        }
      }
    }
    this.toggleSelection(ref);
  }

  clearSelection(): void {
    this.selection.clear();
    this.renderBookListOnly();
  }

  toggleBook(book: Book): void {
    if (this.isExpanded(book)) {
      this.ui.collapsedBooks.push(book.cardId);
    } else {
      this.ui.collapsedBooks = this.ui.collapsedBooks.filter((id) => id !== book.cardId);
      this.ui.selectedBookId = book.cardId;
    }
    this.persistUi();
    this.renderBookListOnly();
  }

  toggleCollapseAll(): void {
    const allCollapsed = this.books.every((b) => !this.isExpanded(b));
    this.ui.collapsedBooks = allCollapsed ? [] : this.books.map((b) => b.cardId);
    this.persistUi();
    this.render();
  }

  addEntry(book: Book): void {
    const entry: LorebookEntry = {
      id: newEntryId(),
      name: '',
      keys: [],
      content: '',
      enabled: true,
      constant: false,
      priority: DEFAULT_PRIORITY,
    };
    book.entries.push(entry);
    this.touchEntry(book, entry.id);
    this.openEntry({ cardId: book.cardId, entryId: entry.id });
  }

  setEntryEnabled(book: Book, entryId: string, enabled: boolean): void {
    const entry = book.entries.find((e) => e.id === entryId);
    if (!entry) return;
    entry.enabled = enabled;
    this.touchEntry(book, entryId);
    this.renderBookListOnly();
  }

  moveEntry(book: Book, entryId: string, direction: -1 | 1): void {
    if (this.effectiveSort(book) !== 'order') return;
    const index = book.entries.findIndex((e) => e.id === entryId);
    const swap = index + direction;
    if (index < 0 || swap < 0 || swap >= book.entries.length) return;
    const [entry] = book.entries.splice(index, 1);
    book.entries.splice(swap, 0, entry);
    this.touchEntry(book, entryId);
    this.renderBookListOnly();
  }

  fillEmptyTitles(book: Book): void {
    let count = 0;
    for (const entry of book.entries) {
      if (!entry.name.trim()) {
        entry.name = entry.keys[0] ?? 'Untitled';
        this.touchEntry(book, entry.id);
        count += 1;
      }
    }
    if (count > 0) {
      this.toast('success', `Filled ${count} empty title(s) in "${book.cardName}"`);
      this.render();
    } else {
      this.toast('info', `No empty titles in "${book.cardName}"`);
    }
  }

  async deleteEntries(refs: EntryRef[]): Promise<void> {
    if (refs.length === 0) return;
    if (this.settings.confirmBeforeDelete) {
      const ok = await confirmDialog(
        'Delete entries',
        `Delete ${refs.length} selected entr${refs.length === 1 ? 'y' : 'ies'}? This needs a Save to be permanent.`,
        'Delete'
      );
      if (!ok) return;
    }
    const byBook = new Map<string, EntryRef[]>();
    for (const ref of refs) {
      const list = byBook.get(ref.cardId) ?? [];
      list.push(ref);
      byBook.set(ref.cardId, list);
    }
    for (const [cardId, bookRefs] of byBook) {
      const book = this.booksById.get(cardId);
      if (!book) continue;
      const ids = new Set(bookRefs.map((r) => r.entryId));
      book.entries = book.entries.filter((e) => !ids.has(e.id));
      this.markDirty(book);
      const meta = this.bookMeta[cardId];
      if (meta?.entryUpdated) {
        for (const id of ids) delete meta.entryUpdated[id];
        this.persistBookMeta();
      }
      for (const id of ids) {
        this.selection.delete(entryKey({ cardId, entryId: id }));
      }
    }
    if (this.selectedEntryKey) {
      const ref = this.refFromKey(this.selectedEntryKey);
      if (!ref || !this.entryExists(ref)) this.selectedEntryKey = null;
    }
    this.toast('info', `Deleted ${refs.length} entr${refs.length === 1 ? 'y' : 'ies'}`, 'Unsaved changes — press Save on each book.');
    this.render();
  }

  async moveOrCopySelected(targetCardId: string, mode: 'move' | 'copy'): Promise<void> {
    const target = this.booksById.get(targetCardId);
    if (!target || this.selection.size === 0) return;
    const bySource = new Map<string, EntryRef[]>();
    for (const ref of this.selection.values()) {
      const list = bySource.get(ref.cardId) ?? [];
      list.push(ref);
      bySource.set(ref.cardId, list);
    }
    for (const [cardId, sourceRefs] of bySource) {
      const source = this.booksById.get(cardId);
      if (!source) continue;
      const ids = new Set(sourceRefs.map((r) => r.entryId));
      const moving = source.entries.filter((e) => ids.has(e.id));
      if (mode === 'move') {
        if (cardId === targetCardId) continue; // moving within one book is a no-op
        source.entries = source.entries.filter((e) => !ids.has(e.id));
        target.entries.push(...moving);
        this.markDirty(source);
        // Carry "recently updated" timestamps along with the moved entries.
        const srcUpdated = this.bookMeta[cardId]?.entryUpdated;
        if (srcUpdated) {
          const targetMeta = (this.bookMeta[targetCardId] ??= {});
          const tgtUpdated = (targetMeta.entryUpdated ??= {});
          for (const entry of moving) {
            const t = srcUpdated[entry.id];
            if (t !== undefined) {
              tgtUpdated[entry.id] = t;
              delete srcUpdated[entry.id];
            }
          }
          this.persistBookMeta();
        }
      } else {
        target.entries.push(...moving.map((e) => ({ ...e, id: newEntryId() })));
        this.markDirty(target);
      }
    }
    this.selection.clear();
    if (this.selectedEntryKey) {
      const ref = this.refFromKey(this.selectedEntryKey);
      if (!ref || !this.entryExists(ref)) this.selectedEntryKey = null;
    }
    this.toast(
      'info',
      mode === 'move' ? 'Moved selected entries' : 'Copied selected entries',
      'Unsaved changes — press Save on each affected book.'
    );
    this.render();
  }

  /** Ask which book to move/copy the current selection to. */
  async askMoveCopy(mode: 'move' | 'copy'): Promise<void> {
    if (this.selection.size === 0) return;
    const options = this.books.map((b) => ({
      value: b.cardId,
      label: b.cardName,
      hint: `${b.entries.length} entries${b.source === 'lorebook' ? ' · standalone' : ''}${b.cardId === this.ui.selectedBookId ? ' (current)' : ''}`,
    }));
    const target = await chooseDialog(
      mode === 'move' ? 'Move entries to…' : 'Copy entries to…',
      `${this.selection.size} selected entr${this.selection.size === 1 ? 'y' : 'ies'}. Choose a destination book.`,
      options
    );
    if (target) await this.moveOrCopySelected(target, mode);
  }

  setSortOverride(book: Book, mode: SortMode | null): void {
    const meta = (this.bookMeta[book.cardId] ??= {});
    meta.sort = mode;
    this.persistBookMeta();
    this.renderBookListOnly();
  }

  // -------------------------------------------------------------------------
  // Folders
  // -------------------------------------------------------------------------

  async createFolder(): Promise<void> {
    const name = await promptDialog('New folder', 'Folder name');
    if (!name) return;
    this.folders.folders.push({ id: newEntryId(), name, collapsed: false });
    this.persistFolders();
    this.renderBookListOnly();
  }

  async renameFolder(folderId: string): Promise<void> {
    const folder = this.folders.folders.find((f) => f.id === folderId);
    if (!folder) return;
    const name = await promptDialog('Rename folder', 'Folder name', folder.name);
    if (!name) return;
    folder.name = name;
    this.persistFolders();
    this.renderBookListOnly();
  }

  async deleteFolder(folderId: string): Promise<void> {
    const folder = this.folders.folders.find((f) => f.id === folderId);
    if (!folder) return;
    const ok = await confirmDialog(
      'Delete folder',
      `Delete folder "${folder.name}"? Books in it become ungrouped.`,
      'Delete'
    );
    if (!ok) return;
    this.folders.folders = this.folders.folders.filter((f) => f.id !== folderId);
    for (const [cardId, assigned] of Object.entries(this.folders.assignment)) {
      if (assigned === folderId) delete this.folders.assignment[cardId];
    }
    if (this.ui.managerScope === `folder:${folderId}`) {
      this.ui.managerScope = 'all';
    }
    this.persistFolders();
    this.renderBookListOnly();
  }

  toggleFolderCollapsed(folderId: string): void {
    const folder = this.folders.folders.find((f) => f.id === folderId);
    if (!folder) return;
    folder.collapsed = !folder.collapsed;
    this.persistFolders();
    this.renderBookListOnly();
  }

  assignFolder(cardId: string, folderId: string | null): void {
    if (folderId) this.folders.assignment[cardId] = folderId;
    else delete this.folders.assignment[cardId];
    this.persistFolders();
    this.renderBookListOnly();
  }

  async exportFolders(): Promise<void> {
    const folderNameById = new Map(this.folders.folders.map((f) => [f.id, f.name]));
    const assignment: Record<string, string> = {};
    for (const [cardId, folderId] of Object.entries(this.folders.assignment)) {
      const name = folderNameById.get(folderId);
      if (name) assignment[cardId] = name;
    }
    const data = {
      kind: 'wid-folder-set',
      version: 1,
      folders: this.folders.folders.map((f) => ({ name: f.name })),
      assignment,
    };
    const { saved } = await this.mz.files.save({
      name: 'wid-folders.json',
      text: JSON.stringify(data, null, 2),
    });
    this.toast(saved ? 'success' : 'info', saved ? 'Folder set exported' : 'Export cancelled');
  }

  async importFolders(): Promise<void> {
    const file = await this.mz.files.open({ accept: ['.json'], as: 'text' });
    if (!file?.text) return;
    let data: unknown;
    try {
      data = JSON.parse(file.text);
    } catch {
      this.toast('error', 'Import failed', 'The file is not valid JSON.');
      return;
    }
    const parsed = data as {
      kind?: unknown;
      folders?: { name?: unknown }[];
      assignment?: Record<string, unknown>;
    };
    if (parsed.kind !== 'wid-folder-set' || !Array.isArray(parsed.folders)) {
      this.toast('error', 'Import failed', 'Not a World Info Drawer folder set file.');
      return;
    }
    let created = 0;
    const ensureFolder = (name: string): string => {
      const existing = this.folders.folders.find((f) => f.name === name);
      if (existing) return existing.id;
      const folder = { id: newEntryId(), name, collapsed: false };
      this.folders.folders.push(folder);
      created += 1;
      return folder.id;
    };
    for (const folder of parsed.folders) {
      if (typeof folder?.name === 'string' && folder.name.trim()) {
        ensureFolder(folder.name.trim());
      }
    }
    let assigned = 0;
    for (const [cardId, folderName] of Object.entries(parsed.assignment ?? {})) {
      if (typeof folderName === 'string' && folderName.trim()) {
        this.folders.assignment[cardId] = ensureFolder(folderName.trim());
        assigned += 1;
      }
    }
    this.persistFolders();
    this.renderBookListOnly();
    this.toast('success', 'Folder set imported', `${created} folder(s) created, ${assigned} book(s) assigned.`);
  }

  // -------------------------------------------------------------------------
  // Tags
  // -------------------------------------------------------------------------

  async createTag(): Promise<void> {
    const name = await promptDialog('New tag', 'Tag name');
    if (!name) return;
    const colors = ['#d99b3e', '#c83e4d', '#4d8fd9', '#4da66b', '#9b6bd9', '#d97b3e', '#3eb8a0', '#c84d8f'];
    this.tags.definitions.push({
      id: newEntryId(),
      name,
      color: colors[this.tags.definitions.length % colors.length],
    });
    this.persistTags();
    this.render();
  }

  async renameTag(tagId: string): Promise<void> {
    const tag = this.tags.definitions.find((t) => t.id === tagId);
    if (!tag) return;
    const name = await promptDialog('Rename tag', 'Tag name', tag.name);
    if (!name) return;
    tag.name = name;
    this.persistTags();
    this.render();
  }

  async deleteTag(tagId: string): Promise<void> {
    const tag = this.tags.definitions.find((t) => t.id === tagId);
    if (!tag) return;
    const ok = await confirmDialog('Delete tag', `Delete tag "${tag.name}" and remove it from all entries?`, 'Delete');
    if (!ok) return;
    this.tags.definitions = this.tags.definitions.filter((t) => t.id !== tagId);
    for (const bookAssignments of Object.values(this.tags.assignments)) {
      for (const [entryId, tagIds] of Object.entries(bookAssignments)) {
        const next = tagIds.filter((id) => id !== tagId);
        if (next.length > 0) bookAssignments[entryId] = next;
        else delete bookAssignments[entryId];
      }
    }
    this.ui.tagFilter = this.ui.tagFilter.filter((id) => id !== tagId);
    this.persistTags();
    this.persistUi();
    this.render();
  }

  toggleEntryTag(book: Book, entryId: string, tagId: string): void {
    const bookAssignments = (this.tags.assignments[book.cardId] ??= {});
    const current = bookAssignments[entryId] ?? [];
    const next = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId];
    if (next.length > 0) bookAssignments[entryId] = next;
    else delete bookAssignments[entryId];
    this.persistTags();
    this.render();
  }

  toggleTagFilter(tagId: string): void {
    this.ui.tagFilter = this.ui.tagFilter.includes(tagId)
      ? this.ui.tagFilter.filter((id) => id !== tagId)
      : [...this.ui.tagFilter, tagId];
    this.persistUi();
    this.render();
  }

  // -------------------------------------------------------------------------
  // Views
  // -------------------------------------------------------------------------

  setView(view: AppView): void {
    this.ui.view = view;
    this.persistUi();
    this.render();
  }

  setManagerScope(scope: string): void {
    this.ui.managerScope = scope;
    this.persistUi();
    this.render();
  }

  /** The books the entry manager currently scopes to (stale scopes fall back to all). */
  managerScopeBooks(): Book[] {
    const scope = this.ui.managerScope;
    if (scope.startsWith('folder:')) {
      const folderId = scope.slice('folder:'.length);
      if (!this.folders.folders.some((f) => f.id === folderId)) return this.books;
      return this.books.filter((b) => this.folders.assignment[b.cardId] === folderId);
    }
    if (scope.startsWith('book:')) {
      const book = this.booksById.get(scope.slice('book:'.length));
      return book ? [book] : this.books;
    }
    return this.books;
  }

  // -------------------------------------------------------------------------
  // New world card
  // -------------------------------------------------------------------------

  /**
   * Create a fresh world card through `mz.cards.save` without an id (the
   * host's create path parses it like a JSON import; a world card is
   * distinguished by `data.extensions.foliorp.card_type === 'world'`), then
   * reload and open its empty book.
   */
  async createWorldCard(): Promise<void> {
    const name = await promptDialog('New world card', 'Card name');
    if (!name) return;
    if (!(await this.guardDirty())) return;
    try {
      const result = await this.mz.cards.save({
        card: {
          spec: 'chara_card_v3',
          spec_version: '3.0',
          data: {
            name,
            extensions: { foliorp: { card_type: 'world' } },
          },
        },
      });
      this.toast('success', `Created world card "${name}"`);
      await this.refresh();
      const book = this.booksById.get(result.id);
      if (book) {
        this.ui.collapsedBooks = this.ui.collapsedBooks.filter((id) => id !== result.id);
        this.ui.selectedBookId = result.id;
        this.persistUi();
        this.setView('books');
        this.bookListEl
          .querySelector(`[data-card-id="${result.id}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
    } catch (err) {
      this.toast('error', `Could not create "${name}"`, errorMessage(err));
    }
  }

  /**
   * Create a fresh standalone lorebook through `mz.lorebooks.save` without an
   * id, then reload and open its empty book.
   */
  async createLorebook(): Promise<void> {
    const name = await promptDialog('New lorebook', 'Lorebook name');
    if (!name) return;
    if (!(await this.guardDirty())) return;
    try {
      const result = await this.mz.lorebooks.save({
        book: { name, description: '', entries: [] },
      });
      this.toast('success', `Created lorebook "${name}"`);
      await this.refresh();
      const book = this.booksById.get(result.id);
      if (book) {
        this.ui.collapsedBooks = this.ui.collapsedBooks.filter((id) => id !== result.id);
        this.ui.selectedBookId = result.id;
        this.persistUi();
        this.setView('books');
        this.bookListEl
          .querySelector(`[data-card-id="${result.id}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
    } catch (err) {
      this.toast('error', `Could not create "${name}"`, errorMessage(err));
    }
  }

  // -------------------------------------------------------------------------
  // Entry manager bulk actions (operate on the shared multi-selection)
  // -------------------------------------------------------------------------

  private forEachSelectedEntry(fn: (book: Book, entry: LorebookEntry) => void): void {
    for (const ref of this.selection.values()) {
      const book = this.booksById.get(ref.cardId);
      const entry = book?.entries.find((e) => e.id === ref.entryId);
      if (!book || !entry) continue;
      fn(book, entry);
      this.touchEntry(book, entry.id);
    }
  }

  setEnabledForSelection(enabled: boolean): void {
    const count = this.selection.size;
    this.forEachSelectedEntry((_book, entry) => {
      entry.enabled = enabled;
    });
    this.toast(
      'info',
      `${enabled ? 'Enabled' : 'Disabled'} ${count} entr${count === 1 ? 'y' : 'ies'}`,
      'Unsaved changes — use Save all.'
    );
    this.render();
  }

  setConstantForSelection(constant: boolean): void {
    const count = this.selection.size;
    this.forEachSelectedEntry((_book, entry) => {
      entry.constant = constant;
    });
    this.toast(
      'info',
      `Constant ${constant ? 'on' : 'off'} for ${count} entr${count === 1 ? 'y' : 'ies'}`,
      'Unsaved changes — use Save all.'
    );
    this.render();
  }

  async setPriorityForSelection(): Promise<void> {
    const raw = await promptDialog('Set priority', 'Priority for all selected entries', '10');
    if (raw === null) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      this.toast('error', 'Priority must be a number');
      return;
    }
    const count = this.selection.size;
    this.forEachSelectedEntry((_book, entry) => {
      entry.priority = value;
    });
    this.toast(
      'info',
      `Priority ${value} for ${count} entr${count === 1 ? 'y' : 'ies'}`,
      'Unsaved changes — use Save all.'
    );
    this.render();
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  render(): void {
    renderBookList(this);
    renderEditor(this);
    renderManager(this);
    this.root.classList.toggle('editing', this.selectedEntryKey !== null);
    this.root.classList.toggle('view-manager', this.ui.view === 'manager');
    this.tabsApi.setActive(this.ui.view);
    const allCollapsed = this.books.length > 0 && this.books.every((b) => !this.isExpanded(b));
    this.collapseAllBtn.textContent = allCollapsed ? 'Expand all' : 'Collapse all';
  }

  renderBookListOnly(): void {
    renderBookList(this);
  }

  // -------------------------------------------------------------------------
  // Keyboard
  // -------------------------------------------------------------------------

  private onKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const inField =
      !!target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      const book = this.ui.selectedBookId ? this.booksById.get(this.ui.selectedBookId) : undefined;
      if (book) void this.saveBookWithToast(book);
      return;
    }
    if (event.key === 'Delete' && !inField && this.selection.size > 0) {
      event.preventDefault();
      void this.deleteEntries([...this.selection.values()]);
    }
  }
}
