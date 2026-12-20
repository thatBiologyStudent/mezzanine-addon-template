/**
 * Host access layer: loading books from cards and standalone lorebooks and
 * saving them back.
 *
 * There is no per-entry patch API, so every change is a read-modify-write of
 * the whole card via `mz.cards.save` (card books) or of the whole lorebook
 * via `mz.lorebooks.save` (standalone books). Saves to the same book are
 * serialized through a per-book promise queue so two saves can never
 * interleave (the second read-modify-write would otherwise clobber the
 * first).
 */
import type { CharacterCard, LorebookData, LorebookSummary, Mezzanine } from '../sdk/mezzanine';
import { normalizeEntry, readBookEntries, serializeEntry, writeBookEntries, type Book } from './model';

/**
 * List every card (character and world) as a book, plus every standalone
 * lorebook. Cards without a `character_book` come back as empty books:
 * "Add entry" on such a book creates the lorebook on first save. Generated
 * NPC/location entries of world cards are filtered out by `readBookEntries`.
 * Hosts without the standalone-lorebooks API (or without lorebooks.read)
 * reject the list call; the addon degrades to card books only.
 */
export async function loadBooks(mz: Mezzanine): Promise<Book[]> {
  const summaries = await mz.cards.list();
  const results = await Promise.allSettled(
    summaries.map(async (summary): Promise<Book> => {
      const { card, kind } = await mz.cards.get(summary.id);
      const { entries, shape } = readBookEntries(card);
      return {
        source: 'card',
        cardId: summary.id,
        cardName: summary.name,
        kind,
        card,
        entriesShape: shape,
        entries,
        dirty: false,
        rev: 0,
      };
    })
  );
  const books: Book[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') books.push(result.value);
  }

  let lorebookSummaries: LorebookSummary[] = [];
  try {
    lorebookSummaries = await mz.lorebooks.list();
  } catch (err) {
    console.warn('[wid] mz.lorebooks.list failed; showing card books only', err);
  }
  const lorebookResults = await Promise.allSettled(
    lorebookSummaries.map(async (summary): Promise<Book> => {
      const { book } = await mz.lorebooks.get(summary.id);
      return {
        source: 'lorebook',
        cardId: summary.id,
        cardName: book.name || summary.name,
        kind: 'lorebook',
        book,
        entries: book.entries.map((e) => normalizeEntry(e)),
        dirty: false,
        rev: 0,
      };
    })
  );
  for (const result of lorebookResults) {
    if (result.status === 'fulfilled') books.push(result.value);
  }

  books.sort((a, b) => a.cardName.localeCompare(b.cardName));
  return books;
}

/** Re-read one book's entries from its last saved state (used by "discard"). */
export function reloadBookEntries(book: Book): void {
  if (book.source === 'card') {
    const { entries, shape } = readBookEntries(book.card);
    book.entries = entries;
    book.entriesShape = shape;
  } else {
    book.entries = book.book.entries.map((e) => normalizeEntry(e));
  }
  book.dirty = false;
  book.rev += 1;
}

const saveChains = new Map<string, Promise<unknown>>();

/**
 * Save a book: write the whole card back through `mz.cards.save`, or the
 * whole lorebook through `mz.lorebooks.save` for standalone books, serialized
 * per book. Resolves when the host has accepted the save; rejects with the
 * host's error otherwise. `dirty` is cleared only when no edit landed while
 * the save was in flight.
 */
export function saveBook(mz: Mezzanine, book: Book): Promise<void> {
  const previous = saveChains.get(book.cardId) ?? Promise.resolve();
  const revAtStart = book.rev;
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      if (book.source === 'card') {
        const card: CharacterCard = writeBookEntries(book.card, book.entries, book.entriesShape);
        await mz.cards.save({ id: book.cardId, card });
        book.card = card;
      } else {
        const data: LorebookData = {
          name: book.cardName,
          description: book.book.description,
          entries: book.entries.map(serializeEntry),
        };
        await mz.lorebooks.save({ id: book.cardId, book: data });
        book.book = data;
      }
      book.dirty = book.rev !== revAtStart;
    });
  saveChains.set(book.cardId, next);
  return next.finally(() => {
    if (saveChains.get(book.cardId) === next) saveChains.delete(book.cardId);
  });
}
