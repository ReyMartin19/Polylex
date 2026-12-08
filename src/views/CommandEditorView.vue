<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { RouterLink, onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import AutoGrowTextarea from "../components/AutoGrowTextarea.vue";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import CreateLanguageModal from "../components/CreateLanguageModal.vue";
import { errorMessage } from "../db/errors";
import {
  commandsRepository,
  tagsRepository,
} from "../db/repositories";
import { themedLanguageColor } from "../lib/languageColor";
import { groupLanguages } from "../lib/languageGroups";
import { useAppStore } from "../stores/app";
import type {
  Language,
  LanguageWithMeaningCount,
  Tag,
} from "../types/models";

const MAX_STEPS = 30;

interface EditorStep {
  uid: string;
  command: string;
  note: string;
  commandTouched: boolean;
}

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();

const isEdit = computed(() => route.name === "command-edit");
const editCommandId = computed(() => Number(route.params.id));
const backLocation = computed(() =>
  isEdit.value &&
  Number.isInteger(editCommandId.value) &&
  editCommandId.value > 0
    ? { name: "command-detail", params: { id: editCommandId.value } }
    : { name: "commands" },
);

const titleInput = ref<HTMLInputElement | null>(null);
const languageTrigger = ref<HTMLButtonElement | null>(null);
const languageMenuRef = ref<HTMLElement | null>(null);
const stepsAreaRef = ref<HTMLElement | null>(null);

const title = ref("");
const description = ref("");
const languageId = ref<number | null>(null);
const tags = ref<string[]>([]);
const steps = ref<EditorStep[]>([]);
const commandId = ref<number | null>(null);

const loading = ref(false);
const notFound = ref(false);
const loadError = ref<string | null>(null);
const saving = ref(false);
const showErrors = ref(false);
const formError = ref<string | null>(null);

const languageOpen = ref(false);
const createLanguageOpen = ref(false);
const discardOpen = ref(false);
const pasteNotice = ref<string | null>(null);
const duplicateCommandId = ref<number | null>(null);

const tagDraft = ref("");
const tagSuggestions = ref<Tag[]>([]);
const tagsOpen = ref(false);

const initialSnapshot = ref("");
const allowLeave = ref(false);
const pendingPath = ref<string | null>(null);

let uidCounter = 0;
let duplicateRequest = 0;
let tagRequest = 0;

function newUid(): string {
  uidCounter += 1;
  return `step-${uidCounter}`;
}

function newStep(): EditorStep {
  return {
    uid: newUid(),
    command: "",
    note: "",
    commandTouched: false,
  };
}

const selectedLanguage = computed(
  () =>
    appStore.languages.find((language) => language.id === languageId.value) ??
    null,
);

const languageGroups = computed(() => groupLanguages(appStore.languages));

const stepCountLabel = computed(
  () => `${steps.value.length} ${steps.value.length === 1 ? "step" : "steps"}`,
);

const titleError = computed(() =>
  title.value.trim() ? null : "Enter a title.",
);

const stepsMissing = computed(() => steps.value.length === 0);

function commandError(step: EditorStep): string | null {
  return step.command.trim() ? null : "Enter a command.";
}

function showCommandError(step: EditorStep): boolean {
  return Boolean(
    commandError(step) && (showErrors.value || step.commandTouched),
  );
}

const hasStepError = computed(() =>
  steps.value.some((step) => commandError(step) !== null),
);

const duplicateMessage = computed(() => {
  if (duplicateCommandId.value === null) {
    return null;
  }
  const language = selectedLanguage.value;
  return language
    ? `A command with this title already exists for ${language.name}.`
    : "A command with this title already exists.";
});

const isDirty = computed(() => {
  if (!initialSnapshot.value) {
    return false;
  }
  return snapshotString() !== initialSnapshot.value;
});

function snapshotValue(): unknown {
  return {
    title: title.value,
    description: description.value,
    languageId: languageId.value,
    tags: [...tags.value],
    steps: steps.value.map((step) => ({
      command: step.command,
      note: step.note,
    })),
  };
}

function snapshotString(): string {
  return JSON.stringify(snapshotValue());
}

function languageColor(language: LanguageWithMeaningCount): string {
  return themedLanguageColor(language.color, appStore.theme);
}

function clearFormErrorIfValid(): void {
  if (
    !titleError.value &&
    !stepsMissing.value &&
    !hasStepError.value
  ) {
    formError.value = null;
  }
}

function clearStepNotice(): void {
  pasteNotice.value = null;
}

function focusStepField(uid: string, field: "command" | "note"): void {
  void nextTick(() => {
    const element = stepsAreaRef.value?.querySelector<HTMLElement>(
      `[data-step-uid="${uid}"] [data-step-field="${field}"]`,
    );
    element?.focus();
  });
}

function addStep(afterIndex: number | null = null, focus = true): void {
  if (steps.value.length >= MAX_STEPS) {
    pasteNotice.value = "A command can have at most 30 steps.";
    return;
  }

  const step = newStep();
  const index = afterIndex ?? steps.value.length - 1;
  steps.value.splice(index + 1, 0, step);
  clearStepNotice();
  clearFormErrorIfValid();

  if (focus) {
    focusStepField(step.uid, "command");
  }
}

function removeStep(index: number): void {
  if (steps.value.length <= 1) {
    return;
  }
  steps.value.splice(index, 1);
  clearStepNotice();
  clearFormErrorIfValid();
}

function moveStep(index: number, direction: -1 | 1): void {
  const target = index + direction;
  if (target < 0 || target >= steps.value.length) {
    return;
  }

  const [step] = steps.value.splice(index, 1);
  steps.value.splice(target, 0, step);
  clearStepNotice();
  clearFormErrorIfValid();
}

function onStepKeyDown(
  event: KeyboardEvent,
  step: EditorStep,
  index: number,
): void {
  if (
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    (event.key === "ArrowUp" || event.key === "ArrowDown")
  ) {
    event.preventDefault();
    const direction = event.key === "ArrowUp" ? -1 : 1;
    const target = index + direction;
    if (target < 0 || target >= steps.value.length) {
      return;
    }
    const field =
      event.target instanceof HTMLElement &&
      event.target.dataset.stepField === "note"
        ? "note"
        : "command";
    moveStep(index, direction);
    focusStepField(step.uid, field);
    return;
  }

  if (
    event.key === "Enter" &&
    event.target instanceof HTMLElement &&
    event.target.dataset.stepField === "command"
  ) {
    if (event.isComposing) {
      return;
    }
    event.preventDefault();
    if (!step.command.trim()) {
      return;
    }
    addStep(index);
  }
}

function onStepPaste(
  event: ClipboardEvent,
  step: EditorStep,
  index: number,
): void {
  const raw = event.clipboardData?.getData("text") ?? "";
  if (!/[\r\n]/.test(raw)) {
    return;
  }

  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  event.preventDefault();
  if (lines.length === 0) {
    return;
  }

  let remaining = [...lines];
  if (!step.command.trim()) {
    step.command = remaining.shift() ?? "";
  }

  const available = Math.max(0, MAX_STEPS - steps.value.length);
  const accepted = remaining.slice(0, available);
  const dropped = remaining.length - accepted.length;

  if (accepted.length > 0) {
    const inserted = accepted.map((command) => {
      const created = newStep();
      created.command = command;
      return created;
    });
    steps.value.splice(index + 1, 0, ...inserted);
  }

  pasteNotice.value =
    dropped > 0
      ? `Only 30 steps are allowed, so ${dropped} ${
          dropped === 1 ? "line was" : "lines were"
        } not added.`
      : null;
  clearFormErrorIfValid();
}

function onTitleInput(): void {
  duplicateCommandId.value = null;
  clearFormErrorIfValid();
}

async function checkDuplicate(): Promise<void> {
  const value = title.value.trim();
  duplicateCommandId.value = null;
  if (!value) {
    return;
  }

  const language = languageId.value;
  const requestId = ++duplicateRequest;

  try {
    const existing = await commandsRepository.findByTitle(
      value,
      language,
      commandId.value,
    );
    if (requestId !== duplicateRequest) {
      return;
    }
    if (title.value.trim() !== value || languageId.value !== language) {
      return;
    }
    duplicateCommandId.value = existing?.id ?? null;
  } catch {
    // The save path still reports database failures through the banner.
  }
}

function toggleLanguageMenu(): void {
  languageOpen.value = !languageOpen.value;
  if (languageOpen.value) {
    void nextTick(() => focusLanguageOption("selected"));
  }
}

function closeLanguageMenuAndRefocus(): void {
  languageOpen.value = false;
  void nextTick(() => languageTrigger.value?.focus());
}

function languageOptions(): HTMLButtonElement[] {
  return Array.from(
    languageMenuRef.value?.querySelectorAll<HTMLButtonElement>(
      '[role="option"]',
    ) ?? [],
  );
}

function focusLanguageOption(edge: "selected" | "first" | "last"): void {
  const options = languageOptions();
  if (options.length === 0) {
    return;
  }
  if (edge === "last") {
    options[options.length - 1]?.focus();
    return;
  }
  if (edge === "selected") {
    const selected = options.find(
      (option) => option.getAttribute("aria-selected") === "true",
    );
    (selected ?? options[0])?.focus();
    return;
  }
  options[0]?.focus();
}

function moveLanguageFocus(event: KeyboardEvent, direction: 1 | -1): void {
  const options = languageOptions();
  if (options.length === 0) {
    return;
  }
  event.preventDefault();
  const index = options.findIndex((option) => option === document.activeElement);
  if (index < 0) {
    options[0]?.focus();
    return;
  }
  options[Math.max(0, Math.min(index + direction, options.length - 1))]?.focus();
}

function onLanguageTriggerKeyDown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!languageOpen.value) {
      languageOpen.value = true;
      void nextTick(() =>
        focusLanguageOption(event.key === "ArrowUp" ? "last" : "selected"),
      );
    } else {
      moveLanguageFocus(event, event.key === "ArrowDown" ? 1 : -1);
    }
    return;
  }
  if (event.key === "Escape" && languageOpen.value) {
    event.preventDefault();
    event.stopPropagation();
    languageOpen.value = false;
  }
}

function chooseLanguage(nextLanguageId: number | null): void {
  languageId.value = nextLanguageId;
  languageOpen.value = false;
  clearFormErrorIfValid();
  void checkDuplicate();
}

function openCreateLanguage(): void {
  languageOpen.value = false;
  createLanguageOpen.value = true;
}

function onLanguageCreated(language: Language): void {
  languageId.value = language.id;
  createLanguageOpen.value = false;
  clearFormErrorIfValid();
  void checkDuplicate();
  void nextTick(() => languageTrigger.value?.focus());
}

async function loadTagSuggestions(): Promise<void> {
  const requestId = ++tagRequest;
  try {
    const suggestions = await tagsRepository.search(tagDraft.value);
    if (requestId !== tagRequest) {
      return;
    }
    tagSuggestions.value = suggestions.filter(
      (tag) => !tags.value.includes(tag.name),
    );
  } catch {
    if (requestId === tagRequest) {
      tagSuggestions.value = [];
    }
  }
}

function onTagInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  const value = input.value;
  if (value.includes(",")) {
    const parts = value.split(",");
    const remainder = parts.pop() ?? "";
    for (const part of parts) {
      addTag(part);
    }
    tagDraft.value = remainder.trimStart();
  } else {
    tagDraft.value = value;
  }
  tagsOpen.value = true;
  void loadTagSuggestions();
}

function addTag(raw: string): boolean {
  const normalized = raw.trim().toLowerCase().replace(/^#+/, "").slice(0, 24);
  if (!normalized || tags.value.includes(normalized) || tags.value.length >= 10) {
    return false;
  }
  tags.value.push(normalized);
  tagDraft.value = "";
  tagsOpen.value = false;
  clearFormErrorIfValid();
  return true;
}

function onTagKeyDown(event: KeyboardEvent): void {
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addTag(tagDraft.value);
    return;
  }
  if (event.key === "Backspace" && !tagDraft.value && tags.value.length > 0) {
    event.preventDefault();
    tags.value.pop();
    clearFormErrorIfValid();
    return;
  }
  if (event.key === "Escape" && tagsOpen.value) {
    event.preventDefault();
    event.stopPropagation();
    tagsOpen.value = false;
  }
}

function removeTag(name: string): void {
  tags.value = tags.value.filter((tag) => tag !== name);
  clearFormErrorIfValid();
}

async function focusFirstInvalid(): Promise<void> {
  if (titleError.value) {
    titleInput.value?.focus();
    return;
  }
  if (stepsMissing.value) {
    return;
  }
  const index = steps.value.findIndex((step) => commandError(step) !== null);
  if (index < 0) {
    return;
  }
  focusStepField(steps.value[index].uid, "command");
}

async function save(): Promise<void> {
  if (saving.value) {
    return;
  }

  showErrors.value = true;
  formError.value = null;
  languageOpen.value = false;
  tagsOpen.value = false;

  if (titleError.value || stepsMissing.value || hasStepError.value) {
    formError.value = "Fix the required fields before saving.";
    await focusFirstInvalid();
    return;
  }

  saving.value = true;
  let savedId: number | null = null;

  try {
    const input = {
      title: title.value.trim(),
      languageId: languageId.value,
      description: description.value.trim() || null,
      steps: steps.value.map((step) => ({
        command: step.command.trim(),
        note: step.note.trim() || null,
      })),
      tags: tags.value,
    };
    const saved =
      isEdit.value && commandId.value !== null
        ? await commandsRepository.update(commandId.value, input)
        : await commandsRepository.create(input);
    savedId = saved.id;
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    saving.value = false;
  }

  if (savedId === null) {
    return;
  }

  commandId.value = savedId;
  try {
    await appStore.loadLanguages();
  } catch (error) {
    console.error("Polylex could not refresh the language list.", error);
  }

  allowLeave.value = true;
  await router.replace({ name: "command-detail", params: { id: savedId } });
}

function applyCommand(detail: {
  id: number;
  title: string;
  description: string | null;
  language: { id: number } | null;
  steps: { command: string; note: string | null }[];
  tags: Tag[];
}): void {
  commandId.value = detail.id;
  title.value = detail.title;
  description.value = detail.description ?? "";
  languageId.value = detail.language?.id ?? null;
  tags.value = detail.tags.map((tag) => tag.name);
  steps.value = detail.steps.map((step) => ({
    uid: newUid(),
    command: step.command,
    note: step.note ?? "",
    commandTouched: false,
  }));
  if (steps.value.length === 0) {
    steps.value = [newStep()];
  }
}

async function loadEditor(): Promise<void> {
  loading.value = true;
  notFound.value = false;
  loadError.value = null;
  initialSnapshot.value = "";
  showErrors.value = false;
  formError.value = null;
  duplicateCommandId.value = null;
  pasteNotice.value = null;
  languageOpen.value = false;
  tagsOpen.value = false;
  tagDraft.value = "";
  allowLeave.value = false;
  pendingPath.value = null;

  if (!isEdit.value) {
    commandId.value = null;
    title.value = "";
    description.value = "";
    languageId.value = null;
    tags.value = [];
    steps.value = [newStep()];
    initialSnapshot.value = snapshotString();
    loading.value = false;
    void nextTick(() => titleInput.value?.focus());
    return;
  }

  const id = editCommandId.value;
  if (!Number.isInteger(id) || id <= 0) {
    notFound.value = true;
    loading.value = false;
    return;
  }

  try {
    const detail = await commandsRepository.get(id);
    if (!detail) {
      notFound.value = true;
      loading.value = false;
      return;
    }
    applyCommand(detail);
    initialSnapshot.value = snapshotString();
    loading.value = false;
  } catch (error) {
    notFound.value = true;
    loadError.value = errorMessage(error);
    loading.value = false;
  }
}

function requestLeave(): void {
  if (isDirty.value) {
    pendingPath.value = router.resolve(backLocation.value).fullPath;
    discardOpen.value = true;
    return;
  }
  void router.push(backLocation.value);
}

function cancelDiscard(): void {
  discardOpen.value = false;
  pendingPath.value = null;
}

function confirmDiscard(): void {
  discardOpen.value = false;
  allowLeave.value = true;
  const path = pendingPath.value;
  pendingPath.value = null;
  void router.push(path ?? router.resolve(backLocation.value).fullPath);
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented) {
    return;
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "s"
  ) {
    event.preventDefault();
    void save();
    return;
  }
  if (event.key === "Escape") {
    if (discardOpen.value || createLanguageOpen.value) {
      return;
    }
    if (languageOpen.value) {
      event.preventDefault();
      languageOpen.value = false;
      return;
    }
    if (tagsOpen.value) {
      event.preventDefault();
      tagsOpen.value = false;
      return;
    }
    event.preventDefault();
    requestLeave();
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!(event.target instanceof HTMLElement)) {
    return;
  }
  if (languageOpen.value && !event.target.closest(".language-select")) {
    languageOpen.value = false;
  }
  if (tagsOpen.value && !event.target.closest(".tag-field")) {
    tagsOpen.value = false;
  }
}

watch(
  () => [route.name, route.params.id],
  () => {
    void loadEditor();
  },
);

onBeforeRouteLeave((to) => {
  if (allowLeave.value || !isDirty.value) {
    return true;
  }
  pendingPath.value = to.fullPath;
  discardOpen.value = true;
  return false;
});

onMounted(() => {
  window.addEventListener("keydown", onWindowKeyDown);
  document.addEventListener("pointerdown", onDocumentPointerDown);
  void loadEditor();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
});
</script>

<template>
  <section class="command-editor-page">
    <div v-if="loading" class="editor-loading" aria-live="polite">
      Loading command&hellip;
    </div>

    <div v-else-if="notFound" class="not-found-state">
      <span class="not-found-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <rect x="2.6" y="3.8" width="14.8" height="12.4" rx="2" />
          <path d="m6.2 8 2.2 2.2-2.2 2.2M11 12.4h3" />
        </svg>
      </span>
      <h1 class="not-found-title">Command not found</h1>
      <p class="not-found-subtitle">
        {{
          loadError ??
          "This command could not be loaded or may have been deleted."
        }}
      </p>
      <RouterLink class="primary-button" :to="{ name: 'commands' }">
        Back to Commands
      </RouterLink>
    </div>

    <template v-else>
      <header class="editor-header">
        <div class="header-main">
          <RouterLink class="back-link" :to="backLocation">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M13 8H3.4M7 4.4 3.4 8 7 11.6" />
            </svg>
            {{
              isEdit ? `Commands / ${title.trim() || "Command"}` : "Commands"
            }}
          </RouterLink>

          <p class="page-label">Command editor</p>
          <h1 class="page-title">
            {{ isEdit ? "Edit command" : "Add command" }}
          </h1>
          <p class="page-subtitle">
            {{
              isEdit
                ? "Update the command or its steps."
                : "Save a command or a whole setup sequence."
            }}
          </p>
        </div>

        <div class="header-actions">
          <button type="button" class="secondary-button" @click="requestLeave">
            Cancel
          </button>
          <button
            type="button"
            class="primary-button save-button"
            :disabled="saving"
            @click="save"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
            {{ saving ? "Saving..." : isEdit ? "Save changes" : "Save command" }}
          </button>
        </div>
      </header>

      <div class="editor-grid">
        <section class="details-card" aria-labelledby="command-details-title">
          <h2 id="command-details-title" class="card-heading">Command details</h2>

          <div class="details-fields">
            <div class="field">
              <label class="field-label" for="command-title">
                Title <span class="required">*</span>
              </label>
              <input
                id="command-title"
                ref="titleInput"
                v-model="title"
                type="text"
                class="text-input"
                :class="{ 'is-invalid': showErrors && titleError }"
                maxlength="80"
                autocomplete="off"
                placeholder="e.g. Run a Laravel project"
                @blur="checkDuplicate()"
                @input="onTitleInput"
              />
              <p v-if="showErrors && titleError" class="field-error">
                {{ titleError }}
              </p>
              <p v-else-if="duplicateCommandId" class="duplicate-hint">
                {{ duplicateMessage }}
                <RouterLink
                  class="inline-link"
                  :to="{
                    name: 'command-detail',
                    params: { id: duplicateCommandId },
                  }"
                >
                  Open it
                </RouterLink>
              </p>
            </div>

            <div class="field">
              <span class="field-label">Language, framework, or tool (optional)</span>
              <div class="language-row">
                <div class="language-select">
                  <button
                    ref="languageTrigger"
                    type="button"
                    class="select-trigger"
                    aria-haspopup="listbox"
                    :aria-expanded="languageOpen"
                    @click="toggleLanguageMenu"
                    @keydown="onLanguageTriggerKeyDown"
                  >
                    <template v-if="selectedLanguage">
                      <span
                        class="select-dot"
                        :style="{ background: languageColor(selectedLanguage) }"
                        aria-hidden="true"
                      />
                      <span
                        class="select-value"
                        :style="{ color: languageColor(selectedLanguage) }"
                      >
                        {{ selectedLanguage.name }}
                      </span>
                    </template>
                    <span v-else class="select-placeholder">None</span>
                    <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m5 6.5 3 3 3-3" />
                    </svg>
                  </button>

                  <div
                    v-if="languageOpen"
                    ref="languageMenuRef"
                    class="language-menu"
                    role="listbox"
                    aria-label="Language, framework, or tool"
                    @keydown.down="moveLanguageFocus($event, 1)"
                    @keydown.up="moveLanguageFocus($event, -1)"
                    @keydown.esc.stop.prevent="closeLanguageMenuAndRefocus"
                  >
                    <button
                      type="button"
                      class="language-option"
                      role="option"
                      :aria-selected="languageId === null"
                      @click="chooseLanguage(null)"
                    >
                      <span class="option-none">None</span>
                      <svg
                        v-if="languageId === null"
                        class="option-check"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path d="m3.5 8.5 3 3 6-7" />
                      </svg>
                    </button>

                    <template v-for="group in languageGroups" :key="group.kind">
                      <p class="language-group-label">{{ group.label }}</p>
                      <button
                        v-for="language in group.languages"
                        :key="language.id"
                        type="button"
                        class="language-option"
                        role="option"
                        :aria-selected="languageId === language.id"
                        @click="chooseLanguage(language.id)"
                      >
                        <span
                          class="option-dot"
                          :style="{ background: languageColor(language) }"
                          aria-hidden="true"
                        />
                        <span
                          class="option-name"
                          :style="{ color: languageColor(language) }"
                        >
                          {{ language.name }}
                        </span>
                        <svg
                          v-if="languageId === language.id"
                          class="option-check"
                          viewBox="0 0 16 16"
                          aria-hidden="true"
                        >
                          <path d="m3.5 8.5 3 3 6-7" />
                        </svg>
                      </button>
                    </template>
                  </div>
                </div>

                <button type="button" class="new-language" @click="openCreateLanguage">
                  New language
                </button>
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="command-description">
                Description
              </label>
              <AutoGrowTextarea
                id="command-description"
                v-model="description"
                class="text-area"
                :maxlength="200"
                placeholder="e.g. First-time setup after cloning"
                @input="clearFormErrorIfValid"
              />
            </div>

            <div class="field tag-field">
              <span class="field-label">Tags</span>
              <div
                class="tag-input"
                :class="{ 'is-focused': tagsOpen }"
                @mousedown="tagsOpen = true"
              >
                <span v-for="tag in tags" :key="tag" class="tag-chip">
                  #{{ tag }}
                  <button
                    type="button"
                    class="tag-remove"
                    :aria-label="`Remove tag ${tag}`"
                    @click.stop="removeTag(tag)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" />
                    </svg>
                  </button>
                </span>
                <input
                  :value="tagDraft"
                  type="text"
                  class="tag-text-input"
                  :disabled="tags.length >= 10"
                  :placeholder="tags.length === 0 ? 'Add a tag' : ''"
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="Add a tag"
                  @input="onTagInput"
                  @keydown="onTagKeyDown"
                  @focus="tagsOpen = true; loadTagSuggestions()"
                />
              </div>
              <p v-if="tags.length >= 10" class="field-hint">
                Up to 10 tags per command.
              </p>
              <div v-if="tagsOpen && tagSuggestions.length > 0" class="tag-suggestions">
                <button
                  v-for="tag in tagSuggestions"
                  :key="tag.id"
                  type="button"
                  class="tag-suggestion"
                  @mousedown.prevent="addTag(tag.name)"
                >
                  #{{ tag.name }}
                </button>
              </div>
            </div>
          </div>

          <p class="details-helper">
            Give the sequence a clear title so the first step is easy to find.
          </p>
        </section>

        <section class="steps-area" aria-labelledby="steps-title">
          <div class="steps-header">
            <div class="steps-heading">
              <h2 id="steps-title" class="steps-title">Steps</h2>
              <span class="steps-count">{{ stepCountLabel }}</span>
            </div>
            <button
              type="button"
              class="secondary-button add-step"
              :disabled="steps.length >= 30"
              @click="addStep()"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 3.2v9.6M3.2 8h9.6" />
              </svg>
              Add step
            </button>
          </div>

          <div ref="stepsAreaRef" class="steps-list">
            <article
              v-for="(step, index) in steps"
              :key="step.uid"
              class="step-card"
              :data-step-uid="step.uid"
            >
              <span class="step-number" aria-hidden="true">{{ index + 1 }}</span>

              <div class="step-fields">
                <div class="field">
                  <label
                    class="field-label"
                    :for="`step-command-${step.uid}`"
                  >
                    Command <span class="required">*</span>
                  </label>
                  <AutoGrowTextarea
                    :id="`step-command-${step.uid}`"
                    v-model="step.command"
                    class="text-area step-command-input"
                    :class="{ 'is-invalid': showCommandError(step) }"
                    :maxlength="500"
                    :rows="1"
                    placeholder="e.g. composer install"
                    spellcheck="false"
                    data-step-field="command"
                    @blur="step.commandTouched = true"
                    @input="clearFormErrorIfValid"
                    @keydown="onStepKeyDown($event, step, index)"
                    @paste="onStepPaste($event, step, index)"
                  />
                  <p v-if="showCommandError(step)" class="field-error">
                    {{ commandError(step) }}
                  </p>
                </div>

                <div class="field">
                  <label class="field-label" :for="`step-note-${step.uid}`">
                    Note
                  </label>
                  <AutoGrowTextarea
                    :id="`step-note-${step.uid}`"
                    v-model="step.note"
                    class="text-area"
                    :maxlength="160"
                    :rows="1"
                    placeholder="Optional note, for example first time only"
                    data-step-field="note"
                    @input="clearFormErrorIfValid"
                    @keydown="onStepKeyDown($event, step, index)"
                  />
                </div>
              </div>

              <div class="step-actions">
                <button
                  type="button"
                  class="icon-button"
                  aria-label="Move up"
                  title="Move up"
                  :disabled="index === 0"
                  @click="moveStep(index, -1)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m4.5 9.5 3.5-3.5 3.5 3.5" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="icon-button"
                  aria-label="Move down"
                  title="Move down"
                  :disabled="index === steps.length - 1"
                  @click="moveStep(index, 1)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="icon-button remove-step"
                  aria-label="Remove step"
                  title="Remove step"
                  :disabled="steps.length <= 1"
                  @click="removeStep(index)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" />
                  </svg>
                </button>
              </div>
            </article>
          </div>

          <p v-if="pasteNotice" class="paste-notice" role="status">
            {{ pasteNotice }}
          </p>
          <p class="steps-hint">
            Press Enter in a command to add the next step.
          </p>

          <p v-if="formError" class="form-error" role="alert">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2.3 1.9 13.3h12.2L8 2.3Z" />
              <path d="M8 6.4v3.2" />
              <circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none" />
            </svg>
            {{ formError }}
          </p>
        </section>
      </div>
    </template>

    <ConfirmDialog
      :open="discardOpen"
      title="Discard changes?"
      body="Your changes haven't been saved yet. Leaving now will lose them."
      confirm-label="Discard"
      cancel-label="Keep editing"
      variant="danger"
      @cancel="cancelDiscard"
      @confirm="confirmDiscard"
    />

    <CreateLanguageModal
      :open="createLanguageOpen"
      default-kind="tool"
      @cancel="createLanguageOpen = false"
      @created="onLanguageCreated"
    />
  </section>
</template>

<style scoped>
.command-editor-page {
  container-type: inline-size;
  container-name: command-editor;
  min-height: 100%;
}

.editor-loading {
  padding: 40px 0;
  color: var(--text-muted);
  font-size: 13px;
}

.editor-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 24px;
}

.header-main {
  min-width: 0;
}

.header-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 30px;
  margin: 0 0 12px -4px;
  padding: 0 9px 0 4px;
  overflow: hidden;
  border-radius: var(--radius-button);
  color: var(--text-muted);
  font-size: 12.5px;
  text-overflow: ellipsis;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.back-link:hover {
  background: var(--accent-subtle);
  color: var(--text);
}

.back-link svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.page-label {
  margin: 0 0 8px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.09em;
  line-height: 1.2;
  text-transform: uppercase;
}

.page-title {
  margin: 0;
  color: var(--text);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.08;
}

.page-subtitle {
  max-width: 60ch;
  margin: 9px 0 0;
  color: var(--text-muted);
  font-size: 13.5px;
  line-height: 1.45;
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
    opacity 120ms ease;
}

.primary-button {
  background: var(--accent);
  color: var(--accent-contrast);
}

.primary-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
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

.primary-button svg,
.secondary-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.editor-grid {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  align-items: start;
  gap: 14px;
}

.details-card {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.card-heading {
  margin: 0 0 13px;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}

.details-fields {
  display: grid;
  gap: 12px;
}

.details-helper {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.field {
  min-width: 0;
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

.required {
  color: var(--danger);
}

.text-input,
.select-trigger,
.text-area {
  width: 100%;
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

.text-input,
.select-trigger {
  height: 36px;
  padding: 0 10px;
}

.text-input::placeholder,
.text-area::placeholder {
  color: var(--text-muted);
}

.text-input:focus,
.text-area:focus,
.select-trigger:focus {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.text-input.is-invalid,
.text-area.is-invalid {
  border-color: var(--danger);
  box-shadow: inset 0 0 0 1px var(--danger);
}

.text-area {
  display: block;
  min-height: 36px;
  padding: 8px 10px;
  overflow-y: hidden;
  line-height: 1.5;
  resize: none;
}

.field-error {
  margin: 6px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.duplicate-hint {
  margin: 6px 0 0;
  color: var(--warn-text);
  font-size: 12px;
  line-height: 1.4;
}

.inline-link {
  margin-left: 4px;
  color: var(--accent);
  font-weight: 600;
  text-decoration: none;
}

.inline-link:hover {
  text-decoration: underline;
}

.field-hint {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.4;
}

.language-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.language-select {
  position: relative;
  flex: 1;
  min-width: 0;
}

.select-trigger {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 30px 0 10px;
  text-align: left;
}

.select-trigger:focus-visible {
  outline: none;
}

.select-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.select-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.select-placeholder {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.select-chevron {
  position: absolute;
  right: 10px;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

.language-menu {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  z-index: 35;
  width: 100%;
  min-width: 250px;
  max-height: 250px;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  box-shadow: 0 12px 30px color-mix(in srgb, var(--text) 18%, transparent);
}

.language-group-label {
  margin: 7px 0 3px;
  padding: 0 7px;
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.language-group-label:first-child {
  margin-top: 2px;
}

.language-option {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-height: 30px;
  padding: 4px 7px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  font-size: 12.5px;
  text-align: left;
}

.language-option:hover,
.language-option[aria-selected="true"] {
  background: var(--accent-subtle);
  color: var(--text);
}

.option-none {
  flex: 1;
  min-width: 0;
}

.option-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.option-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.option-check {
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.new-language {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-card);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.new-language:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-subtle);
  color: var(--text);
}

.tag-field {
  position: relative;
}

.tag-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 4px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-main);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.tag-input:focus-within,
.tag-input.is-focused {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 5px 0 8px;
  border-radius: var(--radius-small);
  background: var(--surface-chip);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.tag-remove {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 3px;
  color: var(--text-muted);
}

.tag-remove:hover {
  background: color-mix(in srgb, var(--danger) 16%, transparent);
  color: var(--danger);
}

.tag-remove svg {
  width: 10px;
  height: 10px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
}

.tag-text-input {
  flex: 1;
  min-width: 76px;
  height: 26px;
  padding: 0 3px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
}

.tag-text-input::placeholder {
  color: var(--text-muted);
}

.tag-suggestions {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 25;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  width: min(320px, 100%);
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  box-shadow: 0 10px 26px color-mix(in srgb, var(--text) 16%, transparent);
}

.tag-suggestion {
  height: 24px;
  padding: 0 8px;
  border-radius: var(--radius-small);
  background: var(--surface-chip);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.tag-suggestion:hover {
  background: var(--accent-subtle);
  color: var(--accent);
}

.steps-area {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.steps-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.steps-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.steps-title {
  margin: 0;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}

.steps-count {
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.3;
  white-space: nowrap;
}

.add-step {
  flex: 0 0 auto;
  height: 32px;
  padding: 0 10px;
  font-size: 12px;
}

.steps-list {
  display: grid;
  gap: 10px;
}

.step-card {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.step-number {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-top: 21px;
  border-radius: 6px;
  background: var(--surface-chip);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1;
}

.step-fields {
  display: grid;
  gap: 10px;
  min-width: 0;
}

.step-command-input {
  min-height: 38px;
  padding: 9px 10px;
  background: var(--surface-code);
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.step-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.icon-button {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.icon-button:hover:not(:disabled) {
  background: var(--accent-subtle);
  color: var(--accent);
}

.icon-button.remove-step:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--danger);
}

.icon-button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.icon-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.paste-notice {
  margin: 9px 0 0;
  color: var(--warn-text);
  font-size: 11.5px;
  line-height: 1.45;
}

.steps-hint {
  margin: 10px 0 0;
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 1.45;
}

.form-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 10px 0 0;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--danger) 42%, transparent);
  border-radius: var(--radius-button);
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
  font-size: 12px;
  line-height: 1.45;
}

.form-error svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.not-found-state {
  display: flex;
  min-height: 360px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  text-align: center;
}

.not-found-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  margin-bottom: 13px;
  border-radius: var(--radius-button);
  background: var(--accent-subtle);
  color: var(--accent);
}

.not-found-icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.not-found-title {
  margin: 0;
  color: var(--text);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.not-found-subtitle {
  margin: 7px 0 16px;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.45;
}

@container command-editor (max-width: 899px) {
  .editor-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .details-fields {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .details-helper {
    margin-top: 12px;
  }
}

@container command-editor (max-width: 619px) {
  .details-fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .step-card {
    grid-template-columns: 26px minmax(0, 1fr);
  }

  .step-actions {
    grid-column: 2;
    justify-self: end;
  }
}
</style>
