/** Small shared DOM helpers for the views (inline SVG only — no icon fonts). */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Chevron icon; `expanded` points down, otherwise right. */
export function chevronIcon(expanded: boolean): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', expanded ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** A labelled checkbox row with a >=40px touch target. */
export function checkboxRow(
  label: string,
  checked: boolean,
  onChange: (checked: boolean) => void
): HTMLLabelElement {
  const labelEl = document.createElement('label');
  labelEl.className = 'wid-check';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  const span = document.createElement('span');
  span.textContent = label;
  labelEl.append(input, span);
  return labelEl;
}

/** A colored tag pill. */
export function tagPill(name: string, color: string, active = false): HTMLSpanElement {
  const pill = document.createElement('span');
  pill.className = active ? 'tag-pill active' : 'tag-pill';
  pill.style.backgroundColor = color;
  pill.textContent = name;
  return pill;
}
