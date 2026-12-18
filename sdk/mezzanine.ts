/**
 * The Mezzanine addon SDK — one dependency-free file you can copy into any project.
 *
 * Addons run in a sandboxed iframe (origin "null") inside Mezzanine and talk to
 * the host only through postMessage. `connect()` posts `hello`, waits for the
 * host's `welcome`, and returns a typed `Mezzanine` object. Outside Mezzanine
 * (plain browser tab, `npm run dev`) it falls back to a mock host, so the same
 * code runs standalone — see sdk/mock.ts.
 *
 * Protocol reference: the host side lives in Mezzanine's
 * src/services/addons/protocol.ts and bridge.ts. Params and results are
 * structured-cloneable JSON; images cross as base64 data URLs.
 */

export const SDK_VERSION = 'mezzanine-sdk/1.0.0';

export type ErrorCode =
  | 'unknown_method'
  | 'permission_denied'
  | 'bad_request'
  | 'failed'
  | 'too_large'
  | 'cancelled';

/** Every failed call rejects with this. `code` is the protocol's error code. */
export class MezzanineError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'MezzanineError';
  }
}

// ---------------------------------------------------------------------------
// Param and result shapes, mirroring what the host handlers accept and return.
// ---------------------------------------------------------------------------

export type CardKind = 'character' | 'world';

/**
 * Why the host opened the addon, from `mz.context()`. `null` when the addon was
 * opened plainly (sidebar row, Open button). The host sends exactly these two
 * shapes in API v1.
 */
export type AddonContext =
  | { action: 'newCard'; contributionId: string }
  | { action: 'cardAction'; contributionId: string; cardId: string };

/** The fields of a Character Card V2/V3 `data` object. Only `name` is required. */
export interface CharacterCardData {
  name: string;
  description?: string;
  personality?: string;
  scenario?: string;
  first_mes?: string;
  mes_example?: string;
  creator_notes?: string;
  system_prompt?: string;
  post_history_instructions?: string;
  alternate_greetings?: string[];
  tags?: string[];
  creator?: string;
  character_version?: string;
  extensions?: Record<string, unknown>;
  /** Cards carry more fields than these; read them as `unknown`. */
  [key: string]: unknown;
}

/**
 * A Character Card V2 or V3 object — the shape `cards.get` returns and
 * `cards.save` accepts. V3 keeps the fields under `data`; so does the V2
 * wrapper the app parses. Most fields can be missing; only `data.name` is
 * required.
 */
export interface CharacterCard {
  spec?: string;
  spec_version?: string;
  data: CharacterCardData;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmChatParams {
  /** 1–200 messages, 400k characters total. */
  messages: ChatMessage[];
  /** 1–16384. */
  maxTokens?: number;
  /** 0–2. */
  temperature?: number;
  /** Stream the reply through onDelta as well as returning the full text. */
  stream?: boolean;
  /** Which of the user's text connections to use. */
  task?: 'creation' | 'utility';
}

export interface LlmChatResult {
  text: string;
  finishReason?: string;
}

export interface ImageGenerateParams {
  /** 1–4000 characters. */
  prompt: string;
  /** Up to 2000 characters. */
  negativePrompt?: string;
  /** 256–2048, default 1024. */
  width?: number;
  height?: number;
}

export interface ImageGenerateResult {
  dataUrl: string;
  mime: string;
}

export interface CardSummary {
  id: string;
  name: string;
  kind: CardKind;
  tags: string[];
  updatedAt: number;
  hasPortrait: boolean;
}

export interface CardGetResult {
  id: string;
  kind: CardKind;
  /** The Character Card V2/V3 object (fields under `card.data`). */
  card: CharacterCard;
  /** Portrait as a data URL, when the card has one. */
  portrait?: string;
}

export interface CardsSaveParams {
  /** A Character Card V2 or V3 object (JSON under 5 MB). */
  card: CharacterCard;
  /** Update this card instead of creating a new one. */
  id?: string;
  /** png, jpeg or webp image data URL (max 10 MB decoded). */
  portrait?: string;
}

export interface CardsSaveResult {
  id: string;
  created: boolean;
}

export interface PersonaSummary {
  id: string;
  name: string;
  description: string;
}

export interface CurrentChatMessage {
  role: 'user' | 'assistant' | 'system';
  name?: string;
  content: string;
}

export interface CurrentChat {
  chatId: string;
  cardId: string;
  cardName: string;
  /** The last 200 messages, in order. */
  messages: CurrentChatMessage[];
}

export interface ToastParams {
  type?: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface Theme {
  mode: 'dark';
  /** CSS custom property names (without the leading "--") to values. */
  tokens: Record<string, string>;
}

export interface FileOpenParams {
  /** Extensions like ".json" (up to 20). */
  accept?: string[];
  as?: 'text' | 'dataUrl';
}

export interface FileOpenResult {
  name: string;
  text?: string;
  dataUrl?: string;
}

export interface FileSaveParams {
  /** A plain filename, no path separators. */
  name: string;
  /** Exactly one of text or dataUrl. */
  text?: string;
  dataUrl?: string;
}

export interface NetFetchParams {
  /** https only; the host must be in the addon's declared network list. */
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  as?: 'text' | 'base64';
}

export interface NetFetchResult {
  status: number;
  headers: Record<string, string>;
  body: string;
}

// ---------------------------------------------------------------------------
// The Mezzanine object.
// ---------------------------------------------------------------------------

export interface Mezzanine {
  readonly addonId: string;
  readonly permissions: string[];
  /** The sites the user granted (checked by net.fetch). */
  readonly network: string[];
  readonly apiVersion: number;
  /** True when running against the mock host (outside Mezzanine). */
  readonly isStandalone: boolean;

  /** Why the host opened the addon, or null when opened plainly. */
  context(): Promise<AddonContext | null>;
  /** Tell the host the addon is done; the host closes the view. */
  done(result?: unknown): Promise<void>;

  cards: {
    list(params?: { kind?: CardKind }): Promise<CardSummary[]>;
    get(id: string): Promise<CardGetResult>;
    save(params: CardsSaveParams): Promise<CardsSaveResult>;
    setPortrait(id: string, image: string): Promise<{ ok: true }>;
  };
  personas: {
    list(): Promise<PersonaSummary[]>;
  };
  chat: {
    current(): Promise<CurrentChat | null>;
  };
  llm: {
    chat(
      params: LlmChatParams & {
        onDelta?: (delta: string) => void;
        signal?: AbortSignal;
      }
    ): Promise<LlmChatResult>;
  };
  images: {
    generate(params: ImageGenerateParams & { signal?: AbortSignal }): Promise<ImageGenerateResult>;
  };
  storage: {
    get(key: string): Promise<unknown | null>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
    keys(): Promise<string[]>;
  };
  ui: {
    toast(params: ToastParams): Promise<void>;
    theme(): Promise<Theme>;
    setTitle(title: string): Promise<void>;
  };
  files: {
    open(params?: FileOpenParams): Promise<FileOpenResult | null>;
    save(params: FileSaveParams): Promise<{ saved: boolean }>;
  };
  net: {
    fetch(params: NetFetchParams): Promise<NetFetchResult>;
  };
}

// ---------------------------------------------------------------------------
// Theme helper.
// ---------------------------------------------------------------------------

/** Apply host theme tokens as CSS variables on <html>. Keys may carry a "--". */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(theme.tokens)) {
    root.style.setProperty(name.startsWith('--') ? name : `--${name}`, value);
  }
}

// ---------------------------------------------------------------------------
// connect()
// ---------------------------------------------------------------------------

export interface ConnectOptions {
  /** How long to wait for the host's welcome before falling back to the mock. */
  helloTimeoutMs?: number;
}

const MZ = 1;
const DEFAULT_TIMEOUT_MS = 60_000;
/** llm.chat and images.generate can take minutes on a local model. */
const LONG_TIMEOUT_MS = 5 * 60_000;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: MezzanineError) => void;
  timer: ReturnType<typeof setTimeout>;
  onDelta?: (delta: string) => void;
}

/**
 * Connect to the Mezzanine host. Resolves with the real host inside Mezzanine,
 * or with the mock host when there is no parent frame or no welcome arrives
 * (standalone development). Never rejects.
 */
export async function connect(opts: ConnectOptions = {}): Promise<Mezzanine> {
  const helloTimeoutMs = opts.helloTimeoutMs ?? 5000;

  if (typeof window === 'undefined' || window.parent === window) {
    const { createMockHost } = await import('./mock');
    return createMockHost();
  }

  const welcome = await new Promise<Record<string, unknown> | null>((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve(null);
    }, helloTimeoutMs);

    function onMessage(event: MessageEvent): void {
      if (event.source !== window.parent) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.mz !== MZ || data.kind !== 'welcome') return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(data);
    }

    window.addEventListener('message', onMessage);
    window.parent.postMessage({ mz: MZ, kind: 'hello', sdk: SDK_VERSION }, '*');
  });

  if (!welcome) {
    const { createMockHost } = await import('./mock');
    return createMockHost();
  }

  const theme = (welcome.theme ?? { mode: 'dark', tokens: {} }) as Theme;
  applyTheme(theme);

  const pending = new Map<string, PendingCall>();
  let seq = 0;

  window.addEventListener('message', (event: MessageEvent) => {
    // Only the host frame may answer; event.origin is "null" for every addon
    // and is never used for trust.
    if (event.source !== window.parent) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || data.mz !== MZ) return;

    if (data.kind === 'result' && typeof data.id === 'string') {
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      clearTimeout(entry.timer);
      if (data.ok === true) {
        entry.resolve(data.value ?? null);
      } else {
        const error = (data.error ?? {}) as { code?: ErrorCode; message?: string };
        entry.reject(
          new MezzanineError(error.code ?? 'failed', error.message ?? 'The call failed.')
        );
      }
    } else if (data.kind === 'event' && data.name === 'llm.delta') {
      const delta = data.data as { callId?: string; delta?: string } | null;
      if (delta && typeof delta.callId === 'string') {
        pending.get(delta.callId)?.onDelta?.(typeof delta.delta === 'string' ? delta.delta : '');
      }
    }
  });

  function call(
    method: string,
    params: unknown,
    options: { timeoutMs?: number; signal?: AbortSignal; onDelta?: (delta: string) => void } = {}
  ): Promise<unknown> {
    const id = `c${++seq}-${Math.random().toString(36).slice(2, 10)}`;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    if (options.signal?.aborted) {
      return Promise.reject(new MezzanineError('cancelled', 'The call was cancelled.'));
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new MezzanineError('failed', `The call "${method}" timed out.`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer, onDelta: options.onDelta });

      // Aborting sends call.cancel; the host answers this call with 'cancelled'.
      options.signal?.addEventListener(
        'abort',
        () => {
          window.parent.postMessage(
            { mz: MZ, kind: 'call', id: `x${id}`, method: 'call.cancel', params: { id } },
            '*'
          );
        },
        { once: true }
      );

      window.parent.postMessage({ mz: MZ, kind: 'call', id, method, params }, '*');
    });
  }

  const mz: Mezzanine = {
    addonId: String(welcome.addonId ?? ''),
    permissions: Array.isArray(welcome.permissions) ? (welcome.permissions as string[]) : [],
    network: Array.isArray(welcome.network) ? (welcome.network as string[]) : [],
    apiVersion: typeof welcome.apiVersion === 'number' ? welcome.apiVersion : 1,
    isStandalone: false,

    context: () => call('context.get', {}) as Promise<AddonContext | null>,
    done: (result?: unknown) => call('addon.done', result ?? null).then(() => undefined),

    cards: {
      list: (params) => call('cards.list', params ?? {}) as Promise<CardSummary[]>,
      get: (id) => call('cards.get', { id }) as Promise<CardGetResult>,
      save: (params) => call('cards.save', params) as Promise<CardsSaveResult>,
      setPortrait: (id, image) =>
        call('cards.setPortrait', { id, image }) as Promise<{ ok: true }>,
    },
    personas: {
      list: () => call('personas.list', {}) as Promise<PersonaSummary[]>,
    },
    chat: {
      current: () => call('chat.current', {}) as Promise<CurrentChat | null>,
    },
    llm: {
      chat: ({ onDelta, signal, ...params }) =>
        call('llm.chat', params, {
          timeoutMs: LONG_TIMEOUT_MS,
          signal,
          onDelta: params.stream ? onDelta : undefined,
        }) as Promise<LlmChatResult>,
    },
    images: {
      generate: ({ signal, ...params }) =>
        call('images.generate', params, { timeoutMs: LONG_TIMEOUT_MS, signal }) as Promise<ImageGenerateResult>,
    },
    storage: {
      get: (key) => call('storage.get', { key }),
      set: (key, value) => call('storage.set', { key, value }).then(() => undefined),
      remove: (key) => call('storage.remove', { key }).then(() => undefined),
      keys: () => call('storage.keys', {}) as Promise<string[]>,
    },
    ui: {
      toast: (params) => call('ui.toast', params).then(() => undefined),
      theme: () => Promise.resolve(theme),
      setTitle: (title) => call('ui.setTitle', { title }).then(() => undefined),
    },
    files: {
      open: (params) => call('files.open', params ?? {}) as Promise<FileOpenResult | null>,
      save: (params) => call('files.save', params) as Promise<{ saved: boolean }>,
    },
    net: {
      fetch: (params) => call('net.fetch', params) as Promise<NetFetchResult>,
    },
  };

  return mz;
}
