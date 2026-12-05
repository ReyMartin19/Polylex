# Polylex

Polylex is a local-first Windows desktop reference for comparing how the same
word, symbol, or operator is used across programming languages and frameworks.
Each word can hold one meaning per language, with descriptions, code examples,
gotchas, tags, and links between related meanings. Everything is stored in a
local SQLite database; there is no account or network dependency.

Built with Tauri v2, Vue 3, TypeScript, Vite, and the Tauri SQL plugin.

## Prerequisites (Windows)

- Node.js 20+ and npm
- Rust stable with the `x86_64-pc-windows-msvc` toolchain
- Visual Studio C++ Build Tools with the **Desktop development with C++**
  workload
- Microsoft Edge WebView2 Runtime

## Commands

Install dependencies and start the desktop app in development:

```powershell
cd C:\Users\Rey\Projects\Rust\polylex
npm install
npm run dev
```

`npm run dev` only starts Vite. To run the Tauri window against it, use:

```powershell
npm run tauri dev
```

Checks and builds:

```powershell
npm run typecheck          # Vue + TypeScript checking
npm run check:rust         # cargo check for the Tauri backend
npm run build              # typecheck and production frontend build
npm run tauri build        # production desktop bundle
```

For a faster debug build without installers:

```powershell
npm run tauri build -- --debug --no-bundle
```

Rust formatting:

```powershell
cargo fmt --manifest-path src-tauri\Cargo.toml -- --check
```

## Databases

The app keeps its SQLite files in the Tauri app config directory
(`%APPDATA%\com.polylex.app` on Windows):

| File | Used by |
| --- | --- |
| `polylex.db` | Production builds |
| `polylex-dev.db` | Development builds (`npm run tauri dev`) |

Development builds seed a small sample library when the dev database is empty.
Production builds start with the six starter languages and no saved words. The
two files are separate so development data can never leak into a production
build.

## Project structure

```text
polylex/
  src/
    components/        Reusable UI: shell, chips, dialogs, error states
    db/
      migrations/      SQL schema and starter-language migrations
      repositories/    Typed data access for words, languages, links, tags
      bootstrap.ts     Database startup and dev-only seeding
    lib/               Language colors and syntax highlighting helpers
    router/            Hash-history routes
    stores/            Pinia app state (theme, filters, selection)
    views/             Library, word entry/editor, Settings, not-found
    App.vue            Window shell and app-level error handling
    styles.css         Dark/light design tokens and global styles
  src-tauri/
    src/               Rust entry point and transaction command
    capabilities/      Tauri permissions for the main window
  screenshots/         Local verification screenshots (not committed)
```
