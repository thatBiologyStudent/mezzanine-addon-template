/**
 * Entry tag manager: tag definitions live in addon settings (mz.storage),
 * because Mezzanine's card parser drops entry extensions on save. Entries
 * reference tags by id; assignment is per card + entry, also in mz.storage.
 */
import { button } from '../../ui/components';
import { showDialog } from '../dialog';
import type { App } from '../app';

export function openTagManager(app: App): void {
  const list = document.createElement('div');
  list.className = 'wid-manager-list';

  const render = () => {
    list.textContent = '';
    if (app.tags.definitions.length === 0) {
      const note = document.createElement('div');
      note.className = 'wid-note';
      note.textContent = 'No tags yet. Create one to classify entries.';
      list.append(note);
      return;
    }
    for (const tag of app.tags.definitions) {
      const row = document.createElement('div');
      row.className = 'wid-manager-row';
      const swatch = document.createElement('span');
      swatch.className = 'wid-swatch';
      swatch.style.backgroundColor = tag.color;
      const name = document.createElement('span');
      name.className = 'wid-manager-name';
      name.textContent = tag.name;
      row.append(
        swatch,
        name,
        button('Rename', {
          variant: 'ghost',
          onClick: () => void app.renameTag(tag.id).then(render),
        }),
        button('Delete', {
          variant: 'ghost',
          onClick: () => void app.deleteTag(tag.id).then(render),
        })
      );
      list.append(row);
    }
  };
  render();

  const actions = document.createElement('div');
  actions.className = 'wid-dialog-actions';
  actions.style.justifyContent = 'flex-start';
  actions.append(
    button('New tag', {
      variant: 'secondary',
      onClick: () => void app.createTag().then(render),
    })
  );

  const body = document.createElement('div');
  body.append(list, actions);

  void showDialog({
    title: 'Entry tags',
    message:
      'Assign tags to an entry in its editor; filter the book lists with the tag pills under the toolbar.',
    body,
    actions: [{ label: 'Close', value: 'close', variant: 'ghost' }],
  });
}
