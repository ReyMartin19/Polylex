<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import PageHeader from "../components/PageHeader.vue";
import LanguageFilter from "../components/LanguageFilter.vue";
import LanguageChip from "../components/LanguageChip.vue";
import KeyCap from "../components/KeyCap.vue";
import { commandsRepository } from "../db/repositories";
import { useResultNavigation } from "../lib/useResultNavigation";
import { useAppStore } from "../stores/app";
import type { CommandSummary } from "../types/models";

type EmptyIcon = "commands" | "search" | "filter";

interface EmptyState {
  icon: EmptyIcon;
  title: string;
  subtitle: string;
  action: string;
}

const appStore = useAppStore();
const router = useRouter();

const commands = ref<CommandSummary[]>([]);
const hasLoaded = ref(false);
const filterOpen = ref(false);
const searchInput = ref<HTMLInputElement | null>(null);

let requestCounter = 0;

const searchValue = computed({
  get: () => appStore.commandsSearchQuery,
  set: (value: string) => appStore.setCommandsSearchQuery(value),
});

const countLabel = computed(
  () =>
    `${commands.value.length} ${
      commands.value.length === 1 ? "command" : "commands"
    }`,
);

const isEmpty = computed(() => hasLoaded.value && commands.value.length === 0);

const emptyState = computed<EmptyState | null>(() => {
  if (!isEmpty.value) {
    return null;
  }

  const query = appStore.commandsSearchQuery.trim();
  const language = appStore.selectedCommandsLanguage;

  if (language) {
    return {
      icon: "filter",
      title: `No matches in ${language.name}`,
      subtitle: query
        ? `Search all categories to find matches for \u201C${query}\u201D.`
        : `No commands in ${language.name} yet.`,
      action: "Clear language filter",
    };
  }

  if (query) {
    return {
      icon: "search",
      title: `No matches for \u201C${query}\u201D`,
      subtitle: "Try another word, tag, or command.",
      action: "Clear search",
    };
  }

  return {
    icon: "commands",
    title: "No commands yet",
    subtitle:
      "Save a command or a whole setup sequence so you never have to search for it again.",
    action: "Add your first command",
  };
});

function stepLabel(count: number): string {
  return `${count} ${count === 1 ? "step" : "steps"}`;
}

async function loadCommands(): Promise<void> {
  const requestId = ++requestCounter;

  try {
    const result = await commandsRepository.list({
      search: appStore.commandsSearchQuery.trim() || undefined,
      languageId: appStore.commandsLanguageId ?? undefined,
    });

    // A slower, older query must never replace the newest results.
    if (requestId !== requestCounter) {
      return;
    }

    commands.value = result;
    hasLoaded.value = true;
    syncSelection();
  } catch (error) {
    if (requestId !== requestCounter) {
      return;
    }
    hasLoaded.value = true;
    console.error("Polylex could not load the command list.", error);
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
  appStore.setCommandsSearchQuery("");
  void nextTick(() => searchInput.value?.focus());
}

function selectCommand(command: CommandSummary): void {
  appStore.setSelectedCommand(command.id);
}

function openSelected(): void {
  if (appStore.selectedCommandId === null) {
    return;
  }
  void router.push({
    name: "command-detail",
    params: { id: appStore.selectedCommandId },
  });
}

function openEmptyAction(): void {
  const state = emptyState.value;
  if (!state) {
    return;
  }

  if (state.icon === "commands") {
    void router.push({ name: "command-new" });
    return;
  }

  if (state.icon === "search") {
    clearSearch();
    return;
  }

  appStore.clearLanguageFilter();
}

const { syncSelection } = useResultNavigation({
  items: commands,
  selectedId: () => appStore.selectedCommandId,
  setSelectedId: appStore.setSelectedCommand,
  rowAttribute: "data-command-id",
  searchInput,
  filterOpen,
  hasSearch: () => Boolean(appStore.commandsSearchQuery),
  clearSearch,
  closeFilter: () => {
    filterOpen.value = false;
  },
  openSelected,
});

function onSearchFocusRequest(): void {
  if (!appStore.consumeSearchFocus()) {
    return;
  }
  filterOpen.value = false;
  void nextTick(focusSearch);
}

watch(
  () => [appStore.commandsSearchQuery, appStore.commandsLanguageId] as const,
  () => {
    // Invalidate anything already in flight before starting the newest query.
    requestCounter += 1;
    void loadCommands();
  },
  { immediate: true },
);

watch(() => appStore.searchFocusPending, onSearchFocusRequest);

onMounted(() => {
  onSearchFocusRequest();
});
</script>

<template>
  <section class="commands-page">
    <PageHeader
      label="Your terminal"
      title="Commands"
      subtitle="Save the commands you keep forgetting, step by step."
    >
      <template #actions>
        <RouterLink class="primary-button add-command" :to="{ name: 'command-new' }">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.2v9.6M3.2 8h9.6" />
          </svg>
          Add command
        </RouterLink>
      </template>
    </PageHeader>

    <div class="commands-controls">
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
          placeholder="Search commands, steps, or tags..."
          aria-label="Search commands"
          autocomplete="off"
          spellcheck="false"
        />

        <button
          v-if="appStore.commandsSearchQuery"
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

      <div class="commands-toolbar">
        <LanguageFilter v-model:open="filterOpen" />
        <p class="result-count" aria-live="polite">{{ hasLoaded ? countLabel : "" }}</p>
      </div>
    </div>

    <div class="command-table" :class="{ 'is-empty': isEmpty }">
      <template v-if="!isEmpty">
        <div class="table-head" aria-hidden="true">
          <span>Title</span>
          <span>Category</span>
          <span>Steps</span>
          <span class="first-command-head">First command</span>
          <span />
        </div>

        <ul v-if="commands.length" class="command-list" aria-label="Commands">
          <li v-for="command in commands" :key="command.id">
            <RouterLink
              class="command-row"
              :class="{ 'is-selected': appStore.selectedCommandId === command.id }"
              :to="{ name: 'command-detail', params: { id: command.id } }"
              :data-command-id="command.id"
              :aria-current="
                appStore.selectedCommandId === command.id ? 'true' : undefined
              "
              @click="selectCommand(command)"
            >
              <span class="command-title">{{ command.title }}</span>
              <span class="command-framework">
                <LanguageChip
                  v-if="command.language"
                  :name="command.language.name"
                  :color="command.language.color"
                />
              </span>
              <span class="command-steps">{{ stepLabel(command.stepCount) }}</span>
              <span class="first-command">{{ command.firstCommand ?? "" }}</span>
              <svg class="row-chevron" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m6 4.5 3.5 3.5L6 11.5" />
              </svg>
            </RouterLink>
          </li>
        </ul>
      </template>

      <div v-else-if="emptyState" class="empty-state">
        <span class="empty-icon" aria-hidden="true">
          <svg v-if="emptyState.icon === 'commands'" viewBox="0 0 20 20">
            <rect x="2.6" y="3.8" width="14.8" height="12.4" rx="2" />
            <path d="m6.2 8 2.2 2.2-2.2 2.2M11 12.4h3" />
          </svg>
          <svg v-else-if="emptyState.icon === 'search'" viewBox="0 0 20 20">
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
            emptyState.icon === 'commands' ? 'primary-button' : 'secondary-button'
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
.commands-page {
  container-type: inline-size;
  container-name: commands-content;
  min-height: 100%;
}

.commands-controls {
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

.commands-toolbar {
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

.command-table {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.table-head,
.command-row {
  display: grid;
  grid-template-columns:
    minmax(130px, 1.6fr)
    minmax(84px, 0.9fr)
    72px
    minmax(0, 2.2fr)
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

.command-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.command-list li + li {
  border-top: 1px solid var(--border);
}

.command-row {
  min-height: 47px;
  padding-top: 8px;
  padding-bottom: 8px;
  color: var(--text);
  text-decoration: none;
  transition: background-color 120ms ease;
}

.command-row:hover {
  background: color-mix(in srgb, var(--text) 3.5%, transparent);
}

.command-row:focus-visible {
  outline-offset: -3px;
}

.command-row.is-selected {
  background: var(--accent-subtle);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.command-title {
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-ui);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-framework {
  display: flex;
  min-width: 0;
  overflow: hidden;
}

.command-framework :deep(.language-chip) {
  max-width: 100%;
  height: 24px;
  padding: 0 7px;
  font-size: 11.5px;
}

.command-framework :deep(.name) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.command-steps {
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.2;
  white-space: nowrap;
}

.first-command {
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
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

.add-command svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
}

.command-table.is-empty {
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

@container commands-content (max-width: 719px) {
  .table-head,
  .command-row {
    grid-template-columns:
      minmax(0, 1.6fr)
      minmax(82px, 0.9fr)
      64px
      16px;
  }

  .first-command,
  .first-command-head {
    display: none;
  }
}
</style>
