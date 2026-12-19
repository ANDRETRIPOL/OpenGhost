---
name: openghost-themes
description: Create, edit, and live-apply custom OpenGhost desktop themes (app shell, sidebar, panels, system buttons/accents, notes button, chat background, message bubbles, and CSS tokens). Use when the user asks to change OpenGhost colors, restyle the app, remove the yellow notes button, or make a custom theme.
---

# OpenGhost Live Themes

OpenGhost watches `~/OpenGhost/themes/` live. Any `.json` theme file you write there appears immediately in **Settings → Appearance → Custom themes**, and updating `~/OpenGhost/themes/active.json` applies the theme live across every OpenGhost window with no restart required.

## File locations

- Theme files: `~/OpenGhost/themes/<slug>.json` (lowercase slug matching `^[a-z0-9][a-z0-9_-]{0,63}$`, never `active.json`).
- Active theme state: `~/OpenGhost/themes/active.json`:
  ```json
  {
    "dark": "<theme-id-or-empty>",
    "light": "<theme-id-or-empty>"
  }
  ```

## Theme JSON schema

Every field inside `app`, `chat`, and `vars` is optional—include only what should override the base theme (`dark` or `light`). Colors can be `#rrggbb`, `rgb(...)`, or `rgba(...)`.

```json
{
  "id": "midnight-slate",
  "name": "Midnight Slate",
  "base": "dark",
  "app": {
    "bg": "#111318",
    "frame": ["rgba(72, 92, 130, 0.35)", "rgba(52, 62, 108, 0.28)", "rgba(48, 72, 92, 0.16)"],
    "rowActive": "#212633",
    "menuBg": "#1a1e28",
    "popoverBg": "#181c26",
    "controlHover": "#242938",
    "stageGround": "#13161e",
    "statsCard": "#1b1f2b",
    "accent": "neutral",
    "link": "#8ab8ff",
    "selection": "#7aa8f8",
    "notesBg": "linear-gradient(180deg, rgba(54, 58, 68, 0.68), rgba(38, 42, 50, 0.68))",
    "notesRim": "rgba(255, 255, 255, 0.16)",
    "notesFg": "rgba(255, 255, 255, 0.88)",
    "notesCountBg": "rgba(255, 255, 255, 0.88)",
    "notesCountFg": "#14161c",
    "notepadAccent": "#9aa8c4"
  },
  "chat": {
    "bg": "#161920",
    "composerBg": "#1c202a",
    "composerBorder": "#272c3a",
    "contourInner": "#212532",
    "bubbleBg": "#2a3346",
    "bubbleFg": "#eef3fb"
  },
  "vars": {
    "--composer-accent-rgb": "244, 246, 252",
    "--composer-on-accent-rgb": "16, 18, 24",
    "--danger-rgb": "255, 115, 105",
    "--success-rgb": "110, 205, 140"
  }
}
```

### Field guide

- `base`: `"dark"`, `"light"`, or `"both"`.
- `app.bg`: main window / sidebar backdrop (`--app-bg`).
- `app.frame`: `"none"` for a flat solid sidebar backdrop, a CSS gradient string, or an array of 1–3 `rgba(...)` stops for soft corner glows.
- `app.accent`:
  - Set `"neutral"` for clean monochrome frosted glass (removes the bright yellow Notes button and tones down accents).
  - Or set any `#rrggbb` color to tint the Notes button, notepad highlights, links, and text selection together (foreground ink contrast is computed automatically, or override via `app.accentFg`).
- `app.notesBg` / `app.notesRim` / `app.notesFg` / `app.notesCountBg` / `app.notesCountFg` / `app.notepadAccent`: fine-grained overrides for the top-left Notes pill and Notepad panel.
- `chat.bg`: chat surface (`--chat-bg`). On dark themes, `composerBg`, `composerBorder`, and `contourInner` automatically lift slightly from `chat.bg` unless explicitly overridden.
- `chat.bubbleBg` / `chat.bubbleFg`: user message bubble background and text color (`bubbleFg` auto-computes high-contrast ink if omitted).
- `chat.pictureDim`: optional number `0`–`92` (%) overriding chat backdrop dimming veil (`--chat-picture-dim`).
- `chat.textContrast`: optional number `0`–`100` (%) boosting text opacity and subtle readability shadow over colorful or photo backgrounds.
- `vars`: optional map of raw CSS custom properties (`--*`) for deeper tweaks (e.g. `--stats-1`..`--stats-4`, `--s0`..`--s7`, `--fg-rgb`, `--glow-rgb`). Values must not contain `;`, `{`, `}`, or `url(`.

## Workflow

1. Read `~/OpenGhost/themes/active.json` first if it exists, so you preserve the other mode (`dark` or `light`) when activating a theme.
2. Design a cohesive palette with clear separation between the three layers:
   - **App shell & panels** (`app.bg`, `app.frame`, menus/popovers/sidebar active row),
   - **System controls & accents** (`app.accent` / notes pill / links),
   - **Chat & user messages** (`chat.bg`, `chat.composerBg`, `chat.bubbleBg`, `chat.bubbleFg`).
3. Ensure strong readability: text contrast >= 7:1 on `chat.bubbleBg` and `chat.bg`, muted backgrounds rather than harsh neon fills unless explicitly requested.
4. Write the theme file to `~/OpenGhost/themes/<slug>.json`.
5. Update `~/OpenGhost/themes/active.json` to activate it for its `base` mode (or both if `base === "both"`). OpenGhost applies it live within ~150 ms.
6. If the user asks to tweak an existing theme, edit that theme's JSON in place—the watcher repaints automatically.
7. Tell the user the theme name and path in one short sentence. If they also asked to edit OpenGhost source CSS/JS directly, remind them they can click the top-right Reload button to apply code edits immediately.
