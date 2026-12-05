<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { meaningsRepository } from "../db/repositories";
import { errorMessage } from "../db/errors";
import { themedLanguageColor } from "../lib/languageColor";
import { useAppStore } from "../stores/app";
import type { LinkedMeaning, MeaningRelation } from "../types/models";

const props = defineProps<{
  open: boolean;
  excludeIds: number[];
}>();

const emit = defineEmits<{
  cancel: [];
  linked: [
    payload: {
      target: LinkedMeaning;
      relation: MeaningRelation;
      note: string | null;
    },
  ];
}>();

const appStore = useAppStore();

const dialog = ref<HTMLElement | null>(null);
const searchInput = ref<HTMLInputElement | null>(null);
const relationship = ref<MeaningRelation | null>(null);
const query = ref("");
const note = ref("");
const results = ref<LinkedMeaning[]>([]);
const selectedIndex = ref(0);
const loading = ref(false);
const searchError = ref<string | null>(null);

let requestCounter = 0;

const selectedResult = computed(() => results.value[selectedIndex.value] ?? null);

const canLink = computed(
  () => relationship.value !== null && selectedResult.value !== null && !loading.value,
);

function languageColor(target: LinkedMeaning): string {
  return themedLanguageColor(target.languageColor, appStore.theme);
}

function relationshipLabel(value: MeaningRelation): string {
  return value === "confused_with" ? "Easily confused with" : "Similar to";
}

async function runSearch(): Promise<void> {
  const requestId = ++requestCounter;
  loading.value = true;
  searchError.value = null;

  try {
    const matches = await meaningsRepository.search(query.value, props.excludeIds);
    if (requestId !== requestCounter) {
      return;
    }
    results.value = matches;
    selectedIndex.value = 0;
  } catch (error) {
    if (requestId !== requestCounter) {
      return;
    }
    results.value = [];
    selectedIndex.value = 0;
    searchError.value = errorMessage(error);
  } finally {
    if (requestId === requestCounter) {
      loading.value = false;
    }
  }
}

function moveSelection(direction: 1 | -1): void {
  const count = results.value.length;
  if (count === 0) {
    return;
  }
  selectedIndex.value = Math.max(
    0,
    Math.min(selectedIndex.value + direction, count - 1),
  );
}

function onSearchKeyDown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    moveSelection(1);
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(-1);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    if (canLink.value) {
      linkMeaning();
    }
  }
}

function focusableElements(): HTMLElement[] {
  if (!dialog.value) {
    return [];
  }
  return Array.from(
    dialog.value.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]',
    ),
  );
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (!props.open) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    emit("cancel");
    return;
  }
  if (event.key === "Tab") {
    const elements = focusableElements();
    if (elements.length === 0) {
      event.preventDefault();
      return;
    }
    const activeIndex = elements.findIndex((element) => element === document.activeElement);
    event.preventDefault();
    if (activeIndex < 0) {
      elements[0]?.focus();
      return;
    }
    const offset = event.shiftKey ? -1 : 1;
    elements[(activeIndex + offset + elements.length) % elements.length]?.focus();
  }
}

function linkMeaning(): void {
  if (!relationship.value || !selectedResult.value) {
    return;
  }
  emit("linked", {
    target: selectedResult.value,
    relation: relationship.value,
    note: note.value.trim() || null,
  });
}

watch([() => props.open, () => props.excludeIds], ([isOpen]) => {
  if (!isOpen) {
    return;
  }
  relationship.value = null;
  query.value = "";
  note.value = "";
  results.value = [];
  selectedIndex.value = 0;
  searchError.value = null;
  void runSearch();
  void nextTick(() => searchInput.value?.focus());
});

watch(query, () => {
  if (props.open) {
    void runSearch();
  }
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener("keydown", onWindowKeyDown, true);
    } else {
      window.removeEventListener("keydown", onWindowKeyDown, true);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown, true);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="modal-scrim"
      role="presentation"
      @click.self="emit('cancel')"
    >
      <div
        ref="dialog"
        class="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-dialog-title"
        aria-describedby="link-dialog-subtitle"
      >
        <h2 id="link-dialog-title" class="modal-title">Link a meaning</h2>
        <p id="link-dialog-subtitle" class="modal-subtitle">
          Choose a relationship and another saved meaning.
        </p>

        <div class="field">
          <span class="field-label">Relationship <span>*</span></span>
          <div class="toggle-group" role="group" aria-label="Relationship">
            <button
              type="button"
              class="toggle-button"
              :class="{ 'is-active': relationship === 'similar_to' }"
              :aria-pressed="relationship === 'similar_to'"
              @click="relationship = 'similar_to'"
            >
              <svg
                v-if="relationship === 'similar_to'"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {{ relationshipLabel("similar_to") }}
            </button>
            <button
              type="button"
              class="toggle-button"
              :class="{ 'is-active': relationship === 'confused_with' }"
              :aria-pressed="relationship === 'confused_with'"
              @click="relationship = 'confused_with'"
            >
              <svg
                v-if="relationship === 'confused_with'"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {{ relationshipLabel("confused_with") }}
            </button>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="link-search">
            Find a meaning <span>*</span>
          </label>
          <div class="search-box">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7.1" cy="7.1" r="4.6" />
              <path d="m10.5 10.5 3 3" />
            </svg>
            <input
              id="link-search"
              ref="searchInput"
              v-model="query"
              type="text"
              class="search-input"
              placeholder="Search a word, language, or title..."
              autocomplete="off"
              spellcheck="false"
              @keydown="onSearchKeyDown"
            />
          </div>

          <div class="result-list" role="listbox" aria-label="Saved meanings">
            <p v-if="loading" class="result-empty">Searching&hellip;</p>
            <p v-else-if="searchError" class="result-empty is-error">
              {{ searchError }}
            </p>
            <p v-else-if="results.length === 0" class="result-empty">
              No saved meanings match.
            </p>
            <template v-else>
              <button
                v-for="(result, index) in results"
                :key="result.id"
                type="button"
                class="result-row"
                :class="{ 'is-selected': selectedIndex === index }"
                role="option"
                :aria-selected="selectedIndex === index"
                @click="selectedIndex = index"
                @dblclick="linkMeaning"
              >
                <span class="result-word">{{ result.wordText }}</span>
                <span class="result-meta">
                  <span
                    class="result-language"
                    :style="{ color: languageColor(result) }"
                  >
                    {{ result.languageName }}
                  </span>
                  <span class="result-divider" aria-hidden="true">/</span>
                  <span class="result-title">{{ result.title }}</span>
                </span>
              </button>
            </template>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="link-note">Note (optional)</label>
          <input
            id="link-note"
            v-model="note"
            type="text"
            class="text-input"
            maxlength="160"
            autocomplete="off"
            placeholder="Why are these easily confused?"
          />
        </div>

        <div class="modal-actions">
          <button type="button" class="secondary-button" @click="emit('cancel')">
            Cancel
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="!canLink"
            @click="linkMeaning"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
            Link meaning
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--scrim);
}

.modal-dialog {
  width: min(430px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  padding: 20px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text);
  box-shadow: 0 18px 42px var(--scrim);
}

.modal-title {
  margin: 0;
  color: var(--text);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
}

.modal-subtitle {
  margin: 5px 0 0;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.field {
  margin-top: 15px;
}

.field-label {
  display: block;
  margin-bottom: 6px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.field-label span {
  color: var(--danger);
}

.toggle-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.toggle-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-main);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  transition:
    border-color 120ms ease,
    background-color 120ms ease,
    color 120ms ease;
}

.toggle-button:hover {
  color: var(--text);
}

.toggle-button.is-active {
  border-color: var(--accent);
  background: var(--accent-subtle);
  color: var(--accent);
}

.toggle-button svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-main);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.search-box:focus-within {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.search-box > svg {
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 1.3;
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
  font-size: 13px;
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-input:focus-visible {
  outline: none;
}

.result-list {
  max-height: 214px;
  margin-top: 7px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-main);
}

.result-empty {
  margin: 0;
  padding: 14px 12px;
  color: var(--text-muted);
  font-size: 12.5px;
  text-align: center;
}

.result-empty.is-error {
  color: var(--danger);
}

.result-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 39px;
  padding: 7px 10px;
  border: 1px solid transparent;
  color: var(--text);
  text-align: left;
  transition: background-color 120ms ease;
}

.result-row + .result-row {
  border-top-color: var(--border);
}

.result-row:hover {
  background: color-mix(in srgb, var(--text) 4%, transparent);
}

.result-row.is-selected {
  border-color: var(--accent);
  background: var(--accent-subtle);
}

.result-word {
  flex: 0 0 auto;
  max-width: 34%;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 13.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-meta {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: baseline;
  gap: 5px;
  font-size: 12px;
}

.result-language {
  flex: 0 0 auto;
  font-weight: 600;
}

.result-divider {
  flex: 0 0 auto;
  color: var(--text-muted);
}

.result-title {
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.text-input {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  outline: none;
  background: var(--surface-main);
  color: var(--text);
  font-size: 13px;
}

.text-input:focus {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.text-input::placeholder {
  color: var(--text-muted);
}

.modal-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.secondary-button,
.primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-button);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    opacity 120ms ease;
}

.secondary-button {
  border: 1px solid var(--border);
  background: var(--surface-card);
  color: var(--text);
}

.secondary-button:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-subtle);
}

.primary-button {
  background: var(--accent);
  color: var(--accent-contrast);
}

.primary-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
}

.primary-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.secondary-button:disabled,
.primary-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
