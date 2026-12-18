/**
 * The example addon: "Name generator".
 *
 * Pick a genre and a count; the addon asks the user's text AI (via mz.llm.chat,
 * streaming) for names and lists them as they arrive. "Create card" saves a
 * name as a minimal character card (mz.cards.save) and closes with
 * mz.done({ cardId }).
 *
 * Opened from a card's editor action, the context is
 * { action: 'cardAction', cardId } and the addon instead offers "Suggest a new
 * name for <card>", saving the pick back onto that card.
 *
 * Runs standalone against the mock host (npm run dev in a plain browser tab).
 */
import './style.css';
import {
  connect,
  MezzanineError,
  type AddonContext,
  type CharacterCard,
  type Mezzanine,
} from '../sdk/mezzanine';
import { button, card, field, inputElement } from '../ui/components';

const GENRES = ['fantasy', 'sci-fi', 'cyberpunk', 'cozy', 'horror'] as const;

/** A copy of the card with a new name (V2/V3 keep the fields under `data`). */
function withCardName(card: CharacterCard, name: string): CharacterCard {
  return { ...card, data: { ...card.data, name } };
}

/** Turn streamed text into a clean list of names. */
function parseNames(text: string, limit: number): string[] {
  const names: string[] = [];
  for (const line of text.split('\n')) {
    const cleaned = line
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/^["'"]|["'"]$/g, '')
      .trim();
    if (cleaned && !names.includes(cleaned)) names.push(cleaned);
    if (names.length >= limit) break;
  }
  return names;
}

function minimalCard(name: string, genre: string): CharacterCard {
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name,
      description: `${name}, a ${genre} character. Created with the Name generator addon.`,
      personality: '',
      scenario: '',
      first_mes: `*${name} looks up as you approach.*`,
      mes_example: '',
    },
  };
}

async function main(): Promise<void> {
  const mz: Mezzanine = await connect();
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) return;
  app.className = 'mz-base';
  app.style.cssText +=
    'min-height:100vh;box-sizing:border-box;padding:20px;display:flex;flex-direction:column;gap:14px;';

  // ---- Header -------------------------------------------------------------
  const title = document.createElement('h1');
  title.textContent = 'Name generator';
  title.style.cssText = 'font-size:20px;margin:0;';
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:10px;';
  header.append(title);
  if (mz.isStandalone) {
    const badge = document.createElement('span');
    badge.textContent = 'standalone — mock host';
    badge.style.cssText =
      'font-size:10px;color:var(--mz-accent);border:1px solid var(--mz-accent);border-radius:4px;padding:2px 6px;';
    header.append(badge);
  }
  app.append(header);
  await mz.ui.setTitle('Name generator');

  // API v2 feature-detect: on hosts with apiVersion >= 2 the addon could pick
  // a text connection explicitly or use tools; on v1 hosts it degrades to the
  // default connection (which is what the plain call below already does).
  if (mz.supports(2)) {
    void mz.llm
      .connections()
      .then((connections) => console.log('Text connections (API v2):', connections.map((c) => c.name)))
      .catch(() => undefined);
  }

  // ---- Controls ------------------------------------------------------------
  const genreSelect = inputElement(document.createElement('select'));
  for (const genre of GENRES) {
    const option = document.createElement('option');
    option.value = genre;
    option.textContent = genre[0].toUpperCase() + genre.slice(1);
    genreSelect.append(option);
  }

  const countInput = inputElement(document.createElement('input'));
  countInput.type = 'number';
  countInput.min = '1';
  countInput.max = '20';
  countInput.value = '5';
  countInput.style.width = '72px';

  const generateBtn = button('Generate', { variant: 'primary' });
  const stopBtn = button('Stop', { variant: 'secondary', disabled: true });

  const controls = card(
    field('Genre', genreSelect),
    field('Count', countInput),
    (() => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:flex-end;';
      row.append(generateBtn, stopBtn);
      return row;
    })()
  );
  controls.style.cssText += 'display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;';
  app.append(controls);

  // ---- Results -------------------------------------------------------------
  const status = document.createElement('p');
  status.style.cssText = 'margin:0;font-size:12px;color:var(--mz-text-3);min-height:16px;';
  app.append(status);

  const list = document.createElement('ul');
  list.style.cssText = 'list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;';
  app.append(list);

  // ---- Context: opened from a card editor action? --------------------------
  // (After the status element exists: showError writes to it.)
  const ctx: AddonContext | null = await mz.context();
  let renameTarget: { id: string; card: CharacterCard; name: string } | null = null;
  if (ctx?.action === 'cardAction') {
    try {
      const got = await mz.cards.get(ctx.cardId);
      renameTarget = { id: got.id, card: got.card, name: got.card.data.name };
      const banner = document.createElement('p');
      banner.textContent = `Suggest a new name for ${renameTarget.name} — pick one below.`;
      banner.style.cssText = 'margin:0;font-size:13px;color:var(--mz-text-2);';
      app.append(banner);
    } catch (err) {
      renameTarget = null;
      showError(err);
    }
  }

  function showError(err: unknown): void {
    const message =
      err instanceof MezzanineError ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
    status.textContent = message;
    status.style.color = 'var(--mz-danger)';
    void mz.ui.toast({ type: 'error', title: 'Name generator', description: message });
  }

  function setBusy(busy: boolean): void {
    generateBtn.disabled = busy;
    generateBtn.style.opacity = busy ? '0.5' : '1';
    stopBtn.disabled = !busy;
    stopBtn.style.opacity = busy ? '1' : '0.5';
  }

  function renderNames(names: string[]): void {
    list.replaceChildren();
    for (const name of names) {
      const item = document.createElement('li');
      item.style.cssText =
        'display:flex;align-items:center;gap:10px;background:var(--mz-surface);border:1px solid var(--mz-border);border-radius:var(--mz-radius);padding:8px 12px;';
      const label = document.createElement('span');
      label.textContent = name;
      label.style.cssText = 'flex:1;font-size:14px;color:var(--mz-text);';
      const pick = button(renameTarget ? 'Use this name' : 'Create card', {
        variant: 'secondary',
        onClick: () => void pickName(name),
      });
      item.append(label, pick);
      list.append(item);
    }
  }

  async function pickName(name: string): Promise<void> {
    status.textContent = '';
    try {
      if (renameTarget) {
        const saved = await mz.cards.save({
          id: renameTarget.id,
          card: withCardName(renameTarget.card, name),
        });
        await mz.ui.toast({ type: 'success', title: `Renamed to "${name}"` });
        await mz.done({ cardId: saved.id });
        return;
      }
      const saved = await mz.cards.save({ card: minimalCard(name, genreSelect.value) });
      await mz.ui.toast({ type: 'success', title: `Created "${name}"` });
      await mz.done({ cardId: saved.id });
    } catch (err) {
      showError(err);
    }
  }

  // ---- Generation ------------------------------------------------------------
  let abort: AbortController | null = null;

  async function generate(): Promise<void> {
    const count = Math.min(20, Math.max(1, Math.floor(Number(countInput.value)) || 5));
    const genre = genreSelect.value;
    abort = new AbortController();
    setBusy(true);
    status.style.color = 'var(--mz-text-3)';
    status.textContent = 'Asking your text AI…';
    list.replaceChildren();
    let buffer = '';
    try {
      const result = await mz.llm.chat({
        messages: [
          {
            role: 'system',
            content:
              'You invent character names. Reply with names only: one per line, no numbering, no bullets, no commentary.',
          },
          { role: 'user', content: `Give me ${count} ${genre} character names.` },
        ],
        stream: true,
        task: 'creation',
        signal: abort.signal,
        onDelta: (delta) => {
          buffer += delta;
          renderNames(parseNames(buffer, count));
        },
      });
      buffer = result.text;
      renderNames(parseNames(buffer, count));
      status.textContent = list.childElementCount
        ? `${list.childElementCount} name${list.childElementCount === 1 ? '' : 's'} — pick one.`
        : 'No names came back; try again.';
    } catch (err) {
      if (err instanceof MezzanineError && err.code === 'cancelled') {
        status.textContent = 'Stopped.';
      } else {
        showError(err);
      }
    } finally {
      abort = null;
      setBusy(false);
    }
  }

  generateBtn.addEventListener('click', () => void generate());
  stopBtn.addEventListener('click', () => abort?.abort());
}

void main();
