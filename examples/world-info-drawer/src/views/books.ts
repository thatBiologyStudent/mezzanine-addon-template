/**
 * The book browser: every card that has lorebook entries, optionally grouped
 * into folders, with search, per-book entry lists, multi-select and the
 * move/copy selection bar.
 */
import { button, inputElement } from '../../ui/components';
import { entryTitle, formatKeys, SORT_MODES, type Book, type LorebookEntry, type SortMode } from '../model';
import { entryKey, type App, type EntryRef } from '../app';
import { checkboxRow, chevronIcon, tagPill } from './dom';

function matches(book: Book, query: string): boolean {
  if (!query) return true;
  if (book.cardName.toLowerCase().includes(query)) return true;
  return book.entries.some(
    (e) =>
      e.name.toLowerCase().includes(query) ||
      e.keys.some((k) => k.toLowerCase().includes(query)) ||
      e.content.toLowerCase().includes(query)
  );
}

export function renderBookList(app: App): void {
  renderTagFilter(app);
  const list = app.bookListEl;
  list.textContent = '';
  const query = app.searchInput.value.trim().toLowerCase();
  const books = app.books.filter((b) => matches(b, query));

  if (books.length === 0) {
    const note = document.createElement('div');
    note.className = 'wid-note';
    note.style.padding = '16px 8px';
    note.textContent = app.books.length === 0
      ? 'No books found. Cards need a character_book with entries; standalone lorebooks come from mz.lorebooks.'
      : 'No books match your search.';
    list.append(note);
  } else if (app.folders.folders.length > 0) {
    const assigned = new Set<string>();
    for (const folder of app.folders.folders) {
      const folderBooks = books.filter((b) => app.folders.assignment[b.cardId] === folder.id);
      for (const b of folderBooks) assigned.add(b.cardId);
      list.append(folderHeader(app, folder.id, folder.name, folder.collapsed, folderBooks.length));
      if (!folder.collapsed) {
        for (const book of folderBooks) list.append(bookBlock(app, book));
      }
    }
    const ungrouped = books.filter((b) => !assigned.has(b.cardId));
    if (ungrouped.length > 0) {
      const label = document.createElement('div');
      label.className = 'wid-note';
      label.style.padding = '8px';
      label.textContent = 'Ungrouped';
      list.append(label);
      for (const book of ungrouped) list.append(bookBlock(app, book));
    }
  } else {
    for (const book of books) list.append(bookBlock(app, book));
  }

  renderSelectionBar(app);
}

function folderHeader(
  app: App,
  folderId: string,
  name: string,
  collapsed: boolean,
  count: number
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'folder-row';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'icon-btn';
  toggle.append(chevronIcon(!collapsed));
  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    app.toggleFolderCollapsed(folderId);
  });
  const label = document.createElement('span');
  label.textContent = `${name} (${count})`;
  row.append(toggle, label);
  row.addEventListener('click', () => app.toggleFolderCollapsed(folderId));
  return row;
}

function bookBlock(app: App, book: Book): DocumentFragment {
  const fragment = document.createDocumentFragment();
  fragment.append(bookRow(app, book));
  if (app.isExpanded(book)) fragment.append(entriesSection(app, book));
  return fragment;
}

function bookRow(app: App, book: Book): HTMLElement {
  const row = document.createElement('div');
  row.className = app.ui.selectedBookId === book.cardId ? 'book-row selected' : 'book-row';
  row.dataset.cardId = book.cardId;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'icon-btn';
  toggle.setAttribute('aria-label', app.isExpanded(book) ? 'Collapse book' : 'Expand book');
  toggle.append(chevronIcon(app.isExpanded(book)));
  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    app.toggleBook(book);
  });

  const main = document.createElement('div');
  main.className = 'book-main';
  const name = document.createElement('div');
  name.className = 'book-name';
  name.append(document.createTextNode(book.cardName));
  if (book.source === 'lorebook') {
    const badge = document.createElement('span');
    badge.className = 'wid-badge';
    badge.textContent = 'standalone';
    name.append(badge);
  }
  if (book.dirty) {
    const dot = document.createElement('span');
    dot.className = 'dirty-dot';
    dot.title = 'Unsaved changes';
    name.append(dot);
  }
  const meta = document.createElement('div');
  meta.className = 'book-meta';
  meta.textContent = `${book.kind} · ${book.entries.length} entr${book.entries.length === 1 ? 'y' : 'ies'}`;
  main.append(name, meta);

  row.append(toggle, main);

  if (app.folders.folders.length > 0) {
    const select = inputElement(document.createElement('select'));
    select.className = 'folder-select';
    select.setAttribute('aria-label', 'Folder');
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'No folder';
    select.append(none);
    for (const folder of app.folders.folders) {
      const option = document.createElement('option');
      option.value = folder.id;
      option.textContent = folder.name;
      select.append(option);
    }
    select.value = app.folders.assignment[book.cardId] ?? '';
    select.addEventListener('click', (event) => event.stopPropagation());
    select.addEventListener('change', () => {
      app.assignFolder(book.cardId, select.value || null);
    });
    row.append(select);
  }

  row.addEventListener('click', () => app.toggleBook(book));
  return row;
}

function entriesSection(app: App, book: Book): HTMLElement {
  const section = document.createElement('div');
  section.className = 'book-entries';

  const toolbar = document.createElement('div');
  toolbar.className = 'book-toolbar';
  toolbar.append(
    button('Add entry', {
      variant: 'secondary',
      onClick: () => app.addEntry(book),
    }),
    button('Fill empty titles', {
      variant: 'secondary',
      onClick: () => app.fillEmptyTitles(book),
    })
  );
  const save = button(book.dirty ? 'Save *' : 'Save', {
    variant: book.dirty ? 'primary' : 'secondary',
    onClick: () => void app.saveBookWithToast(book),
  });
  toolbar.append(save);

  const sortLabel = document.createElement('label');
  sortLabel.className = 'wid-note';
  sortLabel.textContent = 'Sort';
  const sortSelect = inputElement(document.createElement('select'));
  sortSelect.className = 'folder-select';
  sortSelect.setAttribute('aria-label', 'Entry sort');
  const inherit = document.createElement('option');
  inherit.value = 'inherit';
  inherit.textContent = `Global (${app.settings.globalSort})`;
  sortSelect.append(inherit);
  const labels: Record<SortMode, string> = {
    order: 'Book order',
    name: 'Name A-Z',
    recent: 'Recently updated',
  };
  for (const mode of SORT_MODES) {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = labels[mode];
    sortSelect.append(option);
  }
  sortSelect.value = app.bookMeta[book.cardId]?.sort ?? 'inherit';
  sortSelect.addEventListener('change', () => {
    app.setSortOverride(book, sortSelect.value === 'inherit' ? null : (sortSelect.value as SortMode));
  });
  toolbar.append(sortLabel, sortSelect);

  const visible = app.visibleEntries(book);
  if (visible.length !== book.entries.length) {
    const count = document.createElement('span');
    count.className = 'wid-note';
    count.textContent = `${visible.length}/${book.entries.length} shown`;
    toolbar.append(count);
  }
  section.append(toolbar);

  const entryList = document.createElement('div');
  entryList.className = 'entry-list';
  for (const entry of visible) entryList.append(entryRow(app, book, entry));
  if (visible.length === 0) {
    const note = document.createElement('div');
    note.className = 'wid-note';
    note.style.padding = '8px';
    note.textContent =
      book.entries.length === 0
        ? book.source === 'card'
          ? 'No entries yet. "Add entry" creates this card\'s lorebook when you save.'
          : 'No entries yet. "Add entry" adds to this lorebook when you save.'
        : 'No entries match the tag filter.';
    entryList.append(note);
  }
  section.append(entryList);
  return section;
}

function entryRow(app: App, book: Book, entry: LorebookEntry): HTMLElement {
  const ref: EntryRef = { cardId: book.cardId, entryId: entry.id };
  const key = entryKey(ref);
  const row = document.createElement('div');
  row.className =
    app.selection.has(key) || app.selectedEntryKey === key
      ? 'entry-row selected'
      : 'entry-row';
  row.dataset.entryId = entry.id;

  const enabled = checkboxRow('', entry.enabled, (checked) => {
    app.setEntryEnabled(book, entry.id, checked);
  });
  enabled.title = 'Enabled';
  enabled.addEventListener('click', (event) => event.stopPropagation());
  row.append(enabled);

  const main = document.createElement('div');
  main.className = 'entry-main';
  const title = document.createElement('div');
  title.className = 'entry-title';
  title.append(document.createTextNode(entryTitle(entry)));
  for (const tagId of app.entryTags(book, entry.id)) {
    const def = app.tags.definitions.find((t) => t.id === tagId);
    if (def) title.append(tagPill(def.name, def.color));
  }
  const keys = document.createElement('div');
  keys.className = 'entry-keys';
  keys.textContent = entry.keys.length > 0 ? formatKeys(entry.keys) : entry.content.slice(0, 80);
  main.append(title, keys);
  main.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey) app.toggleSelection(ref);
    else if (event.shiftKey) app.rangeSelect(ref);
    else app.openEntry(ref);
  });
  row.append(main);

  const actions = document.createElement('div');
  actions.className = 'entry-actions';
  const reorderable = app.effectiveSort(book) === 'order';
  const index = book.entries.findIndex((e) => e.id === entry.id);
  actions.append(
    button('Up', {
      variant: 'ghost',
      disabled: !reorderable || index <= 0,
      onClick: () => app.moveEntry(book, entry.id, -1),
    }),
    button('Down', {
      variant: 'ghost',
      disabled: !reorderable || index < 0 || index >= book.entries.length - 1,
      onClick: () => app.moveEntry(book, entry.id, 1),
    }),
    button('Delete', {
      variant: 'ghost',
      onClick: () => void app.deleteEntries([ref]),
    })
  );
  row.append(actions);
  return row;
}

function renderTagFilter(app: App): void {
  const container = app.tagFilterEl;
  container.textContent = '';
  if (app.tags.definitions.length === 0) {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'flex';
  const label = document.createElement('span');
  label.className = 'wid-note';
  label.textContent = 'Filter by tag:';
  container.append(label);
  for (const def of app.tags.definitions) {
    const active = app.ui.tagFilter.includes(def.id);
    const pill = tagPill(def.name, def.color, active);
    pill.style.cursor = 'pointer';
    pill.addEventListener('click', () => app.toggleTagFilter(def.id));
    container.append(pill);
  }
  if (app.ui.tagFilter.length > 0) {
    container.append(
      button('Clear filter', {
        variant: 'ghost',
        onClick: () => {
          app.ui.tagFilter = [];
          app.persistUi();
          app.render();
        },
      })
    );
  }
}

function renderSelectionBar(app: App): void {
  const bar = app.selectionBarEl;
  bar.textContent = '';
  if (app.selection.size === 0) {
    bar.classList.remove('visible');
    return;
  }
  bar.classList.add('visible');
  const count = document.createElement('span');
  count.className = 'wid-note';
  count.textContent = `${app.selection.size} selected`;
  bar.append(
    count,
    button('Move to…', { variant: 'secondary', onClick: () => void app.askMoveCopy('move') }),
    button('Copy to…', { variant: 'secondary', onClick: () => void app.askMoveCopy('copy') }),
    button('Delete', {
      variant: 'secondary',
      onClick: () => void app.deleteEntries([...app.selection.values()]),
    }),
    button('Clear', { variant: 'ghost', onClick: () => app.clearSelection() })
  );
}
