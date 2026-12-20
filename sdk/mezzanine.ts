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

export const SDK_VERSION = 'mezzanine-sdk/1.9.0';

export type ErrorCode =
  | 'unknown_method'
  | 'permission_denied'
  | 'bad_request'
  | 'failed'
  | 'too_large'
  | 'cancelled'
  | 'timeout'
  | 'not_found';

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

// ---------------------------------------------------------------------------
// API v2 types (hosts with apiVersion >= 2).
// ---------------------------------------------------------------------------

/** A content part of a v2 user message. */
export type LLMPart = { type: 'text'; text: string } | { type: 'image'; dataUrl: string };

/** A tool call the model asked for, or one you hand back in an assistant message. */
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/** The result of a tool call, handed back to the model in a `role: 'tool'` message. */
export interface ToolResult {
  callId: string;
  name: string;
  content: string;
  /** Data URLs of images the tool produced (png/jpeg/webp/gif, max 20 MB each). */
  images?: string[];
  isError?: boolean;
}

/**
 * A chat message. The v1 shapes (`content` string) and the v2 shapes (user
 * parts, assistant `toolCalls`, `role: 'tool'` results) both work; a call
 * routes to the v2 path when any v2 field or shape is present.
 */
export type LLMMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | LLMPart[] }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; results: ToolResult[] };

/** A tool the model may call. `parameters` is a JSON schema object. */
export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** A saved model offered on a connection list (id = the model name the provider expects). */
export interface ConnectionModel {
  id: string;
  label: string;
}

/** One of the user's text connections — names only, never URLs or keys. */
export interface TextConnection {
  id: string;
  name: string;
  preset: string;
  /** The connection the host picks by default for task 'creation'. */
  isDefault: boolean;
  /** The user's saved models on this connection (Settings → Models). */
  models: ConnectionModel[];
  /** The model Settings → Default Models assigns to the chat task, when on this connection. */
  defaultModel?: string;
}

export interface TextModel {
  id: string;
  name?: string;
  /** Context window in tokens, when the provider reports it. */
  contextLength?: number;
}

/** What an image connection's backend can do. */
export interface ImageCapabilities {
  img2img: boolean;
  inpaint: boolean;
  upscale: boolean;
  interrogate: boolean;
  negative: boolean;
  steps: boolean;
  samplers: boolean;
  seed: boolean;
  denoise: boolean;
  promptStyle: 'natural' | 'tags';
  /** Takes an OpenPose skeleton via `images.generate`'s `pose` param. */
  pose?: boolean;
}

/** One of the user's image connections — names only, never URLs or keys. */
export interface ImageConnection {
  id: string;
  name: string;
  backend: string;
  capabilities: ImageCapabilities;
  /** The connection behind the app's normal image profile. */
  isDefault: boolean;
  /** The user's saved image models on this connection (Settings → Models). */
  models: ConnectionModel[];
  /** The model Settings → Default Models assigns to the image task, when on this connection. */
  defaultModel?: string;
}

/** Provider-published defaults for a model. */
export interface ProviderDefaults {
  steps?: number;
  cfg?: number;
  sampler?: string;
  maxSteps?: number;
  maxCfg?: number;
}

/** Rich model metadata, when the provider exposes it. */
export interface ImageModelInfo {
  id: string;
  name?: string;
  slots?: ('generate' | 'edit' | 'upscale')[];
  inpaint?: boolean;
  resolutions?: string[];
  upscaleFactor?: { min: number; max: number };
  fixedFactor?: number;
  price?: number;
  params?: string[];
  maxImages?: number;
  maxInputImages?: number;
  defaults?: ProviderDefaults;
  aspectParam?: boolean;
  aspectRatios?: string[];
}

/** One generated image. */
export interface GeneratedImage {
  dataUrl: string;
  mime: string;
  seed?: number;
}

export interface LlmChatParams {
  /**
   * 1–200 messages, at most 400,000 characters of text in total (image data
   * does not count). V1 shapes or the v2 shapes — see LLMMessage.
   */
  messages: (ChatMessage | LLMMessage)[];
  /** 1–16384. */
  maxTokens?: number;
  /** 0–2. */
  temperature?: number;
  /** Stream the reply through onDelta as well as returning the full text. */
  stream?: boolean;
  /** Which of the user's text connections to use. */
  task?: 'creation' | 'utility' | 'scene_prompt';
  /** v2: run on this connection (see llm.connections). */
  connectionId?: string;
  /** v2: run this model. */
  model?: string;
  /** v2: a system prompt (system-role messages are folded in as well). */
  system?: string;
  /** v2: tools the model may call (max 64, 100 KB of JSON in total). */
  tools?: ToolDef[];
  /** v2: 'auto' (default), 'none' or 'required'. */
  toolChoice?: 'auto' | 'none' | 'required';
}

export interface LlmChatResult {
  text: string;
  finishReason?: string;
  /** v2: the tool calls the model asked for (absent on the v1 path). */
  toolCalls?: ToolCall[];
  /** v2: token usage, when the provider reports it. */
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    reasoning_tokens?: number;
    cached_tokens?: number;
  };
}

export interface ImageGenerateParams {
  /** 1–4000 characters. */
  prompt: string;
  /** Up to 2000 characters. */
  negativePrompt?: string;
  /** 256–2048, default 1024. */
  width?: number;
  height?: number;
  /** v2 fields — any of them routes the call through the full image engine. */
  connectionId?: string;
  model?: string;
  /** 1–200. */
  steps?: number;
  /** 0–50. */
  cfg?: number;
  sampler?: string;
  /** -1 (random) to 2147483647. */
  seed?: number;
  /** 1–8 images. */
  count?: number;
  /** v2: an OpenPose skeleton data URL (backends with capabilities.pose). */
  pose?: string;
}

export interface ImageGenerateResult {
  dataUrl: string;
  mime: string;
  /** Every generated image; the v1 path returns exactly one. */
  images: GeneratedImage[];
}

export interface ImageEditParams {
  connectionId?: string;
  model?: string;
  /** png, jpeg or webp data URL, max 20 MB decoded. */
  image: string;
  /** 0–1, how much to change the image. Required. */
  denoise: number;
  /** Inpaint mask (white = repaint); needs capabilities.inpaint. */
  mask?: string;
  /** Reference mode: image is a reference, not a canvas. */
  reference?: boolean;
  /** Up to 8 extra reference images. */
  references?: string[];
  /** 1–4000 characters. */
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  seed?: number;
  count?: number;
}

export interface ImageEditResult {
  images: GeneratedImage[];
}

export interface ImageUpscaleParams {
  connectionId?: string;
  model?: string;
  /** png, jpeg or webp data URL, max 20 MB decoded. */
  image: string;
  /** 1–8. */
  scale: number;
}

export interface ImageUpscaleResult {
  dataUrl: string;
  mime: string;
  seed?: number;
}

export interface ImageInterrogateParams {
  connectionId?: string;
  /** png, jpeg or webp data URL, max 20 MB decoded. */
  image: string;
}

export interface ImageInterrogateResult {
  text: string;
}

export interface BlobMeta {
  key: string;
  size: number;
  mime: string;
  updatedAt: number;
}

export interface BlobGetResult extends BlobMeta {
  dataUrl: string;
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

/** One NPC or location of a world card, with its image when it has one. */
export interface CardImageEntry {
  id: string;
  name: string;
  /** The NPC's short description, or the location's description. */
  description: string;
  /** The entry's visual tags, when it has any. */
  visualTags?: string;
  /** Image as a data URL, when the entry has a readable one. */
  image?: string;
  /** 'card': prewritten on the card; 'chat': discovered in one of its chats. */
  source: 'card' | 'chat';
  /** Chat entries only: the chat the entry was discovered in. */
  chatId?: string;
  chatTitle?: string;
}

export interface CardsImagesResult {
  /** The card's portrait as a data URL, when it has one. */
  portrait?: string;
  npcs: CardImageEntry[];
  locations: CardImageEntry[];
}

export interface CardsSetImageParams {
  /** The card to patch. */
  id: string;
  target: 'portrait' | 'npc' | 'location';
  /** Required for 'npc' and 'location': the entry's id (see cards.images). */
  targetId?: string;
  /**
   * Patch this chat's discovered NPCs/locations instead of the card's own.
   * The chat must belong to the card; needs the chat.read permission too.
   */
  chatId?: string;
  /** png, jpeg or webp image data URL (max 10 MB decoded). */
  image: string;
}

/** A standalone lorebook summary, as `lorebooks.list` returns it. */
export interface LorebookSummary {
  id: string;
  name: string;
  description: string;
  entryCount: number;
  updatedAt: number;
}

/** One entry of a standalone lorebook. */
export type LorebookEntryData = {
  id: string;
  name: string;
  keys: string[];
  content: string;
  enabled: boolean;
  priority: number;
  constant: boolean;
};

/** A standalone lorebook's full data (`lorebooks.get`/`lorebooks.save`). */
export interface LorebookData {
  name: string;
  description: string;
  entries: LorebookEntryData[];
}

export interface LorebooksGetResult {
  id: string;
  book: LorebookData;
}

export interface LorebooksSaveParams {
  /** Update this lorebook instead of creating a new one. */
  id?: string;
  book: LorebookData;
}

export interface LorebooksSaveResult {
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
// API v3 types (hosts with apiVersion >= 3: background addons, slots, events).
// ---------------------------------------------------------------------------

/** Text jobs that can have a Default Models choice. */
export type TextTask = 'chat' | 'chat_spicy' | 'utility' | 'creation' | 'lorebook' | 'scene_prompt';

/** One task's default target; only ids and model names, never URLs or keys. */
export interface TextTaskDefault {
  connectionId: string;
  model: string;
}

/** The default target for every text task, or null when unavailable. */
export type TextTaskDefaults = Record<TextTask, TextTaskDefault | null>;

/** Every pipeline slot name this SDK knows, used by the mock host. */
export const SLOT_NAMES = [
  'summary',
  'memory.extract',
  'memory.recall',
  'memory.embed',
  'memory.keywords',
  'relations',
  'scene.prompt',
  'threads',
  'storyPlan.create',
  'storyPlan.check',
  'clock',
  'discovery',
  'presence',
  'prompt.block',
  'lorebook.match',
  'speaker.pick',
  'impersonate',
  'scene.trigger',
  'backdrop.prompt',
  'reply.post',
  'prompt.final',
  'card.assist',
  'world.convert',
  'import.format',
] as const;

/** A pipeline slot a background addon can take over. */
export type SlotName = (typeof SLOT_NAMES)[number];

/** Fields every slot input carries (added by the host's slot runner). */
export interface SlotInputBase {
  /** The chat the slot runs for, or null when no chat is open. */
  chatId: string | null;
  /** The addon's effective settings: declared defaults plus the stored values. */
  settings: Record<string, unknown>;
}

/** One memory as slot inputs see it. */
export interface SlotMemory {
  id: string;
  content: string;
  keywords: string[];
}

/** In-story time, as the clock and prompt.block slots pass it (host StoryTime). */
export interface StoryTime {
  month: string;
  day: number;
  weekday: string;
  /** Clock time in the story, "HH:MM" (24h). */
  time: string;
  /** Ready-to-show "Month - Day(n) - Weekday - Time" label. */
  label: string;
}

/** A story thread, as the threads slot input carries it (host StoryThread). */
export interface StoryThread {
  id: string;
  title: string;
  status: 'open' | 'resolved' | 'dropped' | 'faded';
  /** Pinned threads are pushed back into the story soon. */
  pinned?: boolean;
  /** Branch length when the thread was opened or last advanced. */
  touched_at_msg: number;
  created_at: number;
  updated_at: number;
  /** The addon extension that created this thread, when a pipeline slot provided it. */
  by_addon?: string;
}

/** One step of a planned story arc (host StoryPlanStep). */
export interface StoryPlanStep {
  id: string;
  /** Short title; shown once the story reaches the step. */
  title: string;
  /** What should happen in this step. */
  detail: string;
  /** Rough in-story length ("about half a day"). */
  duration: string;
  /** The same estimate in minutes, for tracking against the story clock. */
  duration_minutes: number;
}

/** A planned story arc (host StoryPlan). Progress is tracked per reply, not here. */
export interface StoryPlan {
  id: string;
  /** The kind of story agreed on, one or two sentences. */
  premise: string;
  steps: StoryPlanStep[];
  created_at: number;
  /** Story clock when the plan was made (the first step starts here). */
  started_at?: StoryTime;
  /** The addon extension that wrote this plan, when a pipeline slot provided it. */
  by_addon?: string;
}

/** One NPC or location in a world.convert draft. */
export interface WorldDraftEntry {
  name: string;
  description: string;
}

/** The world draft returned by world.convert. The host drops names matching the character or persona. */
export interface WorldDraft {
  name: string;
  premise: string;
  rules: string;
  npcs: WorldDraftEntry[];
  locations: WorldDraftEntry[];
}

/** One message in an addon-claimed import. The host supplies created_at when it is omitted. */
export interface ImportedMessage {
  role: 'user' | 'assistant';
  name: string;
  content: string;
  created_at?: number;
}

/** A chat returned by import.format. The host sets format and fills missing defaults. */
export interface ImportedChat {
  format?: 'jsonl' | 'text' | 'addon';
  title?: string;
  userName?: string;
  characterName?: string;
  messages: ImportedMessage[];
}

/** The input of each slot, passed to the handler registered with mz.slots.handle. */
export interface SlotInputs {
  summary: SlotInputBase & {
    previousSummary: string;
    /** The recent messages as "Speaker: text" lines. */
    recentTranscript: string;
    /** The chat's summary length target in words. */
    maxWords: number;
    messageCount: number;
  };
  'memory.extract': SlotInputBase & {
    recentTranscript: string;
    existingMemories: SlotMemory[];
    messageCount: number;
  };
  'memory.recall': SlotInputBase & {
    /** The recent messages as "role: text" lines — the query to recall for. */
    recentText: string;
    memories: (SlotMemory & { pinned: boolean })[];
    /** How many non-pinned memories the reply may use. */
    limit: number;
    /** Meaning scores per memory id from the memory.embed step, or null. */
    similarity: Record<string, number> | null;
  };
  'memory.embed': SlotInputBase & {
    /** The recent messages as "role: text" lines, cut to the last 4000 characters. */
    query: string;
    /** The non-pinned memories (pinned ones are always included anyway). */
    memories: SlotMemory[];
  };
  'memory.keywords': SlotInputBase & {
    memories: SlotMemory[];
  };
  relations: SlotInputBase & {
    userName: string;
    worldName: string;
    people: { name: string; previous: string }[];
    previousProgress: string;
    recentTranscript: string;
  };
  'scene.prompt': SlotInputBase & {
    /** The moment to depict (the story model's own scene_image prompt). */
    moment: string;
    recentText: string;
    /** Everyone who can be on screen, described by look. */
    cast: { name: string; look: string }[];
    persona: { name: string; look: string };
    location: { name: string; description: string } | null;
    artStyle: { id: string; label: string; prompt: string } | null;
    imageBackend: string;
    /** True when the image backend wants tag-style prompts. */
    tagBased: boolean;
  };
  threads: SlotInputBase & {
    /** The chat's story threads as the host tracks them. */
    threads: StoryThread[];
    /** Titles this reply opened, resolved or dropped (from the reply's tags). */
    opened: string[];
    resolved: string[];
    dropped: string[];
    reply: string;
    /** The active branch length in messages. */
    branchLength: number;
    /** The chat's open-thread limit. */
    maxOpen: number;
  };
  'storyPlan.create': SlotInputBase & {
    /** The card's story/creator notes and scenario. */
    story: string;
    /** The arc's answers-so-far, one per asked question. */
    questions: string[];
    /** The user's answers, or null when they skipped them. */
    answers: string | null;
  };
  'storyPlan.check': SlotInputBase & {
    plan: StoryPlan;
    /** The step this reply is checked against (the same object as `step`). */
    stepIndex: number;
    step: StoryPlanStep;
    reply: string;
    storyTime: StoryTime | null;
    /** The reply carried a <plan_step_done/> tag. */
    tagSaysDone: boolean;
    /** The step was already pushed to a later reply once. */
    pushed: boolean;
  };
  clock: SlotInputBase & {
    previousTime: StoryTime | null;
    /** The <story_time/> tag the reply carried, or null. */
    taggedTime: StoryTime | null;
    reply: string;
    /** True when this is the chat's opening reply. */
    opening: boolean;
  };
  discovery: SlotInputBase & {
    reply: string;
    /** The scene description from the card, when there is one. */
    context?: string;
    knownNames: string[];
    knownPlaces: string[];
    personaName: string;
    /** Names already scanned this turn (deduplicate against them). */
    candidates: string[];
    /** The speaker names seen in this reply. */
    speakers: string[];
  };
  presence: SlotInputBase & {
    roster: { id: string; name: string; active: boolean; source: 'card' | 'chat' }[];
    recentText: string;
  };
  'prompt.block': SlotInputBase & {
    recentText: string;
    cardName: string;
    personaName: string;
    storyTime: StoryTime | null;
    location: string | null;
  };
  'lorebook.match': SlotInputBase & {
    entries: {
      id: string;
      keys: string[];
      content: string;
      enabled: boolean;
      name?: string;
      priority?: number;
      constant?: boolean;
    }[];
    recentText: string;
    /** How many recent messages to scan for keys. */
    scanDepth: number;
  };
  'speaker.pick': SlotInputBase & {
    /** The characters or active roster NPCs that can speak. */
    cast: { name: string; active: boolean }[];
    /** The last four branch messages as "Speaker: text" blocks. */
    recentText: string;
    personaName: string;
    location: string | null;
    direction: string | null;
  };
  impersonate: SlotInputBase & {
    draft: string;
    /** The last six branch messages as "Speaker: text" blocks. */
    recentText: string;
    personaName: string;
    personaBio: string;
  };
  'scene.trigger': SlotInputBase & {
    assistantCount: number;
    everyN: number;
    aiScenePrompt: string | null;
    aiEnabled: boolean;
    repliesSinceImage: number;
    hasEarlierImage: boolean;
    minGap: number;
    reply: string;
  };
  'backdrop.prompt': SlotInputBase & {
    location: { name: string; description: string; visualTags: string };
    worldVisualTags: string;
    imageBackend: string;
    /** True when the image backend wants tag-style prompts. */
    tagBased: boolean;
  };
  'reply.post': SlotInputBase & {
    /** This slot always runs for a chat. */
    chatId: string;
    /** The current reply text; each chain provider receives the previous result. */
    text: string;
    speaker: string | null;
    /** The last four branch messages as "Speaker: text" blocks. */
    recentText: string;
    personaName: string;
  };
  'prompt.final': SlotInputBase & {
    /** This slot always runs for a chat. */
    chatId: string;
    /** The complete prompt, including cards and chat history. */
    messages: ChatMessage[];
    model: string;
    spicy: boolean;
  };
  /** Persona assists reach the addon only when it also has personas.read. */
  'card.assist': SlotInputBase & {
    target: 'card' | 'persona';
    card: {
      name: string;
      type?: string;
      description?: string;
      personality?: string;
      scenario?: string;
      /** StoryCard.first_message, using the card-format field name. */
      first_mes?: string;
    };
    fieldName: string;
    currentValue: string;
    action: string;
    formattingRules: string | null;
  };
  'world.convert': SlotInputBase & {
    card: {
      name: string;
      nickname?: string;
      description: string;
      personality: string;
      scenario: string;
    };
    characterName: string;
    personaName: string;
    /** The exact summary/memories/threads text from worldDraftSources. */
    sources: string;
  };
  /**
   * Text files only. Providers run in the user's order; the first non-null chat wins.
   * Return { chat: null } for files you do not handle.
   */
  'import.format': SlotInputBase & {
    fileName: string;
    text: string;
  };
}

/**
 * The output of each slot handler. The host validates and cleans it: strings are
 * trimmed and cut to their limits, empty items dropped, embed scores clamped to
 * 0–1. A wrong shape makes the host fall back to its built-in step.
 */
export interface SlotOutputs {
  summary: { summary: string };
  'memory.extract': { memories: { content: string; keywords?: string[] }[] };
  'memory.recall': { ids: string[]; reasons?: Record<string, string> };
  'memory.embed': { scores: Record<string, number> };
  'memory.keywords': { keywords: Record<string, string[]> };
  relations: { relations: Record<string, string>; progress?: string };
  'scene.prompt': { prompt: string; negativePrompt?: string; keepArtStyle?: boolean };
  /** The host adds ids and timestamps to returned threads. */
  threads: { threads: { id?: string; title: string; status: 'open' | 'resolved' | 'dropped' | 'faded'; pinned?: boolean; touched_at_msg?: number; created_at?: number; updated_at?: number }[] };
  'storyPlan.create': {
    premise?: string;
    steps: { title: string; detail?: string; duration?: string; minutes?: number }[];
  };
  'storyPlan.check': { done: boolean };
  clock: { time: StoryTime | null };
  discovery: {
    npcs: { name: string; desc?: string; visual?: string }[];
    places: { name: string; desc?: string }[];
  };
  presence: { changes: { id: string; active: boolean }[] };
  'prompt.block': { text: string };
  'lorebook.match': { ids: string[] };
  'speaker.pick': { speaker: string | null };
  impersonate: { text: string };
  'scene.trigger': { illustrate: boolean };
  'backdrop.prompt': { prompt: string; negativePrompt?: string };
  /** Providers run as a chain in the user's order; each receives the previous text. */
  'reply.post': { text: string };
  'prompt.final': { messages: ChatMessage[] };
  'card.assist': { text: string };
  /** Draft names matching the character or persona are dropped by the host. */
  'world.convert': WorldDraft;
  /** The first non-null chat wins; return { chat: null } for files you do not handle. */
  'import.format': { chat: ImportedChat | null };
}

/** The pipeline events an extension can listen to, plus settings.changed. */
export interface EventPayloads {
  'chat.opened': { chatId: string; cardId: string };
  'message.added': { chatId: string; messageId: string; role: 'user' };
  'reply.finished': { chatId: string; messageId: string };
  'message.edited': { chatId: string; messageId: string };
  'message.deleted': { chatId: string; messageId: string };
  'chat.rewound': { chatId: string; messageCount: number };
  'summary.updated': { chatId: string; by: string | null };
  'memories.changed': { chatId: string; added: number };
  /** The addon's settings were changed in Settings or in a chat's Addons tab. */
  'settings.changed': { chatId: string | null };
}

/** Every event name mz.events.on accepts. */
export type EventName = keyof EventPayloads;

/** One memory as the memory methods see it (camelCase). */
export interface MemoryEntry {
  id: string;
  content: string;
  keywords: string[];
  pinned: boolean;
  source: 'auto' | 'manual';
  /** The extension that wrote it, when it was written by one. */
  addonId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryAddParams {
  chatId: string;
  /** 1–4000 characters. */
  content: string;
  /** Up to 20 strings of 1–60 characters each. */
  keywords?: string[];
  /** Pinned memories always go into a reply, unscored. */
  pinned?: boolean;
}

export interface MemoryUpdateParams {
  chatId: string;
  id: string;
  content?: string;
  keywords?: string[];
  pinned?: boolean;
}

export interface MemoryRemoveParams {
  chatId: string;
  id: string;
}

export interface ChatGetParams {
  chatId: string;
  /** 1–200, default 200. */
  limit?: number;
}

/** The chat's story state (mz.chat.state). */
export interface ChatState {
  summary: string;
  summaryMaxWords: number;
  /** The active branch length in messages. */
  messageCount: number;
  relations: { key: string; note: string; updatedAt: number }[];
}

export interface ChatSetStateParams {
  chatId: string;
  /** At most 20000 characters. */
  summary: string;
}

// ---------------------------------------------------------------------------
// The Mezzanine object.
// ---------------------------------------------------------------------------

export interface Mezzanine {
  readonly addonId: string;
  readonly permissions: string[];
  /** The sites the user granted (checked by net.fetch). */
  readonly network: string[];
  /** The host's API version: 3 on current Mezzanine, 2 or 1 on older hosts. */
  readonly apiVersion: number;
  /** True when running against the mock host (outside Mezzanine). */
  readonly isStandalone: boolean;

  /** True when the host's API version is at least `version` — feature-detect v2/v3 calls. */
  supports(version: number): boolean;

  /** Why the host opened the addon, or null when opened plainly. */
  context(): Promise<AddonContext | null>;
  /** Tell the host the addon is done; the host closes the view. */
  done(result?: unknown): Promise<void>;

  cards: {
    list(params?: { kind?: CardKind }): Promise<CardSummary[]>;
    get(id: string): Promise<CardGetResult>;
    save(params: CardsSaveParams): Promise<CardsSaveResult>;
    setPortrait(id: string, image: string): Promise<{ ok: true }>;
    /**
     * v2: a card's portrait plus its NPC and location entries (world cards).
     * Chat-discovered entries (source 'chat') appear only with chat.read too.
     */
    images(id: string): Promise<CardsImagesResult>;
    /**
     * v2: set a card portrait, an NPC portrait or a location backdrop.
     * Shows a toast with an Undo button in the app.
     */
    setImage(params: CardsSetImageParams): Promise<{ ok: true }>;
  };
  /**
   * Standalone lorebooks (Mezzanine 0.10.1+). list/get need lorebooks.read,
   * save needs lorebooks.write. Card-attached lorebooks are still read through
   * cards.get (data.character_book).
   */
  lorebooks: {
    list(): Promise<LorebookSummary[]>;
    get(id: string): Promise<LorebooksGetResult>;
    save(params: LorebooksSaveParams): Promise<LorebooksSaveResult>;
  };
  personas: {
    list(): Promise<PersonaSummary[]>;
  };
  chat: {
    current(): Promise<CurrentChat | null>;
    /** v3: any chat's visible branch, like current() but for a given chatId. */
    get(params: ChatGetParams): Promise<CurrentChat>;
    /** v3: the chat's story state — summary, relations, message count. Needs memory.read. */
    state(chatId: string): Promise<ChatState>;
    /** v3: write the chat's rolling summary (a state snapshot is stored too). Needs memory.write. */
    setState(params: ChatSetStateParams): Promise<{ ok: true }>;
  };
  /** v3: the chat's memories. list needs memory.read; add/update/remove need memory.write. */
  memory: {
    list(chatId: string): Promise<MemoryEntry[]>;
    add(params: MemoryAddParams): Promise<{ id: string }>;
    update(params: MemoryUpdateParams): Promise<{ ok: true }>;
    remove(params: MemoryRemoveParams): Promise<{ ok: true }>;
  };
  /** v3: the addon's own declared settings (no permission needed). */
  settings: {
    /** The effective settings for this addon, optionally for one chat. */
    get(chatId?: string): Promise<Record<string, unknown>>;
    /** Subscribe to setting changes; returns an unsubscribe function. */
    onChange(fn: (data: EventPayloads['settings.changed']) => void): () => void;
  };
  /** v3: pipeline events the manifest declares in `events` (plus settings.changed). */
  events: {
    on<K extends EventName>(name: K, fn: (data: EventPayloads[K]) => void): () => void;
  };
  /** v3: take over pipeline slots (the manifest declares them in `slots`). */
  slots: {
    /** v3: the slots this host knows (from the welcome). Older hosts that send no list give []. */
    available(): SlotName[];
    /** v3: whether this host knows the slot; false on hosts that send no list. */
    available(slot: string): boolean;
    /**
     * Register the handler for a slot; returns an unregister function. The host
     * calls the handler when the slot runs and falls back to its built-in step
     * when the handler throws, times out or returns an invalid output. Slot calls
     * that arrive before the handler registers are queued for up to 10 seconds.
     */
    handle<S extends SlotName>(
      slot: S,
      handler: (input: SlotInputs[S]) => SlotOutputs[S] | Promise<SlotOutputs[S]>
    ): () => void;
  };
  llm: {
    chat(
      params: LlmChatParams & {
        onDelta?: (delta: string) => void;
        signal?: AbortSignal;
      }
    ): Promise<LlmChatResult>;
    /** v2: the user's text connections (names only, never URLs or keys). */
    connections(): Promise<TextConnection[]>;
    /** v3: per-task default connection and model; feature-detect with supports(3). */
    taskDefaults(): Promise<TextTaskDefaults>;
    /** v2: the models of one text connection. */
    models(connectionId: string): Promise<TextModel[]>;
  };
  images: {
    generate(
      params: ImageGenerateParams & {
        signal?: AbortSignal;
        /** v2 engine calls: progress ticks (throttled by the host to ~4/s). */
        onProgress?: (fraction: number, preview?: string) => void;
      }
    ): Promise<ImageGenerateResult>;
    /** v2: the user's image connections with their capabilities. */
    connections(): Promise<ImageConnection[]>;
    /** v2: model ids, or rich info when detailed and the backend supports it. */
    models(params?: { connectionId?: string; detailed?: boolean }): Promise<string[] | ImageModelInfo[]>;
    /** v2: sampler names ([] when the backend does not list them). */
    samplers(connectionId?: string): Promise<string[]>;
    /** v2: upscaler names ([] when the backend does not list them). */
    upscalers(connectionId?: string): Promise<string[]>;
    /** v2: provider-published defaults for a model, or null. */
    modelDefaults(model: string, connectionId?: string): Promise<ProviderDefaults | null>;
    /** v2: img2img — edit, inpaint (mask) or reference mode. Needs capabilities.img2img. */
    edit(
      params: ImageEditParams & {
        signal?: AbortSignal;
        onProgress?: (fraction: number, preview?: string) => void;
      }
    ): Promise<ImageEditResult>;
    /** v2: upscale an image. Needs capabilities.upscale. */
    upscale(
      params: ImageUpscaleParams & {
        signal?: AbortSignal;
        onProgress?: (fraction: number, preview?: string) => void;
      }
    ): Promise<ImageUpscaleResult>;
    /** v2: caption an image. Needs capabilities.interrogate. */
    interrogate(params: ImageInterrogateParams & { signal?: AbortSignal }): Promise<ImageInterrogateResult>;
  };
  /** v2: large binary storage (50 MB per blob, 2 GB per addon). No permission needed. */
  blobs: {
    put(key: string, dataUrl: string): Promise<{ size: number }>;
    get(key: string): Promise<BlobGetResult | null>;
    remove(key: string): Promise<void>;
    list(prefix?: string): Promise<BlobMeta[]>;
    usage(): Promise<{ used: number; quota: number }>;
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
  onProgress?: (fraction: number, preview?: string) => void;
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

  // API v3: slot handlers, queued slot calls and event listeners.
  const slotHandlers = new Map<string, (input: unknown) => unknown | Promise<unknown>>();
  const eventListeners = new Map<string, Set<(data: unknown) => void>>();
  /** Slot calls that arrived before a handler for their slot registered. */
  const queuedSlots = new Map<
    string,
    { id: string; slot: string; input: unknown; timer: ReturnType<typeof setTimeout> }
  >();

  function postToHost(msg: Record<string, unknown>): void {
    window.parent.postMessage({ mz: MZ, ...msg }, '*');
  }

  async function answerSlot(id: string, slot: string, input: unknown): Promise<void> {
    const handler = slotHandlers.get(slot);
    if (!handler) return;
    try {
      const output = await handler(input);
      postToHost({ kind: 'slotResult', id, ok: true, output: output === undefined ? null : output });
    } catch (err) {
      postToHost({
        kind: 'slotResult',
        id,
        ok: false,
        error: { code: 'addon_error', message: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  function onEvent(name: string, fn: (data: never) => void): () => void {
    let set = eventListeners.get(name);
    if (!set) {
      set = new Set();
      eventListeners.set(name, set);
    }
    const listener = fn as (data: unknown) => void;
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  function handleSlotCall(id: unknown, slot: unknown, input: unknown): void {
    if (typeof id !== 'string' || typeof slot !== 'string') return;
    if (slotHandlers.has(slot)) {
      void answerSlot(id, slot, input);
      return;
    }
    if (queuedSlots.has(id)) return;
    // The host may call a slot right after the hello, before this addon registered
    // its handler. Queue the call for up to 10 s, then answer not_available.
    const timer = setTimeout(() => {
      queuedSlots.delete(id);
      postToHost({
        kind: 'slotResult',
        id,
        ok: false,
        error: { code: 'not_available', message: `No handler for ${slot}.` },
      });
    }, 10_000);
    queuedSlots.set(id, { id, slot, input, timer });
  }

  function handleEvent(name: unknown, data: unknown): void {
    if (typeof name !== 'string') return;
    const set = eventListeners.get(name);
    if (!set) return;
    for (const fn of [...set]) fn(data);
  }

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
    } else if (data.kind === 'event' && data.name === 'images.progress') {
      const progress = data.data as { callId?: string; fraction?: number; preview?: string } | null;
      if (progress && typeof progress.callId === 'string') {
        pending
          .get(progress.callId)
          ?.onProgress?.(
            typeof progress.fraction === 'number' ? progress.fraction : 0,
            typeof progress.preview === 'string' ? progress.preview : undefined
          );
      }
    } else if (data.kind === 'slot') {
      handleSlotCall(data.id, data.slot, data.input);
    } else if (data.kind === 'event') {
      // Pipeline events and settings.changed (llm.delta/images.progress are
      // matched to their calls above).
      handleEvent(data.name, data.data);
    }
  });

  function call(
    method: string,
    params: unknown,
    options: {
      timeoutMs?: number;
      signal?: AbortSignal;
      onDelta?: (delta: string) => void;
      onProgress?: (fraction: number, preview?: string) => void;
    } = {}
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
      pending.set(id, { resolve, reject, timer, onDelta: options.onDelta, onProgress: options.onProgress });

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

  const apiVersion = typeof welcome.apiVersion === 'number' ? welcome.apiVersion : 1;
  const hostSlots: string[] = Array.isArray(welcome.slots)
    ? welcome.slots.filter((slot: unknown): slot is string => typeof slot === 'string')
    : [];

  function available(): SlotName[];
  function available(slot: string): boolean;
  function available(slot?: string): SlotName[] | boolean {
    if (slot === undefined) return [...hostSlots] as SlotName[];
    return hostSlots.includes(slot);
  }

  const mz: Mezzanine = {
    addonId: String(welcome.addonId ?? ''),
    permissions: Array.isArray(welcome.permissions) ? (welcome.permissions as string[]) : [],
    network: Array.isArray(welcome.network) ? (welcome.network as string[]) : [],
    apiVersion,
    isStandalone: false,

    supports: (version) => apiVersion >= version,

    context: () => call('context.get', {}) as Promise<AddonContext | null>,
    done: (result?: unknown) => call('addon.done', result ?? null).then(() => undefined),

    cards: {
      list: (params) => call('cards.list', params ?? {}) as Promise<CardSummary[]>,
      get: (id) => call('cards.get', { id }) as Promise<CardGetResult>,
      save: (params) => call('cards.save', params) as Promise<CardsSaveResult>,
      setPortrait: (id, image) =>
        call('cards.setPortrait', { id, image }) as Promise<{ ok: true }>,
      images: (id) => call('cards.images', { id }) as Promise<CardsImagesResult>,
      setImage: (params) => call('cards.setImage', params) as Promise<{ ok: true }>,
    },
    lorebooks: {
      list: () => call('lorebooks.list', {}) as Promise<LorebookSummary[]>,
      get: (id) => call('lorebooks.get', { id }) as Promise<LorebooksGetResult>,
      save: (params) => call('lorebooks.save', params) as Promise<LorebooksSaveResult>,
    },
    personas: {
      list: () => call('personas.list', {}) as Promise<PersonaSummary[]>,
    },
    chat: {
      current: () => call('chat.current', {}) as Promise<CurrentChat | null>,
      get: (params) => call('chat.get', params) as Promise<CurrentChat>,
      state: (chatId) => call('chat.state', { chatId }) as Promise<ChatState>,
      setState: (params) => call('chat.setState', params) as Promise<{ ok: true }>,
    },
    memory: {
      list: (chatId) => call('memory.list', { chatId }) as Promise<MemoryEntry[]>,
      add: (params) => call('memory.add', params) as Promise<{ id: string }>,
      update: (params) => call('memory.update', params) as Promise<{ ok: true }>,
      remove: (params) => call('memory.remove', params) as Promise<{ ok: true }>,
    },
    settings: {
      get: (chatId) =>
        call('settings.get', chatId === undefined ? {} : { chatId }) as Promise<Record<string, unknown>>,
      onChange: (fn) => onEvent('settings.changed', fn),
    },
    events: {
      on: (name, fn) => onEvent(name, fn),
    },
    slots: {
      available,
      handle: (slot, handler) => {
        slotHandlers.set(slot, handler as (input: unknown) => unknown);
        // Flush the calls queued before this handler registered.
        for (const queued of [...queuedSlots.values()]) {
          if (queued.slot !== slot) continue;
          clearTimeout(queued.timer);
          queuedSlots.delete(queued.id);
          void answerSlot(queued.id, queued.slot, queued.input);
        }
        return () => {
          slotHandlers.delete(slot);
        };
      },
    },
    llm: {
      chat: ({ onDelta, signal, ...params }) =>
        call('llm.chat', params, {
          timeoutMs: LONG_TIMEOUT_MS,
          signal,
          onDelta: params.stream ? onDelta : undefined,
        }) as Promise<LlmChatResult>,
      connections: () => call('llm.connections', {}) as Promise<TextConnection[]>,
      taskDefaults: () => call('llm.taskDefaults', {}) as Promise<TextTaskDefaults>,
      models: (connectionId) => call('llm.models', { connectionId }) as Promise<TextModel[]>,
    },
    images: {
      generate: ({ signal, onProgress, ...params }) =>
        call('images.generate', params, { timeoutMs: LONG_TIMEOUT_MS, signal, onProgress }) as Promise<ImageGenerateResult>,
      connections: () => call('images.connections', {}) as Promise<ImageConnection[]>,
      models: (params) => call('images.models', params ?? {}) as Promise<string[] | ImageModelInfo[]>,
      samplers: (connectionId) =>
        call('images.samplers', connectionId ? { connectionId } : {}) as Promise<string[]>,
      upscalers: (connectionId) =>
        call('images.upscalers', connectionId ? { connectionId } : {}) as Promise<string[]>,
      modelDefaults: (model, connectionId) =>
        call('images.modelDefaults', connectionId ? { model, connectionId } : { model }) as Promise<ProviderDefaults | null>,
      edit: ({ signal, onProgress, ...params }) =>
        call('images.edit', params, { timeoutMs: LONG_TIMEOUT_MS, signal, onProgress }) as Promise<ImageEditResult>,
      upscale: ({ signal, onProgress, ...params }) =>
        call('images.upscale', params, { timeoutMs: LONG_TIMEOUT_MS, signal, onProgress }) as Promise<ImageUpscaleResult>,
      interrogate: ({ signal, ...params }) =>
        call('images.interrogate', params, { timeoutMs: LONG_TIMEOUT_MS, signal }) as Promise<ImageInterrogateResult>,
    },
    blobs: {
      put: (key, dataUrl) => call('blobs.put', { key, dataUrl }, { timeoutMs: LONG_TIMEOUT_MS }) as Promise<{ size: number }>,
      get: (key) => call('blobs.get', { key }, { timeoutMs: LONG_TIMEOUT_MS }) as Promise<BlobGetResult | null>,
      remove: (key) => call('blobs.remove', { key }).then(() => undefined),
      list: (prefix) => call('blobs.list', prefix ? { prefix } : {}) as Promise<BlobMeta[]>,
      usage: () => call('blobs.usage', {}) as Promise<{ used: number; quota: number }>,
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
