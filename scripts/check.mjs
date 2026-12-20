#!/usr/bin/env node
// Validates manifest.json with the same rules as Mezzanine's Rust validator
// (src-tauri/src/addons/manifest.rs) plus the package limits from install.rs,
// and checks the built dist/ folder. The v1 manifest fields are checked here;
// for the API v2 extension fields this script checks background/slots/events
// and the settings' slot field with the same rules as the app, and the app
// validates the remaining extension-field rules too.
// Plain-language errors; exit code 1 on any.
//
// Usage: node scripts/check.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

export const KNOWN_PERMISSIONS = [
  'llm.chat',
  'images.generate',
  'cards.read',
  'cards.write',
  'lorebooks.read',
  'lorebooks.write',
  'personas.read',
  'chat.read',
  'memory.read',
  'memory.write',
  'pipeline.provide',
  'prompt.write',
];

/** manifest.rs KNOWN_SLOTS: slots a background addon can provide (API v2). */
export const KNOWN_SLOTS = [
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
];

/** manifest.rs KNOWN_EVENTS: events a background addon can subscribe to (API v2). */
export const KNOWN_EVENTS = [
  'chat.opened',
  'message.added',
  'reply.finished',
  'message.edited',
  'message.deleted',
  'chat.rewound',
  'summary.updated',
  'memories.changed',
];

/** manifest.rs slot_permissions: the permissions a slot needs besides pipeline.provide. */
export const SLOT_PERMISSIONS = {
  summary: ['chat.read', 'memory.write'],
  'memory.extract': ['chat.read', 'memory.write'],
  'memory.recall': ['memory.read'],
  'memory.embed': ['memory.read'],
  'memory.keywords': ['memory.read', 'memory.write'],
  relations: ['chat.read', 'memory.write'],
  'scene.prompt': ['chat.read'],
  threads: ['chat.read', 'memory.write'],
  'storyPlan.create': ['chat.read', 'memory.write'],
  'storyPlan.check': ['chat.read', 'memory.write'],
  clock: ['chat.read', 'memory.write'],
  discovery: ['chat.read', 'memory.write'],
  presence: ['chat.read', 'memory.write'],
  'prompt.block': ['chat.read', 'prompt.write'],
  'lorebook.match': ['chat.read', 'prompt.write'],
  'speaker.pick': ['chat.read'],
  impersonate: ['chat.read'],
  'scene.trigger': ['chat.read'],
  'backdrop.prompt': ['chat.read'],
  'reply.post': ['chat.read', 'prompt.write'],
  'prompt.final': ['chat.read', 'prompt.write'],
  'card.assist': ['cards.read'],
  'world.convert': ['chat.read', 'memory.read', 'cards.read'],
  'import.format': [],
};

// install.rs: pub const MAX_UNPACKED_BYTES = 50 MB; MAX_ENTRIES = 2000.
export const MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
export const MAX_ENTRIES = 2000;

const ID_RE = /^[a-z0-9]+(\.[a-z0-9-]+)+$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** manifest.rs validate_id. */
function checkId(id, errors) {
  if (typeof id !== 'string' || id.length === 0 || id.length > 100 || !ID_RE.test(id)) {
    errors.push(`id "${id}" must be a lowercase reverse-domain like com.example.addon (max 100 characters)`);
  }
}

/** manifest.rs parse_semver (format only; no comparison against the app version). */
function checkVersion(version, what, errors) {
  if (typeof version !== 'string' || !SEMVER_RE.test(version)) {
    errors.push(`${what} "${version}" must look like 1.2.3 (an optional -pre suffix is allowed)`);
  }
}

/** manifest.rs validate_network_host. */
function checkHost(host, errors) {
  if (typeof host !== 'string' || host.length === 0) {
    errors.push('network: empty host');
    return;
  }
  if (host === '*') {
    errors.push('network: "*" is not allowed; declare specific hosts.');
    return;
  }
  const bare = host.startsWith('*.') ? host.slice(2) : host;
  if (bare.length === 0 || bare.includes('*')) {
    errors.push(`network: "${host}" is not a valid hostname.`);
    return;
  }
  // Only hostname characters: rejects schemes (://), paths (/) and ports (:).
  if (!/^[A-Za-z0-9.-]+$/.test(bare)) {
    errors.push(`network: "${host}" must be a bare hostname (no scheme, path or port)`);
    return;
  }
  // IP addresses (IPv4 shape) except localhost.
  if (bare !== 'localhost' && /^[0-9.]+$/.test(bare)) {
    errors.push(`network: "${host}" is an IP address; only localhost is allowed`);
    return;
  }
  // Reserved Mezzanine addresses: anything under .localhost except plain localhost.
  if (host !== 'localhost' && host.endsWith('.localhost')) {
    errors.push(`network: "${host}" is a reserved Mezzanine address`);
  }
}

/** manifest.rs validate_relative_path. */
function checkRelativePath(value, what, errors) {
  if (typeof value !== 'string' || value.length === 0) {
    errors.push(`${what} must be a relative path inside the addon`);
    return;
  }
  if (value.includes('\0') || value.includes('\\') || value.startsWith('/')) {
    errors.push(`${what} "${value}" must be a relative path inside the addon`);
    return;
  }
  if (/^[A-Za-z]:/.test(value)) {
    errors.push(`${what} "${value}" must be a relative path inside the addon`);
    return;
  }
  if (value.split('/').some((seg) => seg === '..' || seg === '')) {
    errors.push(`${what} "${value}" must be a relative path inside the addon`);
  }
}

/** The manifest rules, mirroring Manifest::validate. Returns a list of errors. */
export function validateManifest(manifest) {
  const errors = [];
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    return ['manifest.json must contain a JSON object'];
  }
  checkId(manifest.id, errors);
  checkVersion(manifest.version, 'version', errors);
  if (manifest.apiVersion !== 1 && manifest.apiVersion !== 2) {
    errors.push('apiVersion must be 1 or 2 (this addon needs a newer Mezzanine)');
  }
  if (manifest.minMezzanine !== undefined) {
    checkVersion(manifest.minMezzanine, 'minMezzanine', errors);
    // The host also compares minMezzanine against the running app version;
    // that cannot be checked here.
  }
  if (typeof manifest.name !== 'string' || manifest.name.length === 0) {
    errors.push('name is required');
  }
  if (typeof manifest.author !== 'string' || manifest.author.length === 0) {
    errors.push('author is required');
  }
  for (const permission of manifest.permissions ?? []) {
    if (!KNOWN_PERMISSIONS.includes(permission)) {
      errors.push(
        `Unknown permission "${permission}". Valid permissions: ${KNOWN_PERMISSIONS.join(', ')}.`
      );
    }
  }
  for (const host of manifest.network ?? []) {
    checkHost(host, errors);
  }
  checkRelativePath(manifest.entry ?? 'index.html', 'entry', errors);
  if (manifest.icon !== undefined) {
    checkRelativePath(manifest.icon, 'icon', errors);
  }
  // Extension fields, mirroring manifest.rs validate_extensions.
  const usesExtensions =
    manifest.background === true ||
    (Array.isArray(manifest.slots) && manifest.slots.length > 0) ||
    (Array.isArray(manifest.events) && manifest.events.length > 0) ||
    (Array.isArray(manifest.settings) && manifest.settings.length > 0);
  if (usesExtensions && manifest.apiVersion !== 2) {
    errors.push('Set apiVersion to 2 to use background, slots, events or settings.');
  }
  if (
    ((Array.isArray(manifest.slots) && manifest.slots.length > 0) ||
      (Array.isArray(manifest.events) && manifest.events.length > 0)) &&
    manifest.background !== true
  ) {
    errors.push('Slots and events need "background": true.');
  }
  // Slots: known, unique, and every needed permission declared (manifest.rs validate_slots).
  const seenSlots = new Set();
  for (const slot of manifest.slots ?? []) {
    if (!KNOWN_SLOTS.includes(slot)) {
      errors.push(`Unknown slot "${slot}". Valid slots: ${KNOWN_SLOTS.join(', ')}.`);
      continue;
    }
    if (seenSlots.has(slot)) {
      errors.push(`Duplicate slot "${slot}".`);
    }
    seenSlots.add(slot);
    for (const permission of ['pipeline.provide', ...(SLOT_PERMISSIONS[slot] ?? [])]) {
      if (!(manifest.permissions ?? []).includes(permission)) {
        errors.push(`The slot "${slot}" needs the permission "${permission}".`);
      }
    }
  }
  // Events: known, and every needed permission declared (manifest.rs validate_events).
  for (const event of manifest.events ?? []) {
    if (!KNOWN_EVENTS.includes(event)) {
      errors.push(`Unknown event "${event}". Valid events: ${KNOWN_EVENTS.join(', ')}.`);
      continue;
    }
    const needed = ['chat.read'];
    if (event === 'summary.updated' || event === 'memories.changed') needed.push('memory.read');
    for (const permission of needed) {
      if (!(manifest.permissions ?? []).includes(permission)) {
        errors.push(`The event "${event}" needs the permission "${permission}".`);
      }
    }
  }
  // A setting's slot must be one of this manifest's own slots (manifest.rs validate_setting).
  for (const decl of manifest.settings ?? []) {
    if (decl && typeof decl === 'object' && decl.slot !== undefined && !seenSlots.has(decl.slot)) {
      errors.push(`Setting "${decl.id ?? '?'}" refers to unknown slot "${decl.slot}".`);
    }
  }
  return errors;
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push({ full, name: path.relative(base, full).split(path.sep).join('/') });
  }
  return out;
}

/** The dist/ checks, mirroring install.rs unpack limits. Returns a list of errors. */
export function validateDist(manifest, distDir) {
  const errors = [];
  if (!fs.existsSync(distDir)) {
    return ['no dist/ folder — Run `npm run build` first'];
  }
  const rootManifestPath = path.join(root, 'manifest.json');
  const distManifestPath = path.join(distDir, 'manifest.json');
  // The dev-server plugin emits the root manifest.json into dist at build time.
  // If it is missing or older than the root file, dist/ is stale.
  if (
    !fs.existsSync(distManifestPath) ||
    fs.statSync(rootManifestPath).mtimeMs > fs.statSync(distManifestPath).mtimeMs
  ) {
    errors.push('dist/ is missing or older than manifest.json — Run `npm run build` first');
  } else if (fs.readFileSync(rootManifestPath, 'utf8').trim() !== fs.readFileSync(distManifestPath, 'utf8').trim()) {
    errors.push(
      'dist/manifest.json differs from the project-root manifest.json — Run `npm run build` after editing manifest.json.'
    );
  }
  const files = walk(distDir);
  if (files.length > MAX_ENTRIES) {
    errors.push(`The addon has too many files (max ${MAX_ENTRIES}).`);
  }
  let total = 0;
  for (const file of files) {
    // No absolute paths, drive letters, backslashes or .. segments.
    if (
      file.name.startsWith('/') ||
      /^[A-Za-z]:/.test(file.name) ||
      file.name.includes('\\') ||
      file.name.split('/').some((seg) => seg === '..' || seg === '')
    ) {
      errors.push(`"${file.name}" is not a safe relative path inside the addon`);
    }
    total += fs.statSync(file.full).size;
  }
  if (total > MAX_UNPACKED_BYTES) {
    errors.push(`The addon is too large unpacked (max ${MAX_UNPACKED_BYTES / 1024 / 1024} MB).`);
  }
  const entry = manifest.entry ?? 'index.html';
  if (!files.some((f) => f.name === entry)) {
    errors.push(`entry "${entry}" does not exist in dist/`);
  }
  if (manifest.icon && !files.some((f) => f.name === manifest.icon)) {
    errors.push(`icon "${manifest.icon}" does not exist in dist/`);
  }
  return errors;
}

export function runChecks(opts = {}) {
  const manifestPath = path.join(root, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error('no manifest.json at the project root');
    process.exit(1);
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    console.error(`manifest.json is not valid JSON: ${err.message}`);
    process.exit(1);
  }
  const errors = [...validateManifest(manifest), ...validateDist(manifest, path.join(root, 'dist'))];
  if (errors.length > 0) {
    for (const error of errors) console.error(`manifest: ${error}`);
    process.exit(1);
  }
  if (!opts.quiet) {
    console.log(`manifest OK: ${manifest.id} ${manifest.version}`);
  }
  return manifest;
}

// Run as a script (not when imported by pack.mjs).
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  runChecks();
}
