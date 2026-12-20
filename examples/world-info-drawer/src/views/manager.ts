/**
 * The entry manager (P2): a table of entries across a chosen scope — all
 * books, one folder, or one book. Supported fields are editable inline
 * (name, keys, enabled, constant, priority); content is a preview that opens
 * the entry in the editor. Row multi-select reuses the app's shared selection
 * model, so Move/Copy/Delete and the bulk apply actions work exactly as in
 * the book browser. Everything marks books dirty; one "Save all" persists.
 */
import { button, inputElement } from '../../ui/components';
import {
  formatKeys,
  parseKeysInput,
  sortEntries,
  type Book,
  type LorebookEntry,
} from '../model';
import { entryKey, type App, type EntryRef } from '../app';

export function renderManager(app: App): void {
  const container = app.managerEl;
  container.textContent = '';

  // Rows for the current scope, each book's entries in its effective sort.
  const books = app.managerScopeBooks();
  const rows: { book: Book; entries: LorebookEntry[] }[] = books.map((book) => ({
    book,
    entries: sortEntries(
      book.entries,
      app.effectiveSort(book),
      app.bookMeta[book.cardId]?.entryUpdated ?? {}
    ),
  }));
  const visibleRefs: EntryRef[] = rows.flatMap(({ book, entries }) =>
    entries.map((entry) => ({ cardId: book.cardId, entryId: entry.id }))
  );

  const toolbar = document.createElement('div');
  toolbar.className = 'wid-manager-toolbar';

  // Scope: all books / one folder / one book.
  const scopeSelect = inputElement(document.createElement('select'));
  scopeSelect.className = 'wid-manager-scope';
  scopeSelect.setAttribute('aria-label', 'Entry manager scope');
  const addScopeOption = (value: string, label: string) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    scopeSelect.append(option);
  };
  addScopeOption('all', 'All books');
  for (const folder of app.folders.folders) {
    addScopeOption(`folder:${folder.id}`, `Folder: ${folder.name}`);
  }
  for (const book of app.books) {
    addScopeOption(
      `book:${book.cardId}`,
      `Book: ${book.cardName}${book.source === 'lorebook' ? ' (standalone)' : ''}`
    );
  }
  scopeSelect.value = app.ui.managerScope;
  if (scopeSelect.value !== app.ui.managerScope) scopeSelect.value = 'all';
  scopeSelect.addEventListener('change', () => app.setManagerScope(scopeSelect.value));
  toolbar.append(scopeSelect);

  const dirtyCount = app.books.filter((b) => b.dirty).length;
  toolbar.append(
    button(dirtyCount > 0 ? `Save all (${dirtyCount})` : 'Save all', {
      variant: dirtyCount > 0 ? 'primary' : 'secondary',
      onClick: () => void app.saveAllDirty(),
    })
  );
  container.append(toolbar);

  // Bulk actions over the shared multi-selection.
  if (app.selection.size > 0) {
    const bulk = document.createElement('div');
    bulk.className = 'wid-manager-bulk';
    const count = document.createElement('span');
    count.className = 'wid-note';
    count.textContent = `${app.selection.size} selected`;
    bulk.append(
      count,
      button('Enable', { variant: 'secondary', onClick: () => app.setEnabledForSelection(true) }),
      button('Disable', { variant: 'secondary', onClick: () => app.setEnabledForSelection(false) }),
      button('Constant on', { variant: 'secondary', onClick: () => app.setConstantForSelection(true) }),
      button('Constant off', { variant: 'secondary', onClick: () => app.setConstantForSelection(false) }),
      button('Set priority…', { variant: 'secondary', onClick: () => void app.setPriorityForSelection() }),
      button('Move to…', { variant: 'secondary', onClick: () => void app.askMoveCopy('move') }),
      button('Copy to…', { variant: 'secondary', onClick: () => void app.askMoveCopy('copy') }),
      button('Delete', {
        variant: 'secondary',
        onClick: () => void app.deleteEntries([...app.selection.values()]),
      }),
      button('Clear', { variant: 'ghost', onClick: () => app.clearSelection() })
    );
    container.append(bulk);
  }

  // The table.
  const table = document.createElement('table');
  table.className = 'wid-manager-table';
  const headRow = document.createElement('tr');
  for (const label of ['', 'Book', 'Name', 'Keys', 'Content', 'On', 'Const', 'Prio', '']) {
    const th = document.createElement('th');
    th.textContent = label;
    headRow.append(th);
  }
  // Select-all checkbox in the first header cell.
  const selectAll = document.createElement('input');
  selectAll.type = 'checkbox';
  selectAll.title = 'Select all rows in scope';
  selectAll.addEventListener('change', () => {
    for (const ref of visibleRefs) {
      if (selectAll.checked) app.selection.set(entryKey(ref), ref);
      else app.selection.delete(entryKey(ref));
    }
    app.render();
  });
  headRow.firstElementChild?.append(selectAll);
  const thead = document.createElement('thead');
  thead.append(headRow);
  table.append(thead);

  const body = document.createElement('tbody');
  const singleBookScope =
    app.ui.managerScope.startsWith('book:') && books.length === 1 ? books[0] : null;

  for (const { book, entries } of rows) {
    for (const entry of entries) {
      body.append(managerRow(app, book, entry, singleBookScope));
    }
  }
  table.append(body);
  container.append(table);

  if (visibleRefs.length === 0) {
    const note = document.createElement('div');
    note.className = 'wid-note';
    note.style.padding = '16px 8px';
    note.textContent = books.length === 0
      ? 'No books in this scope.'
      : 'No entries in this scope.';
    container.append(note);
  }
}

function managerRow(
  app: App,
  book: Book,
  entry: LorebookEntry,
  singleBookScope: Book | null
): HTMLTableRowElement {
  const ref: EntryRef = { cardId: book.cardId, entryId: entry.id };
  const row = document.createElement('tr');
  row.className = app.selection.has(entryKey(ref)) ? 'selected' : '';

  // Selection checkbox (shared selection model).
  const selectCell = document.createElement('td');
  const select = document.createElement('input');
  select.type = 'checkbox';
  select.checked = app.selection.has(entryKey(ref));
  select.addEventListener('change', () => {
    if (select.checked) app.selection.set(entryKey(ref), ref);
    else app.selection.delete(entryKey(ref));
    app.render();
  });
  selectCell.append(select);
  row.append(selectCell);

  const bookCell = document.createElement('td');
  bookCell.className = 'wid-manager-book';
  bookCell.textContent = book.cardName;
  row.append(bookCell);

  const nameCell = document.createElement('td');
  const nameInput = inputElement(document.createElement('input'));
  nameInput.type = 'text';
  nameInput.value = entry.name;
  nameInput.placeholder = entry.name ? '' : entry.keys[0] || '(untitled)';
  nameInput.addEventListener('change', () => {
    entry.name = nameInput.value;
    app.touchEntry(book, entry.id);
    app.render();
  });
  nameCell.append(nameInput);
  row.append(nameCell);

  const keysCell = document.createElement('td');
  const keysInput = inputElement(document.createElement('input'));
  keysInput.type = 'text';
  keysInput.value = formatKeys(entry.keys);
  keysInput.addEventListener('change', () => {
    entry.keys = parseKeysInput(keysInput.value);
    keysInput.value = formatKeys(entry.keys);
    app.touchEntry(book, entry.id);
    app.render();
  });
  keysCell.append(keysInput);
  row.append(keysCell);

  // Content preview; click opens the entry in the editor (books view).
  const contentCell = document.createElement('td');
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.className = 'wid-manager-preview';
  preview.textContent = entry.content ? entry.content.slice(0, 60) : '—';
  preview.title = 'Open in editor';
  preview.addEventListener('click', () => {
    app.openEntry(ref);
    app.setView('books');
  });
  contentCell.append(preview);
  row.append(contentCell);

  const enabledCell = document.createElement('td');
  const enabled = document.createElement('input');
  enabled.type = 'checkbox';
  enabled.checked = entry.enabled;
  enabled.addEventListener('change', () => {
    entry.enabled = enabled.checked;
    app.touchEntry(book, entry.id);
    app.render();
  });
  enabledCell.append(enabled);
  row.append(enabledCell);

  const constantCell = document.createElement('td');
  const constant = document.createElement('input');
  constant.type = 'checkbox';
  constant.checked = entry.constant;
  constant.addEventListener('change', () => {
    entry.constant = constant.checked;
    app.touchEntry(book, entry.id);
    app.render();
  });
  constantCell.append(constant);
  row.append(constantCell);

  const priorityCell = document.createElement('td');
  const priority = inputElement(document.createElement('input'));
  priority.type = 'number';
  priority.value = String(entry.priority);
  priority.classList.add('wid-manager-prio');
  priority.addEventListener('change', () => {
    const value = Number(priority.value);
    if (Number.isFinite(value)) {
      entry.priority = value;
      app.touchEntry(book, entry.id);
      app.render();
    }
  });
  priorityCell.append(priority);
  row.append(priorityCell);

  // Reorder buttons, only meaningful within a single book in book order.
  const actionsCell = document.createElement('td');
  actionsCell.className = 'wid-manager-actions';
  if (singleBookScope && app.effectiveSort(singleBookScope) === 'order') {
    const index = singleBookScope.entries.findIndex((e) => e.id === entry.id);
    actionsCell.append(
      button('Up', {
        variant: 'ghost',
        disabled: index <= 0,
        onClick: () => {
          app.moveEntry(singleBookScope, entry.id, -1);
          app.render();
        },
      }),
      button('Down', {
        variant: 'ghost',
        disabled: index < 0 || index >= singleBookScope.entries.length - 1,
        onClick: () => {
          app.moveEntry(singleBookScope, entry.id, 1);
          app.render();
        },
      })
    );
  }
  row.append(actionsCell);
  return row;
}
