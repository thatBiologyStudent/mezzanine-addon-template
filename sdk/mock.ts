/**
 * The mock host: what `connect()` returns outside Mezzanine (no parent frame, or
 * no welcome within the timeout). It implements the same `Mezzanine` interface
 * with in-memory fakes so an addon can be developed in a plain browser tab.
 * Every call logs `[mock] method params` to the console.
 */
import type {
  AddonContext,
  CardGetResult,
  CardSummary,
  CardsSaveResult,
  CharacterCard,
  CurrentChat,
  FileOpenResult,
  ImageGenerateResult,
  LlmChatResult,
  Mezzanine,
  NetFetchResult,
  PersonaSummary,
  Theme,
  ToastParams,
} from './mezzanine';

import { MezzanineError } from './mezzanine';

interface MockCard {
  id: string;
  kind: 'character' | 'world';
  name: string;
  card: CharacterCard;
  portrait?: string;
  tags: string[];
  updatedAt: number;
}

/** Stable ids, so standalone URLs like ?action=cardAction&cardId=demo-mira work. */
function demoCards(): MockCard[] {
  const now = Date.now();
  return [
    {
      id: 'demo-mira',
      kind: 'character',
      name: 'Mira Vale',
      tags: ['demo', 'fantasy'],
      updatedAt: now,
      card: {
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
          name: 'Mira Vale',
          description: 'A lamp-lighter in the old quarter, quick with a rumour and quicker with a knife.',
          personality: 'Wry, watchful, kind under the cynicism.',
          scenario: 'Rain on the cobbles; the lamps are not lit yet.',
          first_mes: '"You are late," Mira says, not unkindly. "The good rumours are all taken."',
          mes_example: '',
        },
      },
    },
    {
      id: 'demo-harbour',
      kind: 'world',
      name: 'The Glass Harbour',
      tags: ['demo', 'world'],
      updatedAt: now,
      card: {
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
          name: 'The Glass Harbour',
          description: 'A port town where the lighthouse lens was blown from a single sheet of glass.',
          personality: '',
          scenario: 'Salt wind, gull cries, and a tide that comes in wrong.',
          first_mes: 'The harbour bell rings thirteen. Nobody will say why.',
          mes_example: '',
          extensions: { foliorp: { card_type: 'world' } },
        },
      },
    },
  ];
}

function log(method: string, params: unknown): void {
  // eslint-disable-next-line no-console
  console.log(`[mock] ${method}`, params ?? '');
}

function summary(card: MockCard): CardSummary {
  return {
    id: card.id,
    name: card.name,
    kind: card.kind,
    tags: card.tags,
    updatedAt: card.updatedAt,
    hasPortrait: card.portrait !== undefined,
  };
}

/** A small generated SVG portrait, as a data URL. */
function svgPortrait(name: string): string {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">` +
    `<rect width="128" height="128" rx="16" fill="#17171D"/>` +
    `<circle cx="64" cy="64" r="44" fill="#D99B3E"/>` +
    `<text x="64" y="82" font-family="Georgia, serif" font-size="52" fill="#0B0B0D" ` +
    `text-anchor="middle">${initial}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const MOCK_THEME: Theme = {
  mode: 'dark',
  tokens: {
    'color-obsidian-950': '#0B0B0D',
    'color-obsidian-900': '#111115',
    'color-obsidian-850': '#16161B',
    'color-obsidian-800': '#1C1C22',
    'color-ink-100': '#ECEAE4',
    'color-ink-200': '#CFCBC0',
    'color-ink-300': '#9C988D',
    'color-ink-400': '#706D64',
    'color-amber-accent': '#D99B3E',
    'color-amber-accent-hover': '#E5AB52',
  },
};

function showToast(params: ToastParams): void {
  const el = document.createElement('div');
  el.textContent = params.description ? `${params.title} — ${params.description}` : params.title;
  el.style.cssText =
    'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:9999;' +
    'background:#1C1C22;color:#ECEAE4;border:1px solid #2A2A34;border-radius:8px;' +
    'padding:8px 14px;font:13px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5)';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

/**
 * The launch context, read from the URL query in standalone mode so card
 * actions and new-card flows can be tested without the app:
 *   ?action=cardAction&cardId=demo-mira&contributionId=rename
 *   ?action=newCard&contributionId=generate
 */
function mockContext(): AddonContext | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const action = params.get('action');
  if (action === 'cardAction') {
    const cardId = params.get('cardId');
    if (!cardId) return null;
    return {
      action: 'cardAction',
      cardId,
      contributionId: params.get('contributionId') ?? 'default',
    };
  }
  if (action === 'newCard') {
    return { action: 'newCard', contributionId: params.get('contributionId') ?? 'default' };
  }
  return null;
}

export function createMockHost(): Mezzanine {
  const cards = demoCards();
  const storagePrefix = 'mezzanine-mock:';
  let seq = 0;

  const storageKey = (key: string) => storagePrefix + key;

  const mz: Mezzanine = {
    addonId: 'com.example.namegen',
    permissions: ['llm.chat', 'images.generate', 'cards.read', 'cards.write', 'personas.read', 'chat.read'],
    network: [],
    apiVersion: 1,
    isStandalone: true,

    context: async () => {
      const ctx = mockContext();
      log('context.get', ctx);
      return ctx;
    },
    done: async (result?: unknown) => {
      log('addon.done', result);
      showToast({ title: 'addon.done', description: JSON.stringify(result) });
    },

    cards: {
      list: async (params) => {
        log('cards.list', params);
        return cards
          .filter((c) => !params?.kind || c.kind === params.kind)
          .map(summary);
      },
      get: async (id): Promise<CardGetResult> => {
        log('cards.get', { id });
        const found = cards.find((c) => c.id === id);
        if (!found) throw new MezzanineError('failed', 'Card not found.');
        return {
          id: found.id,
          kind: found.kind,
          card: found.card,
          ...(found.portrait ? { portrait: found.portrait } : {}),
        };
      },
      save: async (params): Promise<CardsSaveResult> => {
        log('cards.save', { id: params.id, card: params.card });
        const name = params.card.data?.name || 'Untitled';
        if (params.id) {
          const existing = cards.find((c) => c.id === params.id);
          if (!existing) throw new MezzanineError('failed', 'Card not found.');
          existing.card = params.card;
          existing.name = name;
          existing.updatedAt = Date.now();
          if (params.portrait) existing.portrait = params.portrait;
          return { id: existing.id, created: false };
        }
        // Keep the kind when the card declares one, the same way the app's
        // importer reads it (extensions.foliorp.card_type); otherwise character.
        const foliorp = params.card.data?.extensions?.foliorp as
          | { card_type?: unknown }
          | undefined;
        const kind = foliorp?.card_type === 'world' ? 'world' : 'character';
        const card: MockCard = {
          id: `demo-card-${++seq}`,
          kind,
          name,
          card: params.card,
          portrait: params.portrait,
          tags: [],
          updatedAt: Date.now(),
        };
        cards.push(card);
        return { id: card.id, created: true };
      },
      setPortrait: async (id, image) => {
        log('cards.setPortrait', { id, image: `${image.slice(0, 40)}…` });
        const found = cards.find((c) => c.id === id);
        if (!found) throw new MezzanineError('failed', 'Card not found.');
        found.portrait = image;
        return { ok: true };
      },
    },

    personas: {
      list: async (): Promise<PersonaSummary[]> => {
        log('personas.list', {});
        return [{ id: 'mock-persona', name: 'You', description: 'The default mock persona.' }];
      },
    },

    chat: {
      current: async (): Promise<CurrentChat | null> => {
        log('chat.current', {});
        return null;
      },
    },

    llm: {
      chat: async ({ messages, stream, onDelta, signal }): Promise<LlmChatResult> => {
        log('llm.chat', { messages, stream });
        const lastUser = [...messages].reverse().find((m) => m.role === 'user');
        const text =
          `Mock reply${lastUser ? ` to: "${lastUser.content.slice(0, 60)}"` : ''}. ` +
          'Run inside Mezzanine for a real model.';
        if (signal?.aborted) throw new MezzanineError('cancelled', 'The call was cancelled.');
        if (stream && onDelta) {
          for (const word of text.split(' ')) {
            if (signal?.aborted) throw new MezzanineError('cancelled', 'The call was cancelled.');
            await new Promise((r) => setTimeout(r, 40));
            onDelta(word + ' ');
          }
        }
        return { text, finishReason: 'stop' };
      },
    },

    images: {
      generate: async ({ prompt, signal }): Promise<ImageGenerateResult> => {
        log('images.generate', { prompt: prompt.slice(0, 80) });
        if (signal?.aborted) throw new MezzanineError('cancelled', 'The call was cancelled.');
        await new Promise((r) => setTimeout(r, 300));
        return { dataUrl: svgPortrait(prompt), mime: 'image/svg+xml' };
      },
    },

    storage: {
      get: async (key) => {
        log('storage.get', { key });
        const raw = localStorage.getItem(storageKey(key));
        return raw === null ? null : JSON.parse(raw);
      },
      set: async (key, value) => {
        log('storage.set', { key, value });
        localStorage.setItem(storageKey(key), JSON.stringify(value));
      },
      remove: async (key) => {
        log('storage.remove', { key });
        localStorage.removeItem(storageKey(key));
      },
      keys: async () => {
        log('storage.keys', {});
        return Object.keys(localStorage)
          .filter((k) => k.startsWith(storagePrefix))
          .map((k) => k.slice(storagePrefix.length));
      },
    },

    ui: {
      toast: async (params) => {
        log('ui.toast', params);
        showToast(params);
      },
      theme: async () => {
        log('ui.theme', {});
        return MOCK_THEME;
      },
      setTitle: async (title) => {
        log('ui.setTitle', { title });
        document.title = title;
      },
    },

    files: {
      open: async (params): Promise<FileOpenResult | null> => {
        log('files.open', params);
        return new Promise((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          if (params?.accept) input.accept = params.accept.join(',');
          input.onchange = () => {
            const file = input.files?.[0];
            if (!file) {
              resolve(null);
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              if (params?.as === 'dataUrl') {
                resolve({ name: file.name, dataUrl: String(reader.result) });
              } else {
                resolve({ name: file.name, text: String(reader.result) });
              }
            };
            if (params?.as === 'dataUrl') reader.readAsDataURL(file);
            else reader.readAsText(file);
          };
          // Cancel: the picker closes without onchange in most browsers; also
          // resolve on window focus returning with no file selected.
          window.addEventListener('focus', () => setTimeout(() => resolve(null), 500), { once: true });
          input.click();
        });
      },
      save: async (params) => {
        log('files.save', { name: params.name });
        const blob = params.dataUrl
          ? await (await fetch(params.dataUrl)).blob()
          : new Blob([params.text ?? ''], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = params.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { saved: true };
      },
    },

    net: {
      fetch: async (params): Promise<NetFetchResult> => {
        log('net.fetch', { url: params.url, method: params.method ?? 'GET' });
        const res = await fetch(params.url, {
          method: params.method ?? 'GET',
          headers: params.headers,
          body: params.body,
        });
        const headers: Record<string, string> = {};
        res.headers.forEach((value, key) => {
          headers[key] = value;
        });
        const body =
          params.as === 'base64'
            ? btoa(String.fromCharCode(...new Uint8Array(await res.arrayBuffer())))
            : await res.text();
        return { status: res.status, headers, body };
      },
    },
  };

  return mz;
}
