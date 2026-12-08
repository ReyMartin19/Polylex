import { defineStore } from "pinia";
import { languagesRepository, settingsRepository } from "../db/repositories";
import type { LanguageWithMeaningCount, Theme } from "../types/models";

export type AppSection = "library" | "commands";

const THEME_STORAGE_KEY = "polylex-theme";

function readCachedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function cacheTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The database remains the source of truth when storage is unavailable.
  }
}

function applyThemeToDocument(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export const useAppStore = defineStore("app", {
  state: () => ({
    theme: readCachedTheme() ?? ("dark" as Theme),
    themeLoaded: false,
    databaseError: null as string | null,
    languages: [] as LanguageWithMeaningCount[],
    activeSection: "library" as AppSection,
    selectedLanguageId: null as number | null,
    searchQuery: "",
    selectedWordId: null as number | null,
    commandsLanguageId: null as number | null,
    commandsSearchQuery: "",
    selectedCommandId: null as number | null,
    searchFocusPending: false,
  }),

  getters: {
    libraryLanguages(state): LanguageWithMeaningCount[] {
      return state.languages.filter((language) => language.kind !== "tool");
    },

    selectedLanguage(state): LanguageWithMeaningCount | null {
      return (
        state.languages.find((language) => language.id === state.selectedLanguageId) ??
        null
      );
    },

    selectedCommandsLanguage(state): LanguageWithMeaningCount | null {
      return (
        state.languages.find(
          (language) => language.id === state.commandsLanguageId,
        ) ?? null
      );
    },

    activeLanguageId(state): number | null {
      return state.activeSection === "commands"
        ? state.commandsLanguageId
        : state.selectedLanguageId;
    },

    activeSelectedLanguage(): LanguageWithMeaningCount | null {
      return this.activeSection === "commands"
        ? this.selectedCommandsLanguage
        : this.selectedLanguage;
    },

    languageCount(state): (language: LanguageWithMeaningCount) => number {
      return (language) =>
        state.activeSection === "commands"
          ? language.commandCount
          : language.meaningCount;
    },
  },

  actions: {
    applyTheme(theme: Theme): void {
      this.theme = theme;
      applyThemeToDocument(theme);
      cacheTheme(theme);
    },

    applyCachedTheme(): void {
      this.applyTheme(readCachedTheme() ?? "dark");
    },

    async loadTheme(): Promise<void> {
      const cached = readCachedTheme();
      if (cached) {
        this.applyTheme(cached);
      }

      try {
        this.applyTheme(await settingsRepository.getTheme());
      } catch (error) {
        console.error("Could not load the saved theme; keeping the current theme.", error);
        if (!cached) {
          this.applyTheme("dark");
        }
      } finally {
        this.themeLoaded = true;
      }
    },

    async setTheme(theme: Theme): Promise<void> {
      const previous = this.theme;
      this.applyTheme(theme);

      try {
        await settingsRepository.setTheme(theme);
      } catch (error) {
        this.applyTheme(previous);
        throw error;
      }
    },

    setActiveSection(section: AppSection): void {
      this.activeSection = section;
    },

    async loadLanguages(): Promise<void> {
      this.languages = await languagesRepository.list("all");
      const ids = new Set(this.languages.map((language) => language.id));

      if (this.selectedLanguageId !== null && !ids.has(this.selectedLanguageId)) {
        this.selectedLanguageId = null;
        this.selectedWordId = null;
      }
      if (this.commandsLanguageId !== null && !ids.has(this.commandsLanguageId)) {
        this.commandsLanguageId = null;
        this.selectedCommandId = null;
      }
    },

    setSearchQuery(query: string): void {
      if (this.searchQuery === query) {
        return;
      }
      this.searchQuery = query;
      this.selectedWordId = null;
    },

    setCommandsSearchQuery(query: string): void {
      if (this.commandsSearchQuery === query) {
        return;
      }
      this.commandsSearchQuery = query;
      this.selectedCommandId = null;
    },

    setLanguageFilter(languageId: number): void {
      if (!this.languages.some((language) => language.id === languageId)) {
        return;
      }

      if (this.activeSection === "commands") {
        if (this.commandsLanguageId === languageId) {
          return;
        }
        this.commandsLanguageId = languageId;
        this.selectedCommandId = null;
        return;
      }

      if (this.selectedLanguageId === languageId) {
        return;
      }
      this.selectedLanguageId = languageId;
      this.selectedWordId = null;
    },

    setLibraryLanguageFilter(languageId: number): void {
      if (!this.languages.some((language) => language.id === languageId)) {
        return;
      }
      this.selectedLanguageId = languageId;
      this.selectedWordId = null;
    },

    setCommandsLanguageFilter(languageId: number): void {
      if (!this.languages.some((language) => language.id === languageId)) {
        return;
      }
      this.commandsLanguageId = languageId;
      this.selectedCommandId = null;
    },

    clearLanguageFilter(): void {
      if (this.activeSection === "commands") {
        if (this.commandsLanguageId === null) {
          return;
        }
        this.commandsLanguageId = null;
        this.selectedCommandId = null;
        return;
      }

      if (this.selectedLanguageId === null) {
        return;
      }
      this.selectedLanguageId = null;
      this.selectedWordId = null;
    },

    setSelectedWord(wordId: number | null): void {
      this.selectedWordId = wordId;
    },

    setSelectedCommand(commandId: number | null): void {
      this.selectedCommandId = commandId;
    },

    requestSearchFocus(): void {
      this.searchFocusPending = true;
    },

    consumeSearchFocus(): boolean {
      if (!this.searchFocusPending) {
        return false;
      }
      this.searchFocusPending = false;
      return true;
    },
  },
});
