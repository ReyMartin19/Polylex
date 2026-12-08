<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { languagesRepository } from "../db/repositories";
import { errorMessage } from "../db/errors";
import {
  LANGUAGE_COLOR_OPTIONS,
  type LanguageColorOption,
} from "../lib/languagePalette";
import { languageUsageHint } from "../lib/languageUsage";
import { useAppStore } from "../stores/app";
import type {
  LanguageKind,
  LanguageWithMeaningCount,
} from "../types/models";
import ConfirmDialog from "./ConfirmDialog.vue";

const props = withDefaults(
  defineProps<{
    open: boolean;
    language?: LanguageWithMeaningCount | null;
    allowedKinds?: LanguageKind[];
    defaultKind?: LanguageKind;
  }>(),
  {
    language: null,
    allowedKinds: () => ["language", "framework", "tool"] as LanguageKind[],
    defaultKind: "language",
  },
);

const KIND_ORDER: LanguageKind[] = ["language", "framework", "tool"];
const KIND_LABELS: Record<LanguageKind, string> = {
  language: "Language",
  framework: "Framework",
  tool: "Tool",
};

const emit = defineEmits<{
  cancel: [];
  created: [language: LanguageWithMeaningCount];
  updated: [language: LanguageWithMeaningCount];
  deleted: [languageId: number];
}>();

const appStore = useAppStore();

const dialog = ref<HTMLElement | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);
const deleteButton = ref<HTMLButtonElement | null>(null);
const name = ref("");
const kind = ref<LanguageKind>("language");
const selectedColor = ref(LANGUAGE_COLOR_OPTIONS[0].hex);
const nameTouched = ref(false);
const saving = ref(false);
const formError = ref<string | null>(null);
const deleteConfirmOpen = ref(false);
const deleting = ref(false);
const deleteError = ref<string | null>(null);

const isEdit = computed(() => props.language !== null);
const editingId = computed(() => props.language?.id ?? null);

const storedLanguage = computed(() => {
  const language = props.language;
  if (!language) {
    return null;
  }
  return appStore.languages.find((entry) => entry.id === language.id) ?? language;
});

const meaningCount = computed(() => storedLanguage.value?.meaningCount ?? 0);
const commandCount = computed(() => storedLanguage.value?.commandCount ?? 0);

const kindOptions = computed(() =>
  KIND_ORDER.filter((option) => props.allowedKinds.includes(option)),
);

// A tool is only ever used by commands, so a language or framework that
// already has Library meanings cannot be switched into the tool group.
const toolHint = computed(() =>
  meaningCount.value > 0 && kind.value !== "tool"
    ? `Has ${meaningCount.value} meaning${
        meaningCount.value === 1 ? "" : "s"
      } in the Library`
    : null,
);
const deleteBlocked = computed(
  () => meaningCount.value > 0 || commandCount.value > 0,
);
const deleteDisabled = computed(
  () => deleteBlocked.value || saving.value || deleting.value,
);

const deleteHint = computed(() =>
  languageUsageHint(meaningCount.value, commandCount.value),
);

const deleteTitle = computed(
  () => `Delete \u201C${props.language?.name ?? ""}\u201D?`,
);

const currentColorOption = computed<LanguageColorOption | null>(() => {
  const language = props.language;
  if (!language) {
    return null;
  }
  const hex = language.color.toUpperCase();
  return LANGUAGE_COLOR_OPTIONS.some(
    (option) => option.hex.toUpperCase() === hex,
  )
    ? null
    : { name: "Current color", hex: language.color };
});

const colorOptions = computed<LanguageColorOption[]>(() =>
  currentColorOption.value
    ? [...LANGUAGE_COLOR_OPTIONS, currentColorOption.value]
    : LANGUAGE_COLOR_OPTIONS,
);

const selectedOption = computed(
  () =>
    colorOptions.value.find(
      (option) => option.hex.toUpperCase() === selectedColor.value.toUpperCase(),
    ) ?? colorOptions.value[0],
);

const selectedIsCurrentColor = computed(
  () =>
    currentColorOption.value !== null &&
    currentColorOption.value.hex.toUpperCase() ===
      selectedColor.value.toUpperCase(),
);

const swatchCaption = computed(() =>
  selectedIsCurrentColor.value
    ? `Current color \u00B7 ${selectedColor.value.toUpperCase()}`
    : `${selectedOption.value.name} selected \u00B7 ${selectedOption.value.hex}`,
);

const duplicateName = computed(() => {
  const value = name.value.trim().toLowerCase();
  if (!value) {
    return null;
  }
  return (
    appStore.languages.find(
      (language) =>
        language.id !== editingId.value && language.name.toLowerCase() === value,
    ) ?? null
  );
});

const nameError = computed(() => {
  if (duplicateName.value) {
    return `A language named \u201C${duplicateName.value.name}\u201D already exists.`;
  }
  if (nameTouched.value && !name.value.trim()) {
    return "Enter a language name.";
  }
  return null;
});

const canSave = computed(
  () =>
    name.value.trim().length > 0 &&
    !duplicateName.value &&
    !saving.value &&
    !deleting.value,
);

function chooseInitialColor(): void {
  if (props.language) {
    selectedColor.value = props.language.color;
    return;
  }

  const used = new Set(
    appStore.languages.map((language) => language.color.toLowerCase()),
  );
  const unused = LANGUAGE_COLOR_OPTIONS.find(
    (option) => !used.has(option.hex.toLowerCase()),
  );
  selectedColor.value = (unused ?? LANGUAGE_COLOR_OPTIONS[0]).hex;
}

function isColorSelected(hex: string): boolean {
  return hex.toUpperCase() === selectedColor.value.toUpperCase();
}

function focusableElements(): HTMLElement[] {
  if (!dialog.value) {
    return [];
  }
  return Array.from(
    dialog.value.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
    ),
  );
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (!props.open) {
    return;
  }

  // The nested delete confirmation owns keyboard handling while it is open.
  if (deleteConfirmOpen.value) {
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (!saving.value && !deleting.value) {
      emit("cancel");
    }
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

async function saveLanguage(): Promise<void> {
  nameTouched.value = true;
  formError.value = null;

  if (!canSave.value) {
    return;
  }

  saving.value = true;
  try {
    if (props.language) {
      await languagesRepository.update(props.language.id, {
        name: name.value.trim(),
        color: selectedColor.value,
        kind: kind.value,
      });
    } else {
      const lastSortOrder = appStore.languages.reduce(
        (max, language) => Math.max(max, language.sortOrder),
        0,
      );
      await languagesRepository.create({
        name: name.value.trim(),
        color: selectedColor.value,
        kind: kind.value,
        sortOrder: lastSortOrder + 1,
      });
    }

    await appStore.loadLanguages();
    const saved = appStore.languages.find(
      (language) => language.id === editingId.value,
    ) ?? appStore.languages.find(
      (language) => language.name.toLowerCase() === name.value.trim().toLowerCase(),
    );

    if (!saved) {
      throw new Error("The saved language could not be reloaded.");
    }

    if (props.language) {
      emit("updated", saved);
    } else {
      emit("created", saved);
    }
  } catch (error) {
    const message = errorMessage(error);
    if (message.toLowerCase().includes("already exists")) {
      nameTouched.value = true;
    } else {
      formError.value = message;
    }
  } finally {
    saving.value = false;
  }
}

function openDeleteConfirm(): void {
  if (deleteDisabled.value) {
    return;
  }
  deleteError.value = null;
  deleteConfirmOpen.value = true;
}

function closeDeleteConfirm(): void {
  if (deleting.value) {
    return;
  }
  deleteConfirmOpen.value = false;
  deleteError.value = null;
  void nextTick(() => deleteButton.value?.focus());
}

async function confirmDelete(): Promise<void> {
  const language = props.language;
  if (!language || deleting.value) {
    return;
  }

  deleting.value = true;
  deleteError.value = null;
  try {
    await languagesRepository.delete(language.id);
    if (appStore.selectedLanguageId === language.id) {
      appStore.clearLanguageFilter();
    }
    await appStore.loadLanguages();
    deleteConfirmOpen.value = false;
    emit("deleted", language.id);
  } catch (error) {
    deleteError.value = errorMessage(error);
  } finally {
    deleting.value = false;
  }
}

watch(
  [() => props.open, () => props.language?.id ?? null],
  ([isOpen]) => {
    window.removeEventListener("keydown", onWindowKeyDown, true);

    if (!isOpen) {
      deleteConfirmOpen.value = false;
      return;
    }

    name.value = props.language?.name ?? "";
    const preferred = props.language?.kind ?? props.defaultKind;
    kind.value = props.allowedKinds.includes(preferred)
      ? preferred
      : (props.allowedKinds[0] ?? "language");
    nameTouched.value = false;
    formError.value = null;
    saving.value = false;
    deleting.value = false;
    deleteConfirmOpen.value = false;
    deleteError.value = null;
    chooseInitialColor();
    window.addEventListener("keydown", onWindowKeyDown, true);
    void nextTick(() => {
      nameInput.value?.focus();
      nameInput.value?.select();
    });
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
      @click.self="!saving && !deleting && !deleteConfirmOpen && emit('cancel')"
    >
      <div
        ref="dialog"
        class="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-dialog-title"
        aria-describedby="language-dialog-subtitle"
      >
        <div class="modal-header">
          <h2 id="language-dialog-title" class="modal-title">
            {{
              isEdit
                ? "Edit language, framework, or tool"
                : "Create a language, framework, or tool"
            }}
          </h2>
          <p id="language-dialog-subtitle" class="modal-subtitle">
            {{
              isEdit
                ? "Update its name, type, or accent color."
                : "Give it a name and a color for chips and cards."
            }}
          </p>
        </div>

        <div class="field">
          <label class="field-label" for="language-name">Name <span>*</span></label>
          <input
            id="language-name"
            ref="nameInput"
            v-model="name"
            type="text"
            class="text-input"
            :class="{ 'is-invalid': nameError }"
            maxlength="24"
            autocomplete="off"
            spellcheck="false"
            placeholder="e.g. Kotlin"
            @blur="nameTouched = true"
            @keydown.enter.prevent="saveLanguage"
          />
          <p v-if="nameError" class="field-error">{{ nameError }}</p>
        </div>

        <div class="field">
          <span class="field-label">Type</span>
          <div class="toggle-group" role="group" aria-label="Language type">
            <button
              v-for="option in kindOptions"
              :key="option"
              type="button"
              class="toggle-button"
              :class="{ 'is-active': kind === option }"
              :aria-pressed="kind === option"
              :disabled="option === 'tool' && toolHint !== null"
              :title="option === 'tool' && toolHint ? toolHint : undefined"
              @click="kind = option"
            >
              <svg v-if="kind === option" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {{ KIND_LABELS[option] }}
            </button>
          </div>
          <p v-if="toolHint" class="kind-hint">{{ toolHint }}</p>
        </div>

        <div class="field">
          <span class="field-label">Accent color <span>*</span></span>
          <div class="swatch-row" role="radiogroup" aria-label="Accent color">
            <button
              v-for="option in colorOptions"
              :key="option.hex"
              type="button"
              class="swatch"
              :class="{ 'is-selected': isColorSelected(option.hex) }"
              :style="{ background: option.hex }"
              role="radio"
              :aria-checked="isColorSelected(option.hex)"
              :aria-label="`${option.name} ${option.hex.toUpperCase()}`"
              :title="`${option.name} ${option.hex.toUpperCase()}`"
              @click="selectedColor = option.hex"
            >
              <svg
                v-if="isColorSelected(option.hex)"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
            </button>
          </div>
          <p class="swatch-caption">{{ swatchCaption }}</p>
        </div>

        <p v-if="formError" class="modal-error" role="alert">{{ formError }}</p>

        <p v-if="deleteHint" class="delete-hint">{{ deleteHint }}</p>

        <div class="modal-actions" :class="{ 'with-delete': isEdit }">
          <button
            v-if="isEdit"
            ref="deleteButton"
            type="button"
            class="delete-button"
            :disabled="deleteDisabled"
            :title="deleteBlocked ? 'This language is in use.' : 'Delete language'"
            @click="openDeleteConfirm"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.8 4.4h10.4M6 4.4V2.8h4v1.6M4.4 4.4l.6 8.8h6l.6-8.8" />
            </svg>
            Delete
          </button>

          <div class="actions-right">
            <button
              type="button"
              class="secondary-button"
              :disabled="saving || deleting"
              @click="emit('cancel')"
            >
              Cancel
            </button>
            <button
              type="button"
              class="primary-button"
              :disabled="!canSave"
              @click="saveLanguage"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {{
                saving
                  ? isEdit
                    ? "Saving..."
                    : "Creating..."
                  : isEdit
                    ? "Save changes"
                    : "Create language"
              }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      :open="deleteConfirmOpen"
      :title="deleteTitle"
      body="This removes the language. No saved meanings use it."
      confirm-label="Delete language"
      cancel-label="Cancel"
      variant="danger"
      :busy="deleting"
      :error-message="deleteError"
      @cancel="closeDeleteConfirm"
      @confirm="confirmDelete"
    />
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

.modal-header {
  margin-bottom: 18px;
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
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.text-input:focus {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.text-input.is-invalid {
  border-color: var(--danger);
  box-shadow: inset 0 0 0 1px var(--danger);
}

.text-input::placeholder {
  color: var(--text-muted);
}

.field-error {
  margin: 6px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.toggle-group {
  display: flex;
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

.toggle-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.kind-hint {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.4;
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

.swatch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}

.swatch {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 16%, transparent);
  transition: box-shadow 120ms ease;
}

.swatch:hover {
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 40%, transparent);
}

.swatch.is-selected {
  box-shadow:
    0 0 0 2px var(--surface-card),
    0 0 0 3px var(--accent);
}

.swatch svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--on-swatch);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.swatch-caption {
  margin: 9px 0 0;
  color: var(--text-muted);
  font-size: 11.5px;
}

.modal-error {
  margin: 12px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.delete-hint {
  margin: 12px 0 0;
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.45;
}

.modal-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.modal-actions.with-delete {
  justify-content: space-between;
}

.actions-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.secondary-button,
.primary-button,
.delete-button {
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
    color 120ms ease,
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

.delete-button {
  padding: 0 10px;
  color: var(--danger);
}

.delete-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}

.primary-button svg,
.delete-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.secondary-button:disabled,
.primary-button:disabled,
.delete-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
