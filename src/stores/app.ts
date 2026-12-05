import { defineStore } from "pinia";
import { languagesRepository, settingsRepository } from "../db/repositories";
import type { LanguageWithMeaningCount, Theme } from "../types/models";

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
    languagesLoaded: false,
    selectedLanguageId: null as number | null,
    searchQuery: "",
    selectedWordId: null as number | null,
    searchFocusPending: false,
  }),

  getters: {
    selectedLanguage(state): LanguageWithMeaningCount | null {
      return (
        state.languages.find((language) => language.id === state.selectedLanguageId) ??
        null
      );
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

    async loadLanguages(): Promise<void> {
      this.languagesLoaded = false;
      try {
        this.languages = await languagesRepository.list();
        if (
          this.selectedLanguageId !== null &&
          !this.languages.some((language) => language.id === this.selectedLanguageId)
        ) {
          this.selectedLanguageId = null;
          this.selectedWordId = null;
        }
      } finally {
        this.languagesLoaded = true;
      }
    },

    setSearchQuery(query: string): void {
      if (this.searchQuery === query) {
        return;
      }
      this.searchQuery = query;
      this.selectedWordId = null;
    },

    setLanguageFilter(languageId: number): void {
      if (
        this.selectedLanguageId === languageId ||
        !this.languages.some((language) => language.id === languageId)
      ) {
        return;
      }
      this.selectedLanguageId = languageId;
      this.selectedWordId = null;
    },

    clearLanguageFilter(): void {
      if (this.selectedLanguageId === null) {
        return;
      }
      this.selectedLanguageId = null;
      this.selectedWordId = null;
    },

    setSelectedWord(wordId: number | null): void {
      this.selectedWordId = wordId;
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
