# Polylex

Polylex is a local-first Windows desktop reference for comparing how the same
word, symbol, or operator is used across programming languages and frameworks.
Each word can hold one meaning per language, with a description, code example,
gotcha, tags, and links between related meanings. Everything is stored in a
local SQLite database; there is no account and no network dependency.

Built with Tauri v2, Vue 3, TypeScript, Vite, and the Tauri SQL plugin.

## Features

- **Library:** live search across words and meanings, a language/framework
  filter, and keyboard navigation
- **Compare view:** a word's meanings side by side, with syntax-highlighted
  examples, gotcha notes, tags, and "Easily confused" / "Similar to" banners
- **Editor:** add or edit a word with several meanings, tags, and links between
  meanings, with validation and an unsaved-changes guard
- **Commands:** save terminal commands and whole setup sequences as ordered
  steps, with one-click copy, grouped by language, framework, or tool
- **Languages & Tools:** a dedicated page for every language, framework, and
  tool, with per-item word and command usage, search, type filters with counts,
  and buttons that open the Library or Commands list with that item's filter
  applied; tools are only used
  by commands
- **Settings:** appearance only; dark by default, with a light mode that is
  remembered between runs
- **Offline:** all data stays on your machine

## Install (Windows)

1. Run `Polylex_<version>_x64-setup.exe`. It installs for the current Windows
   user only and does not need admin rights.
2. The installer is not code-signed, so Windows SmartScreen may show "Windows
   protected your PC". Choose **More info**, then **Run anyway**.
3. Start Polylex from the Start Menu. To remove it, use Windows Settings >
   Apps > Installed apps. Uninstalling keeps your library (see Databases).

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl+K` | Focus search (Library, Commands, or Languages & Tools) |
| `Up` / `Down` | Move through the result list |
| `Enter` | Open the selected word |
| `Esc` | Clear the search, close a dialog, or go back |
| `Ctrl+S` | Save in the word or command editor |

## Prerequisites (Windows, for development)

- Node.js 20+ and npm
- Rust stable with the `x86_64-pc-windows-msvc` toolchain
- Visual Studio C++ Build Tools with the **Desktop development with C++**
  workload
- Microsoft Edge WebView2 Runtime (already included in Windows 11)

## Development

```powershell
cd polylex
npm install
npm run tauri dev
```

`npm run dev` starts only the Vite frontend in a browser tab, without the
database or window features. Use `npm run tauri dev` for the real app.

Checks:

```powershell
npm run typecheck          # Vue + TypeScript checking
npm run check:rust         # cargo check for the Tauri backend
npm run build              # typecheck and production frontend build
cargo fmt --manifest-path src-tauri\Cargo.toml -- --check
```

## Project structure

- `src/views/` holds the top-level screens: the Library, Commands, and
  Languages & Tools lists, the word and command pages, their shared editors
  (`WordEditorView`, `CommandEditorView`), and Settings.
- `src/components/` contains the reusable chrome: sidebar, page header,
  confirm dialogs, language chip and filter, and code blocks.
- `src/db/` contains the SQLite client, migrations, seed data, and the typed
  repositories for words, languages, commands, tags, and links.
- `src/stores/` holds the Pinia app store for theme, language filters, and the
  selected result in each section.
- `src-tauri/` is the Tauri v2 backend that loads the database and window.

## Notes

- Tools are stored in the `languages` table as `kind = 'framework'` with
  `is_tool = 1` because SQLite cannot alter the original `kind` CHECK
  constraint. The UI translates this back to the Tool type.
- A pair of meanings can have one relationship ("Similar to" or "Easily
  confused with"). Several relationships between the same two meanings would
  need a schema change.
- The Tauri identifier `com.polylex.app` ends in `.app`, so Tauri prints a
  warning about macOS bundles. It is harmless because the app targets Windows
  only.