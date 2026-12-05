<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import PageHeader from "../components/PageHeader.vue";
import LanguageFilter from "../components/LanguageFilter.vue";
import LanguageChip from "../components/LanguageChip.vue";
import KeyCap from "../components/KeyCap.vue";
import { wordsRepository } from "../db/repositories";
import { useAppStore } from "../stores/app";
import type { WordLanguage, WordSummary } from "../types/models";

type EmptyIcon = "library" | "search" | "filter";

interface EmptyState {
  icon: EmptyIcon;
  title: string;
  subtitle: string;
  action: string;
}

const appStore = useAppStore();
const router = useRouter();

const words = ref<WordSummary[]>([]);
const hasLoaded = ref(false);
const filterOpen = ref(false);
const searchInput = ref<HTMLInputElement | null>(null);

let requestCounter = 0;

const searchValue = computed({
  get: () => appStore.searchQuery,
  set: (value: string) => appStore.setSearchQuery(value),
});

const countLabel = computed(
  () => `${words.value.length} ${words.value.length === 1 ? "word" : "words"}`,
);

const languageById = computed(() => {
  const map = new Map<number, { name: string; color: string }>();
  for (const language of appStore.languages) {
    map.set(language.id, language);
  }
  return map;
});

function displayLanguage(language: WordLanguage): { name: string; color: string } {
  return languageById.value.get(language.id) ?? language;
}

const isEmpty = computed(() => hasLoaded.value && words.value.length === 0);

const emptyState = computed<EmptyState | null>(() => {
  if (!isEmpty.value) {
    return null;
  }

  const query = appStore.searchQuery.trim();
  const language = appStore.selectedLanguage;

  if (language) {
    return {
      icon: "filter",
      title: `No matches in ${language.name}`,
      subtitle: query
        ? `Search all languages to find matches for \u201C${query}\u201D.`
        : `No words in ${language.name} yet.`,
      action: "Clear language filter",
    };
  }

  if (query) {
    return {
      icon: "search",
      title: `No matches for \u201C${query}\u201D`,
      subtitle: "Try another word, symbol, or language.",
      action: "Clear search",
    };
  }

  return {
    icon: "library",
    title: "Your library is empty",
    subtitle: "Add a word, then save how it's used in each language.",
    action: "Add your first word",
  };
});

function scrollSelectedIntoView(): void {
  if (appStore.selectedWordId === null) {
    return;
  }
  const row = document.querySelector<HTMLElement>(
    `[data-word-id="${appStore.selectedWordId}"]`,
  );
  row?.scrollIntoView({ block: "nearest" });
}

function syncSelection(): void {
  if (words.value.length === 0) {
    appStore.setSelectedWord(null);
    return;
  }
  if (!words.value.some((word) => word.id === appStore.selectedWordId)) {
    appStore.setSelectedWord(words.value[0].id);
  }
  void nextTick(scrollSelectedIntoView);
}

async function loadWords(): Promise<void> {
  const requestId = ++requestCounter;

  try {
    const result = await wordsRepository.list({
      search: appStore.searchQuery.trim() || undefined,
      languageId: appStore.selectedLanguageId ?? undefined,
    });

    // A slower, older query must never replace the newest results.
    if (requestId !== requestCounter) {
      return;
    }

    words.value = result;
    hasLoaded.value = true;
    syncSelection();
  } catch (error) {
    if (requestId !== requestCounter) {
      return;
    }
    hasLoaded.value = true;
    console.error("Polylex could not load the word list.", error);
  }
}

function focusSearch(): void {
  const input = searchInput.value;
  if (!input) {
    return;
  }
  input.focus();
  if (input.value) {
    input.select();
  }
}

function clearSearch(): void {
  appStore.setSearchQuery("");
  void nextTick(() => searchInput.value?.focus());
}

function selectWord(word: WordSummary): void {
  appStore.setSelectedWord(word.id);
}

function openSelected(): void {
  if (appStore.selectedWordId === null) {
    return;
  }
  void router.push({
    name: "word-entry",
    params: { id: appStore.selectedWordId },
  });
}

function openEmptyAction(): void {
  const state = emptyState.value;
  if (!state) {
    return;
  }

  if (state.icon === "library") {
    void router.push({ name: "word-new" });
    return;
  }

  if (state.icon === "search") {
    clearSearch();
    return;
  }

  appStore.clearLanguageFilter();
}

function moveSelection(direction: 1 | -1): void {
  const count = words.value.length;
  if (count === 0) {
    return;
  }

  const currentIndex = words.value.findIndex(
    (word) => word.id === appStore.selectedWordId,
  );
  let nextIndex: number;

  if (currentIndex < 0) {
    nextIndex = 0;
  } else if (direction === 1) {
    nextIndex = Math.min(currentIndex + 1, count - 1);
  } else {
    nextIndex = Math.max(currentIndex - 1, 0);
  }

  appStore.setSelectedWord(words.value[nextIndex].id);
  void nextTick(scrollSelectedIntoView);
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  const target = event.target;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (
      filterOpen.value ||
      (target instanceof HTMLElement &&
        target.closest(".filter-menu, .theme-menu"))
    ) {
      return;
    }
    if (words.value.length === 0) {
      return;
    }
    event.preventDefault();
    moveSelection(event.key === "ArrowDown" ? 1 : -1);
    return;
  }

  if (event.key === "Enter") {
    const isSearchInput = target === searchInput.value;
    const isInteractive =
      target instanceof HTMLElement &&
      target.closest("a, button, input, select, textarea") !== null;

    if (!isSearchInput && isInteractive) {
      return;
    }
    if (appStore.selectedWordId === null) {
      return;
    }
    event.preventDefault();
    openSelected();
    return;
  }

  if (event.key === "Escape") {
    if (appStore.searchQuery) {
      event.preventDefault();
      clearSearch();
      return;
    }
    if (filterOpen.value) {
      event.preventDefault();
      filterOpen.value = false;
    }
  }
}

function onSearchFocusRequest(): void {
  if (!appStore.consumeSearchFocus()) {
    return;
  }
  filterOpen.value = false;
  void nextTick(focusSearch);
}

watch(
  () => [appStore.searchQuery, appStore.selectedLanguageId] as const,
  () => {
    // Invalidate anything already in flight before starting the newest query.
    requestCounter += 1;
    void loadWords();
  },
  { immediate: true },
);

watch(() => appStore.searchFocusPending, onSearchFocusRequest);

onMounted(() => {
  window.addEventListener("keydown", onWindowKeyDown);
  onSearchFocusRequest();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
});
</script>

<template>
  <section class="library-page">
    <PageHeader
      label="Your reference"
      title="Library"
      subtitle="Compare what the same word means across languages."
    >
      <template #actions>
        <RouterLink class="primary-button add-word" :to="{ name: 'word-new' }">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.2v9.6M3.2 8h9.6" />
          </svg>
          Add word
        </RouterLink>
      </template>
    </PageHeader>

    <div class="library-controls">
      <div class="search-field">
        <svg class="search-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7.1" cy="7.1" r="4.6" />
          <path d="m10.5 10.5 3 3" />
        </svg>

        <input
          ref="searchInput"
          v-model="searchValue"
          type="text"
          class="search-input"
          placeholder="Search a word or symbol..."
          aria-label="Search words"
          autocomplete="off"
          spellcheck="false"
        />

        <button
          v-if="appStore.searchQuery"
          type="button"
          class="clear-search"
          aria-label="Clear search"
          title="Clear search"
          @click="clearSearch"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" />
          </svg>
        </button>

        <span v-else class="search-keycap" aria-hidden="true">
          <KeyCap>Ctrl</KeyCap>
          <KeyCap>K</KeyCap>
        </span>
      </div>

      <div class="library-toolbar">
        <LanguageFilter v-model:open="filterOpen" />
        <p class="result-count" aria-live="polite">{{ hasLoaded ? countLabel : "" }}</p>
      </div>
    </div>

    <div class="word-table" :class="{ 'is-empty': isEmpty }">
      <template v-if="!isEmpty">
        <div class="table-head" aria-hidden="true">
          <span>Word</span>
          <span>Kind</span>
          <span>Languages / Frameworks</span>
          <span />
        </div>

        <ul v-if="words.length" class="word-list" aria-label="Words">
          <li v-for="word in words" :key="word.id">
            <RouterLink
              class="word-row"
              :class="{ 'is-selected': appStore.selectedWordId === word.id }"
              :to="{ name: 'word-entry', params: { id: word.id } }"
              :data-word-id="word.id"
              :aria-current="
                appStore.selectedWordId === word.id ? 'true' : undefined
              "
              @click="selectWord(word)"
            >
              <span class="word-text">{{ word.text }}</span>
              <span class="word-kind">{{ word.kind }}</span>
              <span class="word-languages">
                <LanguageChip
                  v-for="language in word.languages"
                  :key="language.id"
                  :name="displayLanguage(language).name"
                  :color="displayLanguage(language).color"
                />
              </span>
              <svg class="row-chevron" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m6 4.5 3.5 3.5L6 11.5" />
              </svg>
            </RouterLink>
          </li>
        </ul>
      </template>

      <div v-else-if="emptyState" class="empty-state">
        <span class="empty-icon" aria-hidden="true">
          <svg
            v-if="emptyState.icon === 'library'"
            viewBox="0 0 20 20"
          >
            <path d="M3 4.2h4.3c1.1 0 2 .9 2 2v10.1H5c-1.1 0-2-.9-2-2V4.2Z" />
            <path d="M17 4.2h-4.3c-1.1 0-2 .9-2 2v10.1H15c1.1 0 2-.9 2-2V4.2Z" />
          </svg>
          <svg
            v-else-if="emptyState.icon === 'search'"
            viewBox="0 0 20 20"
          >
            <circle cx="8.9" cy="8.9" r="5.7" />
            <path d="m13.1 13.1 3.8 3.8" />
          </svg>
          <svg v-else viewBox="0 0 20 20">
            <path d="M3 4.4h14l-5.4 6.3v5.2l-3.2 1.5v-6.7L3 4.4Z" />
          </svg>
        </span>

        <h2 class="empty-title">{{ emptyState.title }}</h2>
        <p class="empty-subtitle">{{ emptyState.subtitle }}</p>

        <button
          type="button"
          class="empty-action"
          :class="
            emptyState.icon === 'library' ? 'primary-button' : 'secondary-button'
          "
          @click="openEmptyAction"
        >
          {{ emptyState.action }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.library-page {
  min-height: 100%;
}

.library-controls {
  display: grid;
  gap: 14px;
  margin-bottom: 14px;
}

.search-field {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 48px;
  padding: 0 12px 0 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-card);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.search-field:focus-within {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.search-icon {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 1.25;
  stroke-linecap: round;
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: 13.5px;
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-input:focus-visible {
  outline: none;
}

.search-keycap {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 3px;
}

.clear-search {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.clear-search:hover {
  background: var(--accent-subtle);
  color: var(--text);
}

.clear-search svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.35;
  stroke-linecap: round;
}

.library-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 32px;
}

.result-count {
  color: var(--text-muted);
  font-size: 12px;
  white-space: nowrap;
}

.word-table {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.table-head,
.word-row {
  display: grid;
  grid-template-columns:
    minmax(78px, 0.8fr)
    78px
    minmax(0, 2.4fr)
    16px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
}

.table-head {
  height: 34px;
  border-bottom: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.word-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.word-list li + li {
  border-top: 1px solid var(--border);
}

.word-row {
  min-height: 47px;
  padding-top: 8px;
  padding-bottom: 8px;
  color: var(--text);
  text-decoration: none;
  transition: background-color 120ms ease;
}

.word-row:hover {
  background: color-mix(in srgb, var(--text) 3.5%, transparent);
}

.word-row:focus-visible {
  outline-offset: -3px;
}

.word-row.is-selected {
  background: var(--accent-subtle);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.word-text {
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 17px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.word-kind {
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.2;
}

.word-languages {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.word-languages :deep(.language-chip) {
  height: 24px;
  padding: 0 7px;
  font-size: 11.5px;
}

.row-chevron {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 1.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-button);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.primary-button {
  background: var(--accent);
  color: var(--accent-contrast);
}

.primary-button:hover {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
}

.secondary-button {
  border: 1px solid var(--border);
  background: var(--surface-card);
  color: var(--text);
}

.secondary-button:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-subtle);
}

.add-word svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
}

.word-table.is-empty {
  display: grid;
  place-items: center;
}

.empty-state {
  display: flex;
  max-width: 420px;
  min-height: 218px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 26px 24px;
  text-align: center;
}

.empty-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  margin-bottom: 13px;
  border-radius: var(--radius-button);
  background: var(--accent-subtle);
  color: var(--accent);
}

.empty-icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.empty-title {
  margin: 0;
  color: var(--text);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.empty-subtitle {
  margin: 7px 0 16px;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.empty-action {
  min-width: 0;
}
</style>
