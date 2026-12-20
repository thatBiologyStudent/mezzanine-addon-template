/**
 * Host access layer: loading books from cards and saving them back.
 *
 * There is no per-entry patch API and no card-delete API in Mezzanine, so
 * every change is a read-modify-write of the whole card via `mz.cards.save`.
 * Saves to the same card are serialized through a per-card promise queue so
 * two saves can never interleave (the second read-modify-write would
 * otherwise clobber the first).
 */
import type { CharacterCard, Mezzanine } from '../sdk/mezzanine';
import { readBookEntries, writeBookEntries, type Book } from './model';

/**
 * List every card (character and world) as a book. Cards without a
 * `character_book` come back as empty books: "Add entry" on such a book
 * creates the lorebook on first save. Generated NPC/location entries of world
 * cards are filtered out by `readBookEntries`.
 */
export async function loadBooks(mz: Mezzanine): Promise<Book[]> {
  const summaries = await mz.cards.list();
  const results = await Promise.allSettled(
    summaries.map(async (summary): Promise<Book> => {
      const { card, kind } = await mz.cards.get(summary.id);
      const { entries, shape } = readBookEntries(card);
      return {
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
  books.sort((a, b) => a.cardName.localeCompare(b.cardName));
  return books;
}

/** Re-read one card's entries from its last saved state (used by "discard"). */
export function reloadBookEntries(book: Book): void {
  const { entries, shape } = readBookEntries(book.card);
  book.entries = entries;
  book.entriesShape = shape;
  book.dirty = false;
  book.rev += 1;
}

const saveChains = new Map<string, Promise<unknown>>();

/**
 * Save a book: write the whole card back through `mz.cards.save`, serialized
 * per card. Resolves when the host has accepted the save; rejects with the
 * host's error otherwise. `dirty` is cleared only when no edit landed while
 * the save was in flight.
 */
export function saveBook(mz: Mezzanine, book: Book): Promise<void> {
  const previous = saveChains.get(book.cardId) ?? Promise.resolve();
  const revAtStart = book.rev;
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const card: CharacterCard = writeBookEntries(book.card, book.entries, book.entriesShape);
      await mz.cards.save({ id: book.cardId, card });
      book.card = card;
      book.dirty = book.rev !== revAtStart;
    });
  saveChains.set(book.cardId, next);
  return next.finally(() => {
    if (saveChains.get(book.cardId) === next) saveChains.delete(book.cardId);
  });
}
