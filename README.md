# Polylex

A local-first Windows desktop app for comparing the same programming word across
languages and frameworks. This repository is currently at **phase 2**: the
permanent window chrome, sidebar, status bar, light/dark theme system, and
placeholder Library and Settings pages. The real Library, Compare, and Edit
screens arrive in later phases.

## Stack

- Tauri v2 (Windows)
- Vue 3 + TypeScript + Vite
- Vue Router + Pinia
- SQLite through `tauri-plugin-sql`
- npm

## Prerequisites

- Node.js 20+ and npm
- Rust stable with the `x86_64-pc-windows-msvc` toolchain
- Visual Studio C++ Build Tools (Desktop development with C++)
- Microsoft Edge WebView2 Runtime

## Commands

```powershell
cd C:\Users\Rey\Projects\Rust\polylex
npm install
npm run tauri dev
```

Other useful commands:

```powershell
npm run typecheck
npm run check:rust
npm run build
npm run tauri build
```

The app uses a custom 40px title bar, so the native window decorations are
disabled in `src-tauri/tauri.conf.json`. Window dragging uses
`data-tauri-drag-region`; minimize, maximize/restore, and close call the Tauri
window API. The app remains resizable from its edges and supports Windows
Win+Arrow window snapping.

## Interface

- `src/styles.css` owns every design token. Components use CSS custom
  properties only; the dark tokens are the `:root` defaults and light tokens
  live under `[data-theme="light"]`.
- Inter is bundled locally through `@fontsource/inter` (400 and 600) and IBM
  Plex Mono through `@fontsource/ibm-plex-mono` (400).
- `src/lib/languageColor.ts` maps the seeded dark language colors to their exact
  light-theme counterparts. Other colors are darkened in light mode until they
  reach at least 4.5:1 contrast on white.
- The cached theme is applied by a tiny inline script in `index.html` before the
  app mounts, then the database setting is loaded and remains the source of
  truth.

## Database

Migrations live in `src/db/migrations/` and are registered by the Rust side in
`src-tauri/src/lib.rs`. `tauri-plugin-sql` runs pending migrations when the
database is first loaded; SQLx's migration table prevents them from running
again.

Database files are created in the Tauri app config directory, normally:

- Development: `%APPDATA%\com.polylex.app\polylex-dev.db`
- Production: `%APPDATA%\com.polylex.app\polylex.db`

Development uses a separate file so seeded sample data can never make a
production build look non-empty.

The sample library is seeded **only** in development and only when both the
`languages` and `words` tables are empty. Production builds start with an empty
content database. The theme defaults to `dark` through
`settingsRepository.getTheme()` even though no settings row is inserted.

### Schema

- `languages` — unique case-insensitive names, hex color, kind, sort order
- `words` — unique case-insensitive text, kind, created/updated timestamps
- `meanings` — one per `(word_id, language_id)`, language deletion restricted,
  word deletion cascading
- `tags` — unique lowercase names
- `meaning_tags` — join table with cascading meaning/tag references
- `meaning_links` — symmetric `confused_with` / `similar_to` links; a pair is
  stored once and a unique expression index rejects the reverse order too
- `settings` — string key/value store, used for the `theme` setting

Search is a plain case-insensitive SQL `LIKE` over the word text and meaning
title/description. It is isolated in `src/db/search.ts` so it can be replaced by
FTS5 later.

## Project layout

```text
src/
  components/              title bar, sidebar, status bar, shared UI pieces
  db/
    migrations/            SQL migrations
    repositories/          typed repositories
    bootstrap.ts           load + development seed
    client.ts              database singleton and transaction bridge
    errors.ts              typed repository errors
    search.ts              single word-search SQL builder
    seed.ts                development-only seed
  lib/                     theme-aware language color helper
  router/                  Vue Router
  stores/                  Pinia stores
  types/                   shared TypeScript models
  views/                   Library and Settings placeholder pages
src-tauri/
  src/lib.rs               plugin registration and migrations
  src/transaction.rs       native transaction bridge
  capabilities/            Tauri permissions
```

## Repository layer

- `languagesRepository`: list with meaning counts, create, update, delete
- `wordsRepository`: filtered list, detail, create, update, delete, plus
  `createWithMeanings` / `updateWithMeanings`
- `meaningsRepository`: create/update/delete within a word, tags included
- `linksRepository`: add, remove, list from both link directions
- `settingsRepository`: get/set plus typed theme helpers

Multi-step writes use `runInTransaction()` in `src/db/client.ts`. Because
`tauri-plugin-sql` does not expose transactions to JavaScript, a small native
command in `src-tauri/src/transaction.rs` borrows the plugin's SQLite pool and
runs the statements on one connection. Any failure rolls back the whole batch.
