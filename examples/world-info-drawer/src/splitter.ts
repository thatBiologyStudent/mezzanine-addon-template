/**
 * Drag splitter between the book list and the editor panel (desktop only;
 * the CSS hides it on narrow screens). The resulting book-panel width is
 * reported through `onResize` so the app can persist it in `mz.storage`.
 */
export interface SplitterOptions {
  /** The vertical drag handle element. */
  handle: HTMLElement;
  /** The panel being resized (the book list). */
  panel: HTMLElement;
  /** Called continuously while dragging, and once on release. */
  onResize: (width: number) => void;
  /** Called once when the drag ends, with the final width. */
  onCommit: (width: number) => void;
}

const MIN_WIDTH = 180;
const MIN_OTHER = 240;

export function initSplitter(options: SplitterOptions): void {
  const { handle, panel, onResize, onCommit } = options;
  let dragStartX = 0;
  let dragStartWidth = 0;
  let dragging = false;

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    dragging = true;
    dragStartX = event.clientX;
    dragStartWidth = panel.getBoundingClientRect().width;
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('wid-splitter-active');
    event.preventDefault();
  });

  handle.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const container = panel.parentElement;
    const maxWidth = container
      ? container.getBoundingClientRect().width - MIN_OTHER
      : Number.POSITIVE_INFINITY;
    const width = Math.min(
      Math.max(MIN_WIDTH, dragStartWidth + (event.clientX - dragStartX)),
      maxWidth
    );
    onResize(width);
  });

  const end = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('wid-splitter-active');
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    onCommit(panel.getBoundingClientRect().width);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
