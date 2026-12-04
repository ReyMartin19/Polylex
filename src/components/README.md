# Shared components

- `TitleBar.vue` — custom 40px title bar with drag region and window controls.
- `AppSidebar.vue` — workspace navigation, language filter list, theme control.
- `StatusBar.vue` — local-library label and keyboard hint key caps.
- `ThemeControl.vue` — dark/light menu backed by the settings repository.
- `LanguageChip.vue` — colored dot plus themed language name on a chip surface.
- `LanguageFilter.vue` — listbox dropdown synced with the store's language filter.
- `KeyCap.vue` — small keyboard-key label used by the status bar and search input.
- `PageHeader.vue` — section label, 34px page title, and subtitle.
- `CodeExampleBlock.vue` — syntax-highlighted code example block with conditional line numbers.
- `ConfirmDeleteModal.vue` — focus-trapped delete confirmation dialog over the modal scrim.

All components use the CSS custom properties in `src/styles.css`; no design
color is hard-coded in a component.
