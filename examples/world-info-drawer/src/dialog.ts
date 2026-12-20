/**
 * In-page modal dialogs. `alert()`/`confirm()` are blocked by the addon
 * sandbox, so every decision the UI needs goes through these overlays.
 */
import { button } from '../ui/components';

export interface DialogAction {
  label: string;
  value: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}

export interface DialogOptions {
  title: string;
  message?: string;
  /** Extra content inserted between the message and the actions. */
  body?: HTMLElement;
  actions: DialogAction[];
  /** Value resolved when the dialog is dismissed with Escape. */
  dismissValue?: string | null;
}

/**
 * Show a modal dialog. Resolves with the value of the clicked action, or
 * `dismissValue` (default null) when dismissed with Escape.
 */
export function showDialog(options: DialogOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'wid-dialog-overlay';

    const box = document.createElement('div');
    box.className = 'wid-dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');

    const title = document.createElement('div');
    title.className = 'wid-dialog-title';
    title.textContent = options.title;
    box.append(title);

    if (options.message) {
      const message = document.createElement('div');
      message.className = 'wid-dialog-message';
      message.textContent = options.message;
      box.append(message);
    }
    if (options.body) box.append(options.body);

    const actions = document.createElement('div');
    actions.className = 'wid-dialog-actions';
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    for (const action of options.actions) {
      const variant =
        action.variant === 'danger' ? 'secondary' : action.variant ?? 'primary';
      const btn = button(action.label, {
        variant,
        onClick: () => finish(action.value),
      });
      if (action.variant === 'danger') {
        btn.style.backgroundColor = 'var(--mz-danger)';
        btn.style.color = '#fff';
      }
      actions.append(btn);
    }
    box.append(actions);
    overlay.append(box);
    document.body.append(overlay);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        finish(options.dismissValue ?? null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    const first = actions.querySelector('button');
    first?.focus();
  });
}

/** Yes/no confirmation; resolves true only for the confirm action. */
export async function confirmDialog(
  title: string,
  message: string,
  confirmLabel = 'Delete'
): Promise<boolean> {
  const result = await showDialog({
    title,
    message,
    actions: [
      { label: confirmLabel, value: 'ok', variant: 'danger' },
      { label: 'Cancel', value: 'cancel', variant: 'ghost' },
    ],
  });
  return result === 'ok';
}

/** Text input dialog; resolves null when cancelled. */
export async function promptDialog(
  title: string,
  label: string,
  value = ''
): Promise<string | null> {
  const input = document.createElement('input');
  input.className = 'wid-input';
  input.value = value;
  input.maxLength = 80;
  const body = document.createElement('div');
  const caption = document.createElement('div');
  caption.className = 'wid-dialog-message';
  caption.textContent = label;
  caption.style.marginBottom = '6px';
  body.append(caption, input);
  const result = await showDialog({
    title,
    body,
    actions: [
      { label: 'OK', value: 'ok' },
      { label: 'Cancel', value: 'cancel', variant: 'ghost' },
    ],
  });
  if (result !== 'ok') return null;
  return input.value.trim();
}

export interface ChooseOption {
  value: string;
  label: string;
  hint?: string;
}

/**
 * Single-choice dialog rendered as a list of buttons; resolves null when
 * cancelled. Used for "move/copy selected entries to another book".
 */
export function chooseDialog(
  title: string,
  message: string,
  options: ChooseOption[]
): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'wid-dialog-overlay';
    const box = document.createElement('div');
    box.className = 'wid-dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');

    const finish = (value: string | null) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(null);
    };

    const titleEl = document.createElement('div');
    titleEl.className = 'wid-dialog-title';
    titleEl.textContent = title;
    const messageEl = document.createElement('div');
    messageEl.className = 'wid-dialog-message';
    messageEl.textContent = message;
    box.append(titleEl, messageEl);

    const list = document.createElement('div');
    list.className = 'wid-choice-list';
    for (const option of options) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'wid-choice';
      const label = document.createElement('span');
      label.textContent = option.label;
      row.append(label);
      if (option.hint) {
        const hint = document.createElement('span');
        hint.className = 'wid-choice-hint';
        hint.textContent = option.hint;
        row.append(hint);
      }
      row.addEventListener('click', () => finish(option.value));
      list.append(row);
    }
    box.append(list);

    const actions = document.createElement('div');
    actions.className = 'wid-dialog-actions';
    actions.append(
      button('Cancel', { variant: 'ghost', onClick: () => finish(null) })
    );
    box.append(actions);
    overlay.append(box);
    document.body.append(overlay);
    document.addEventListener('keydown', onKey, true);
  });
}
