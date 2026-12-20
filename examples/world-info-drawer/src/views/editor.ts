/**
 * The entry editor: the supported entry fields (name, keys, content,
 * enabled, constant, priority) plus entry tag assignment. Only the fields
 * Mezzanine's card parser keeps survive a save — anything else a
 * SillyTavern entry carries is dropped by the host.
 */
import { button, field, inputElement } from '../../ui/components';
import { entryTitle, formatKeys, parseKeysInput } from '../model';
import type { App } from '../app';
import { checkboxRow, tagPill } from './dom';

export function renderEditor(app: App): void {
  const container = app.editorEl;
  container.textContent = '';

  const ref = app.selectedRef();
  const book = ref ? app.booksById.get(ref.cardId) : undefined;
  const entry = book && ref ? book.entries.find((e) => e.id === ref.entryId) : undefined;
  if (!ref || !book || !entry) {
    if (app.selectedEntryKey) app.selectedEntryKey = null;
    const placeholder = document.createElement('div');
    placeholder.className = 'wid-editor-placeholder';
    placeholder.textContent =
      'Select an entry to edit. Ctrl-click or Shift-click entries in a book to multi-select them, then move or copy them to another book.';
    container.append(placeholder);
    return;
  }

  const touch = () => {
    app.touchEntry(book, entry.id);
    app.renderBookListOnly();
  };

  const header = document.createElement('div');
  header.className = 'wid-editor-header';
  const heading = document.createElement('div');
  const bookName = document.createElement('div');
  bookName.className = 'wid-editor-book';
  bookName.textContent = book.cardName;
  const title = document.createElement('div');
  title.className = 'wid-editor-title';
  title.textContent = entryTitle(entry);
  heading.append(bookName, title);
  const spacer = document.createElement('span');
  spacer.className = 'wid-spacer';
  header.append(
    heading,
    spacer,
    button('Close', { variant: 'ghost', onClick: () => app.closeEditor() })
  );
  container.append(header);

  const nameInput = inputElement(document.createElement('input'));
  nameInput.type = 'text';
  nameInput.value = entry.name;
  nameInput.placeholder = '(untitled)';
  nameInput.addEventListener('input', () => {
    entry.name = nameInput.value;
    touch();
  });
  container.append(withClass(field('Name', nameInput)));

  const keysInput = inputElement(document.createElement('input'));
  keysInput.type = 'text';
  keysInput.value = formatKeys(entry.keys);
  keysInput.placeholder = 'key one, key two';
  keysInput.addEventListener('change', () => {
    entry.keys = parseKeysInput(keysInput.value);
    keysInput.value = formatKeys(entry.keys);
    touch();
  });
  const keysField = withClass(field('Keys (comma-separated)', keysInput));
  container.append(keysField);

  const contentInput = inputElement(document.createElement('textarea'));
  contentInput.rows = 10;
  contentInput.classList.add('wid-textarea');
  contentInput.value = entry.content;
  contentInput.addEventListener('input', () => {
    entry.content = contentInput.value;
    touch();
  });
  container.append(withClass(field('Content', contentInput)));

  const flags = document.createElement('div');
  flags.className = 'wid-editor-flags';
  flags.append(
    checkboxRow('Enabled', entry.enabled, (checked) => {
      entry.enabled = checked;
      touch();
    }),
    checkboxRow('Constant', entry.constant, (checked) => {
      entry.constant = checked;
      touch();
    })
  );
  container.append(flags);

  const priorityInput = inputElement(document.createElement('input'));
  priorityInput.type = 'number';
  priorityInput.value = String(entry.priority);
  priorityInput.addEventListener('change', () => {
    const value = Number(priorityInput.value);
    entry.priority = Number.isFinite(value) ? value : entry.priority;
    touch();
  });
  container.append(withClass(field('Priority', priorityInput)));

  if (app.tags.definitions.length > 0) {
    const tagsBlock = document.createElement('div');
    tagsBlock.className = 'wid-editor-tags';
    const caption = document.createElement('div');
    caption.className = 'wid-note';
    caption.style.marginBottom = '6px';
    caption.textContent = 'Tags (stored in addon settings, not on the card):';
    const pills = document.createElement('div');
    pills.className = 'wid-tag-pills';
    const assigned = app.entryTags(book, entry.id);
    for (const def of app.tags.definitions) {
      const active = assigned.includes(def.id);
      const pill = tagPill(def.name, def.color, active);
      pill.style.cursor = 'pointer';
      pill.addEventListener('click', () => app.toggleEntryTag(book, entry.id, def.id));
      pills.append(pill);
    }
    tagsBlock.append(caption, pills);
    container.append(tagsBlock);
  }

  const actions = document.createElement('div');
  actions.className = 'wid-editor-actions';
  actions.append(
    button('Save book', {
      variant: 'primary',
      onClick: () => void app.saveBookWithToast(book),
    }),
    button('Delete entry', {
      variant: 'secondary',
      onClick: () => void app.deleteEntries([ref]),
    })
  );
  container.append(actions);
}

function withClass(element: HTMLElement): HTMLElement {
  element.classList.add('wid-field');
  return element;
}
