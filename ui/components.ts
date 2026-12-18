/**
 * Tiny DOM helpers styled like Mezzanine (amber primary #D99B3E on dark
 * surfaces). Dependency-free: they set inline styles from ui/tokens.css
 * variables, so they work with or without Tailwind. Import tokens.css once.
 */

type Variant = 'primary' | 'secondary' | 'ghost';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  for (const child of children) {
    node.append(child);
  }
  return node;
}

const baseButton: Partial<CSSStyleDeclaration> = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px',
  borderRadius: 'var(--mz-radius)',
  padding: '8px 14px',
  fontFamily: 'var(--mz-font-sans)',
  fontSize: '12px',
  fontWeight: '600',
  cursor: 'pointer',
  border: '1px solid transparent',
  transition: 'background-color 120ms, color 120ms, border-color 120ms',
};

const variantStyles: Record<Variant, Partial<CSSStyleDeclaration>> = {
  primary: {
    backgroundColor: 'var(--mz-accent)',
    color: '#0B0B0D',
  },
  secondary: {
    backgroundColor: 'var(--mz-surface-2)',
    color: 'var(--mz-text-2)',
    border: '1px solid var(--mz-border-strong)',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--mz-text-3)',
  },
};

const hoverStyles: Record<Variant, Partial<CSSStyleDeclaration>> = {
  primary: { backgroundColor: 'var(--mz-accent-hover)' },
  secondary: { backgroundColor: 'var(--mz-surface-3)', color: 'var(--mz-text)' },
  ghost: { color: 'var(--mz-text)' },
};

export interface ButtonOptions {
  variant?: Variant;
  onClick?: (event: MouseEvent) => void;
  disabled?: boolean;
  title?: string;
}

export function button(label: string, opts: ButtonOptions = {}): HTMLButtonElement {
  const variant = opts.variant ?? 'primary';
  const btn = el('button', { ...baseButton, ...variantStyles[variant] }, label);
  btn.type = 'button';
  if (opts.title) btn.title = opts.title;
  if (opts.disabled) {
    btn.disabled = true;
    btn.style.opacity = '0.5';
    btn.style.cursor = 'default';
  }
  btn.addEventListener('mouseenter', () => {
    if (!btn.disabled) Object.assign(btn.style, hoverStyles[variant]);
  });
  btn.addEventListener('mouseleave', () => {
    if (!btn.disabled) Object.assign(btn.style, variantStyles[variant]);
  });
  if (opts.onClick) btn.addEventListener('click', opts.onClick);
  return btn;
}

/** A labelled form row: caption above the control. */
export function field(label: string, input: HTMLElement): HTMLDivElement {
  const caption = el(
    'div',
    {
      fontSize: '11px',
      fontWeight: '500',
      color: 'var(--mz-text-3)',
      marginBottom: '4px',
    },
    label
  );
  return el('div', { display: 'flex', flexDirection: 'column' }, caption, input);
}

/** Style an <input>/<select>/<textarea> like Mezzanine's fields. */
export function inputElement<T extends HTMLElement>(input: T): T {
  Object.assign(input.style, {
    backgroundColor: 'var(--mz-bg)',
    color: 'var(--mz-text)',
    border: '1px solid var(--mz-border-strong)',
    borderRadius: 'var(--mz-radius)',
    padding: '7px 10px',
    fontSize: '12px',
    fontFamily: 'var(--mz-font-sans)',
    outline: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  input.addEventListener('focus', () => {
    input.style.borderColor = 'var(--mz-accent)';
  });
  input.addEventListener('blur', () => {
    input.style.borderColor = 'var(--mz-border-strong)';
  });
  return input;
}

/** A bordered surface panel. */
export function card(...children: (Node | string)[]): HTMLDivElement {
  return el(
    'div',
    {
      backgroundColor: 'var(--mz-surface)',
      border: '1px solid var(--mz-border)',
      borderRadius: 'var(--mz-radius-lg)',
      padding: '16px',
    },
    ...children
  );
}

export interface TabItem {
  id: string;
  label: string;
}

/** A row of tab buttons; returns { root, setActive }. */
export function tabs(
  items: TabItem[],
  opts: { active: string; onChange: (id: string) => void }
): { root: HTMLDivElement; setActive: (id: string) => void } {
  const root = el('div', { display: 'flex', gap: '4px', flexWrap: 'wrap' });
  const buttons = new Map<string, HTMLButtonElement>();

  const setActive = (id: string) => {
    for (const [itemId, btn] of buttons) {
      const active = itemId === id;
      btn.style.backgroundColor = active ? 'var(--mz-surface-3)' : 'transparent';
      btn.style.color = active ? 'var(--mz-text)' : 'var(--mz-text-3)';
    }
  };

  for (const item of items) {
    const btn = button(item.label, {
      variant: 'ghost',
      onClick: () => {
        setActive(item.id);
        opts.onChange(item.id);
      },
    });
    btn.style.padding = '6px 12px';
    buttons.set(item.id, btn);
    root.append(btn);
  }
  setActive(opts.active);
  return { root, setActive };
}
