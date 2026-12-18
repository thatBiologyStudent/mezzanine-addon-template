# ui/ — Mezzanine-styled building blocks

Optional, dependency-free helpers so an addon's UI matches the host app.
Nothing here is required: copy what you use, delete the rest.

- **`tokens.css`** — Mezzanine's colours, fonts and radii as CSS variables
  (`--mz-bg`, `--mz-surface`, `--mz-text`, `--mz-accent`, …). Import it once in
  your entry file. Remote font files are blocked by the addon CSP, so the font
  stacks fall back to system fonts; bundle a woff2 and `@font-face` it if you
  want the exact faces.
- **`components.ts`** — tiny DOM helpers that set inline styles from those
  variables (they work with or without Tailwind):
  - `button(label, { variant: 'primary' | 'secondary' | 'ghost', onClick, disabled })`
  - `field(label, input)` — a caption above a control
  - `inputElement(input)` — styles an `<input>`/`<select>`/`<textarea>` like
    Mezzanine's fields (amber focus border)
  - `card(...children)` — a bordered surface panel
  - `tabs(items, { active, onChange })` — returns `{ root, setActive }`

```ts
import '../ui/tokens.css';
import { button, card, field, inputElement } from '../ui/components';

const nameInput = inputElement(document.createElement('input'));
document.body.append(
  card(
    field('Your name', nameInput),
    button('Save', { onClick: () => console.log(nameInput.value) })
  )
);
```

The host also applies its live theme tokens as CSS variables on `<html>` when
your addon connects (see `applyTheme` in `sdk/mezzanine.ts`), so hard-coded
colours will not follow a future theme change — prefer the `--mz-*` variables.
