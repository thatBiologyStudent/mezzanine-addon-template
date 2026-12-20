/**
 * Lorebook folder manager: create/rename/delete folders and import/export
 * whole folder sets as JSON through the user's file dialogs. Book-to-folder
 * assignment happens on the book rows themselves (the folder select).
 */
import { button } from '../../ui/components';
import { showDialog } from '../dialog';
import type { App } from '../app';

export function openFolderManager(app: App): void {
  const list = document.createElement('div');
  list.className = 'wid-manager-list';

  const render = () => {
    list.textContent = '';
    if (app.folders.folders.length === 0) {
      const note = document.createElement('div');
      note.className = 'wid-note';
      note.textContent = 'No folders yet. Create one to group books.';
      list.append(note);
      return;
    }
    for (const folder of app.folders.folders) {
      const count = app.books.filter((b) => app.folders.assignment[b.cardId] === folder.id).length;
      const row = document.createElement('div');
      row.className = 'wid-manager-row';
      const name = document.createElement('span');
      name.className = 'wid-manager-name';
      name.textContent = `${folder.name} (${count} book${count === 1 ? '' : 's'})`;
      row.append(
        name,
        button('Rename', {
          variant: 'ghost',
          onClick: () => void app.renameFolder(folder.id).then(render),
        }),
        button('Delete', {
          variant: 'ghost',
          onClick: () => void app.deleteFolder(folder.id).then(render),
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
    button('New folder', {
      variant: 'secondary',
      onClick: () => void app.createFolder().then(render),
    }),
    button('Import…', {
      variant: 'secondary',
      onClick: () => void app.importFolders().then(render),
    }),
    button('Export…', {
      variant: 'secondary',
      onClick: () => void app.exportFolders(),
    })
  );

  const body = document.createElement('div');
  body.append(list, actions);

  void showDialog({
    title: 'Lorebook folders',
    message:
      'Assign books to folders with the folder select on each book row. Folders and assignments are stored in addon settings.',
    body,
    actions: [{ label: 'Close', value: 'close', variant: 'ghost' }],
  });
}
