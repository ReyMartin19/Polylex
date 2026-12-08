<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import CreateLanguageModal from "../components/CreateLanguageModal.vue";
import KeyCap from "../components/KeyCap.vue";
import LanguageChip from "../components/LanguageChip.vue";
import PageHeader from "../components/PageHeader.vue";
import { languagesRepository } from "../db/repositories";
import { groupLanguages } from "../lib/languageGroups";
import { useAppStore } from "../stores/app";
import type { LanguageKind, LanguageWithMeaningCount } from "../types/models";

type KindFilter = "all" | LanguageKind;

const appStore = useAppStore();
const router = useRouter();

const languages = ref<LanguageWithMeaningCount[]>([]);
const hasLoaded = ref(false);
const searchQuery = ref("");
const selectedKind = ref<KindFilter>("all");
const searchInput = ref<HTMLInputElement | null>(null);
const addButton = ref<HTMLButtonElement | null>(null);
const createOpen = ref(false);
const editingLanguage = ref<LanguageWithMeaningCount | null>(null);

const kindFilters = computed<{ id: KindFilter; label: string; count: number }[]>(
  () => [
    { id: "all", label: "All", count: languages.value.length },
    {
      id: "language",
      label: "Languages",
      count: languages.value.filter((language) => language.kind === "language").length,
    },
    {
      id: "framework",
      label: "Frameworks",
      count: languages.value.filter((language) => language.kind === "framework").length,
    },
    {
      id: "tool",
      label: "Tools",
      count: languages.value.filter((language) => language.kind === "tool").length,
    },
  ],
);

const selectedKindLabel = computed(() => {
  if (selectedKind.value === "all") {
    return null;
  }
  return kindFilters.value.find((filter) => filter.id === selectedKind.value)?.label ?? null;
});

const searchLabel = computed(() => {
  if (selectedKind.value === "all") {
    return "Search languages, frameworks, and tools";
  }
  return `Search ${selectedKindLabel.value?.toLowerCase() ?? "items"}`;
});

const filteredLanguages = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return languages.value.filter((language) => {
    if (selectedKind.value !== "all" && language.kind !== selectedKind.value) {
      return false;
    }
    if (!query) {
      return true;
    }
    return language.name.toLowerCase().includes(query);
  });
});

const groups = computed(() => groupLanguages(filteredLanguages.value));

const noLanguages = computed(
  () => hasLoaded.value && languages.value.length === 0,
);
const noMatches = computed(
  () => hasLoaded.value && languages.value.length > 0 && groups.value.length === 0,
);

const noMatchTitle = computed(() => {
  const query = searchQuery.value.trim();
  if (query) {
    return `No matches for \u201C${query}\u201D`;
  }
  if (selectedKindLabel.value) {
    return `No ${selectedKindLabel.value.toLowerCase()} yet`;
  }
  return "No matches";
});

const noMatchSubtitle = computed(() => {
  const query = searchQuery.value.trim();
  if (query && selectedKind.value !== "all") {
    return "Try another name or show all types.";
  }
  if (query) {
    return "Try another name.";
  }
  if (selectedKind.value !== "all") {
    return "Choose another type or add one.";
  }
  return "Try another name.";
});

function wordCountLabel(language: LanguageWithMeaningCount): string {
  const count = language.meaningCount;
  return `${count} ${count === 1 ? "word" : "words"}`;
}

function commandCountLabel(language: LanguageWithMeaningCount): string {
  const count = language.commandCount;
  return `${count} ${count === 1 ? "command" : "commands"}`;
}

function hasUsage(language: LanguageWithMeaningCount): boolean {
  return language.meaningCount > 0 || language.commandCount > 0;
}

async function loadLanguages(): Promise<void> {
  try {
    languages.value = await languagesRepository.listWithUsage();
  } catch (error) {
    console.error("Polylex could not load languages and tools.", error);
  } finally {
    hasLoaded.value = true;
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
  searchQuery.value = "";
  void nextTick(() => searchInput.value?.focus());
}

const noMatchAction = computed(() =>
  searchQuery.value.trim() ? "Clear search" : "Show all types",
);

function handleNoMatchAction(): void {
  if (searchQuery.value.trim()) {
    clearSearch();
    return;
  }
  selectedKind.value = "all";
}

function onSearchFocusRequest(): void {
  if (!appStore.consumeSearchFocus()) {
    return;
  }
  void nextTick(focusSearch);
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented || createOpen.value) {
    return;
  }
  if (!searchQuery.value) {
    return;
  }
  event.preventDefault();
  clearSearch();
}

function openCreate(): void {
  editingLanguage.value = null;
  createOpen.value = true;
}

function openEdit(language: LanguageWithMeaningCount): void {
  editingLanguage.value = language;
  createOpen.value = true;
}

function openLibrary(language: LanguageWithMeaningCount): void {
  appStore.setLibraryLanguageFilter(language.id);
  void router.push({ name: "library" });
}

function openCommands(language: LanguageWithMeaningCount): void {
  appStore.setCommandsLanguageFilter(language.id);
  void router.push({ name: "commands" });
}

function focusLanguageRow(languageId: number | null): void {
  void nextTick(() => {
    if (languageId !== null) {
      const trigger = document.querySelector<HTMLElement>(
        `[data-language-edit-id="${languageId}"]`,
      );
      if (trigger) {
        trigger.focus();
        return;
      }
    }
    addButton.value?.focus();
  });
}

function closeLanguageModal(): void {
  const focusId = editingLanguage.value?.id ?? null;
  createOpen.value = false;
  editingLanguage.value = null;
  focusLanguageRow(focusId);
}

async function refreshAfterChange(languageId: number | null): Promise<void> {
  createOpen.value = false;
  editingLanguage.value = null;
  await loadLanguages();
  focusLanguageRow(languageId);
}

function onLanguageCreated(language: LanguageWithMeaningCount): void {
  void refreshAfterChange(language.id);
}

function onLanguageUpdated(language: LanguageWithMeaningCount): void {
  void refreshAfterChange(language.id);
}

function onLanguageDeleted(): void {
  void refreshAfterChange(null);
}

watch(() => appStore.searchFocusPending, onSearchFocusRequest);

onMounted(() => {
  window.addEventListener("keydown", onWindowKeyDown);
  onSearchFocusRequest();
  void loadLanguages();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
});
</script>

<template>
  <section class="languages-page">
    <PageHeader
      label="Organize"
      title="Languages &amp; Tools"
      subtitle="The languages, frameworks, and tools you use to organize words and commands."
    >
      <template #actions>
        <button
          ref="addButton"
          type="button"
          class="primary-button add-language"
          @click="openCreate"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.2v9.6M3.2 8h9.6" />
          </svg>
          Add language or tool
        </button>
      </template>
    </PageHeader>

    <div class="languages-controls">
      <div class="search-field">
        <svg class="search-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7.1" cy="7.1" r="4.6" />
          <path d="m10.5 10.5 3 3" />
        </svg>

        <input
          ref="searchInput"
          v-model="searchQuery"
          type="text"
          class="search-input"
          :placeholder="`${searchLabel}...`"
          :aria-label="searchLabel"
          autocomplete="off"
          spellcheck="false"
        />

        <button
          v-if="searchQuery"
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

      <div
        v-if="hasLoaded && languages.length > 0"
        class="kind-filters"
        role="group"
        aria-label="Filter by type"
      >
        <button
          v-for="filter in kindFilters"
          :key="filter.id"
          type="button"
          class="kind-filter"
          :class="{ 'is-active': selectedKind === filter.id }"
          :aria-pressed="selectedKind === filter.id"
          @click="selectedKind = filter.id"
        >
          {{ filter.label }}
          <span class="kind-filter-count">{{ filter.count }}</span>
        </button>
      </div>
    </div>

    <div v-if="hasLoaded" class="languages-results">
      <div v-if="noLanguages" class="empty-card">
        <div class="empty-state">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <path d="M3.5 3.5h4.6l8.4 8.4-4.6 4.6L3.5 8.1V3.5Z" />
              <circle cx="6.2" cy="6.2" r="1" />
            </svg>
          </span>

          <h2 class="empty-title">No languages yet</h2>
          <p class="empty-subtitle">
            Add a language, framework, or tool to organize your words and
            commands.
          </p>

          <button
            type="button"
            class="primary-button empty-action"
            @click="openCreate"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.2v9.6M3.2 8h9.6" />
            </svg>
            Add language or tool
          </button>
        </div>
      </div>

      <div v-else-if="noMatches" class="empty-card">
        <div class="empty-state">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <circle cx="8.9" cy="8.9" r="5.7" />
              <path d="m13.1 13.1 3.8 3.8" />
            </svg>
          </span>

          <h2 class="empty-title">{{ noMatchTitle }}</h2>
          <p class="empty-subtitle">{{ noMatchSubtitle }}</p>

          <button
            type="button"
            class="secondary-button empty-action"
            @click="handleNoMatchAction"
          >
            {{ noMatchAction }}
          </button>
        </div>
      </div>

      <div v-else class="language-groups">
        <section
          v-for="group in groups"
          :key="group.kind"
          class="language-card"
          :aria-labelledby="`group-${group.kind}`"
        >
          <div class="group-heading">
            <h2 :id="`group-${group.kind}`" class="group-title">
              {{ group.label }}
            </h2>
            <span class="group-count">{{ group.languages.length }}</span>
          </div>

          <ul class="language-list">
            <li
              v-for="language in group.languages"
              :key="language.id"
              class="language-row"
            >
              <div class="chip-cell">
                <LanguageChip
                  :name="language.name"
                  :color="language.color"
                  :title="language.name"
                />
              </div>

              <span class="usage-text usage-words">
                {{ hasUsage(language) ? wordCountLabel(language) : "Not used yet" }}
              </span>

              <span class="usage-text usage-commands">
                {{ hasUsage(language) ? commandCountLabel(language) : "" }}
              </span>

              <div class="row-spacer" aria-hidden="true" />

              <div class="row-actions">
                <button
                  v-if="language.kind !== 'tool'"
                  type="button"
                  class="ghost-button row-navigate"
                  :aria-label="`Show ${language.name} in the Library`"
                  @click="openLibrary(language)"
                >
                  Library
                </button>

                <button
                  type="button"
                  class="ghost-button row-navigate"
                  :aria-label="`Show ${language.name} in Commands`"
                  @click="openCommands(language)"
                >
                  Commands
                </button>

                <button
                  type="button"
                  class="ghost-button edit-button"
                  :data-language-edit-id="language.id"
                  :aria-label="`Edit ${language.name}`"
                  @click="openEdit(language)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M11.3 2.5a1.5 1.5 0 0 1 2.2 2.2L5.3 12.9l-2.9.7.7-2.9 8.2-8.2Z"
                    />
                  </svg>
                  Edit
                </button>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <CreateLanguageModal
      :open="createOpen"
      :language="editingLanguage"
      @cancel="closeLanguageModal"
      @created="onLanguageCreated"
      @updated="onLanguageUpdated"
      @deleted="onLanguageDeleted"
    />
  </section>
</template>

<style scoped>
.languages-page {
  container-type: inline-size;
  container-name: languages-page;
  min-height: 100%;
}

.languages-controls {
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

.kind-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.kind-filter {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-card);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.kind-filter:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  color: var(--text);
}

.kind-filter.is-active {
  border-color: var(--accent);
  background: var(--accent-subtle);
  color: var(--accent);
}

.kind-filter-count {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.kind-filter.is-active .kind-filter-count {
  color: inherit;
}

.language-groups {
  display: grid;
  gap: 14px;
}

.language-card {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.group-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 36px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border);
}

.group-title {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.group-count {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1;
}

.language-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.language-row {
  display: grid;
  grid-template-columns: minmax(120px, 220px) 90px 120px minmax(0, 1fr) 236px;
  align-items: center;
  gap: 12px;
  min-height: 45px;
  padding: 8px 16px;
}

.language-row + .language-row {
  border-top: 1px solid var(--border);
}

.chip-cell {
  min-width: 0;
}

.chip-cell :deep(.language-chip) {
  max-width: 100%;
  min-width: 0;
}

.chip-cell :deep(.name) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.usage-text {
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.row-spacer {
  min-width: 0;
}

.row-actions {
  display: flex;
  align-items: center;
  justify-self: end;
  gap: 2px;
}

.ghost-button,
.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-button);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.primary-button {
  color: var(--accent-contrast);
  background: var(--accent);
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

.ghost-button {
  color: var(--text-muted);
}

.ghost-button:hover {
  background: var(--accent-subtle);
  color: var(--text);
}

.ghost-button svg,
.primary-button svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.empty-card {
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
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

@container languages-page (max-width: 639px) {
  .row-navigate {
    display: none;
  }

  .language-row {
    grid-template-columns: minmax(96px, 160px) 90px 120px minmax(0, 1fr) 72px;
    gap: 8px;
    padding: 8px 12px;
  }
}
</style>
