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
import LinkMeaningModal from "../components/LinkMeaningModal.vue";
import { DuplicateWordError, errorMessage } from "../db/errors";
import {
  tagsRepository,
  wordsRepository,
} from "../db/repositories";
import { themedLanguageColor } from "../lib/languageColor";
import { useAppStore } from "../stores/app";
import type {
  Language,
  LanguageKind,
  LanguageWithMeaningCount,
  LinkedMeaning,
  MeaningRelation,
  SaveWordInput,
  Tag,
  WordKind,
} from "../types/models";

const WORD_KINDS: WordKind[] = [
  "Keyword",
  "Operator",
  "Symbol",
  "Function",
  "Directive",
];

interface EditorLink {
  target: LinkedMeaning;
  relation: MeaningRelation;
  note: string | null;
}

interface EditorTouched {
  language: boolean;
  title: boolean;
  description: boolean;
  example: boolean;
}

interface EditorMeaning {
  uid: string;
  id: number | null;
  languageId: number | null;
  title: string;
  description: string;
  example: string;
  gotcha: string;
  tags: string[];
  links: EditorLink[];
  touched: EditorTouched;
}

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();

const isEdit = computed(() => route.name === "word-edit");
const editWordId = computed(() => Number(route.params.id));
const backLocation = computed(() =>
  isEdit.value && Number.isInteger(editWordId.value) && editWordId.value > 0
    ? { name: "word-entry", params: { id: editWordId.value } }
    : { name: "library" },
);

const wordInput = ref<HTMLInputElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const languageMenuRef = ref<HTMLElement | null>(null);

const word = ref("");
const kind = ref<WordKind>("Keyword");
const meanings = ref<EditorMeaning[]>([]);
const activeUid = ref("");
const wordId = ref<number | null>(null);

const loading = ref(false);
const notFound = ref(false);
const loadError = ref<string | null>(null);
const saving = ref(false);
const showErrors = ref(false);
const formError = ref<string | null>(null);
const duplicateWordId = ref<number | null>(null);

const openLanguageUid = ref<string | null>(null);
const createLanguageOpen = ref(false);
const libraryLanguageKinds: LanguageKind[] = ["language", "framework"];
const linkOpen = ref(false);
const removeOpen = ref(false);
const removeTargetUid = ref<string | null>(null);
const discardOpen = ref(false);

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
  return `meaning-${uidCounter}`;
}

function createEmptyMeaning(): EditorMeaning {
  return {
    uid: newUid(),
    id: null,
    languageId: null,
    title: "",
    description: "",
    example: "",
    gotcha: "",
    tags: [],
    links: [],
    touched: {
      language: false,
      title: false,
      description: false,
      example: false,
    },
  };
}

const activeMeaning = computed(
  () => meanings.value.find((meaning) => meaning.uid === activeUid.value) ?? null,
);

const activeIndex = computed(() =>
  meanings.value.findIndex((meaning) => meaning.uid === activeUid.value),
);

const activeLinksExcludeIds = computed(() => {
  const ids = new Set<number>();
  if (activeMeaning.value?.id) {
    ids.add(activeMeaning.value.id);
  }
  for (const link of activeMeaning.value?.links ?? []) {
    ids.add(link.target.id);
  }
  return [...ids];
});

const languagesById = computed(() => {
  const map = new Map<number, LanguageWithMeaningCount>();
  for (const language of appStore.libraryLanguages) {
    map.set(language.id, language);
  }
  return map;
});

const allLanguagesUsed = computed(
  () =>
    appStore.libraryLanguages.length > 0 &&
    appStore.libraryLanguages.every((language) =>
      meanings.value.some((meaning) => meaning.languageId === language.id),
    ),
);

const wordError = computed(() =>
  word.value.trim() ? null : "Enter a word or symbol.",
);

function meaningErrors(meaning: EditorMeaning): {
  language: string | null;
  title: string | null;
  description: string | null;
  example: string | null;
} {
  return {
    language:
      meaning.languageId === null || meaning.languageId <= 0
        ? "Choose a language or create one."
        : null,
    title: meaning.title.trim() ? null : "Enter a title.",
    description: meaning.description.trim() ? null : "Enter a description.",
    example: meaning.example.trim() ? null : "Enter a code example.",
  };
}

function meaningHasError(meaning: EditorMeaning): boolean {
  return Object.values(meaningErrors(meaning)).some(Boolean);
}

function hasVisibleMeaningError(meaning: EditorMeaning): boolean {
  if (!meaningHasError(meaning)) {
    return false;
  }
  if (showErrors.value) {
    return true;
  }
  return Object.values(meaning.touched).some(Boolean);
}

function fieldVisibleError(
  meaning: EditorMeaning,
  field: keyof EditorTouched,
): boolean {
  return Boolean(
    meaningErrors(meaning)[field] &&
      (showErrors.value || meaning.touched[field]),
  );
}

function fieldError(
  meaning: EditorMeaning,
  field: keyof EditorTouched,
): string | null {
  return fieldVisibleError(meaning, field) ? meaningErrors(meaning)[field] : null;
}

const isDirty = computed(() => {
  if (!initialSnapshot.value) {
    return false;
  }
  return JSON.stringify(snapshotValue()) !== initialSnapshot.value;
});

function snapshotValue(): unknown {
  return {
    word: word.value,
    kind: kind.value,
    meanings: meanings.value.map((meaning) => ({
      id: meaning.id,
      languageId: meaning.languageId,
      title: meaning.title,
      description: meaning.description,
      example: meaning.example,
      gotcha: meaning.gotcha,
      tags: meaning.tags,
      links: [...meaning.links]
        .map((link) => ({
          target: link.target.id,
          relation: link.relation,
          note: link.note ?? "",
        }))
        .sort((a, b) => a.target - b.target || a.relation.localeCompare(b.relation)),
    })),
  };
}

function snapshotString(): string {
  return JSON.stringify(snapshotValue());
}

function tabLabel(meaning: EditorMeaning, index: number): string {
  if (meaning.languageId !== null) {
    return languagesById.value.get(meaning.languageId)?.name ?? `Meaning ${index + 1}`;
  }
  return `Meaning ${index + 1}`;
}

function languageColor(language: { color: string }): string {
  return themedLanguageColor(language.color, appStore.theme);
}

function linkedLanguageColor(target: LinkedMeaning): string {
  return themedLanguageColor(target.languageColor, appStore.theme);
}

function selectMeaning(uid: string): void {
  activeUid.value = uid;
  openLanguageUid.value = null;
  tagDraft.value = "";
  tagsOpen.value = false;
}

function closeLanguageMenuAndRefocus(): void {
  openLanguageUid.value = null;
  void nextTick(() => {
    panelRef.value
      ?.querySelector<HTMLElement>('[data-field="language"]')
      ?.focus();
  });
}

function toggleLanguageMenu(meaning: EditorMeaning): void {
  const next = openLanguageUid.value === meaning.uid ? null : meaning.uid;
  openLanguageUid.value = next;
  if (next) {
    void nextTick(() => focusLanguageOption("selected"));
  }
}

function languageUsedByOther(meaning: EditorMeaning, languageId: number): boolean {
  return meanings.value.some(
    (other) => other.uid !== meaning.uid && other.languageId === languageId,
  );
}

function chooseLanguage(meaning: EditorMeaning, language: Language): void {
  if (languageUsedByOther(meaning, language.id)) {
    return;
  }
  meaning.languageId = language.id;
  meaning.touched.language = true;
  openLanguageUid.value = null;
  clearFormErrorIfValid();
}

function languageOptions(): HTMLButtonElement[] {
  return Array.from(
    languageMenuRef.value?.querySelectorAll<HTMLButtonElement>(
      '[role="option"]:not(:disabled)',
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

function onLanguageTriggerKeyDown(
  event: KeyboardEvent,
  meaning: EditorMeaning,
): void {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (openLanguageUid.value !== meaning.uid) {
      openLanguageUid.value = meaning.uid;
      void nextTick(() =>
        focusLanguageOption(event.key === "ArrowUp" ? "last" : "selected"),
      );
    } else {
      moveLanguageFocus(event, event.key === "ArrowDown" ? 1 : -1);
    }
    return;
  }
  if (event.key === "Escape" && openLanguageUid.value === meaning.uid) {
    event.preventDefault();
    event.stopPropagation();
    openLanguageUid.value = null;
  }
}

function addMeaning(focusLanguage = true): void {
  if (allLanguagesUsed.value) {
    return;
  }
  const meaning = createEmptyMeaning();
  meanings.value.push(meaning);
  selectMeaning(meaning.uid);
  clearFormErrorIfValid();
  if (focusLanguage) {
    void nextTick(() => {
      panelRef.value
        ?.querySelector<HTMLElement>('[data-field="language"]')
        ?.focus();
    });
  }
}

function requestRemoveMeaning(): void {
  const meaning = activeMeaning.value;
  if (!meaning || meanings.value.length <= 1) {
    return;
  }
  removeTargetUid.value = meaning.uid;
  removeOpen.value = true;
}

const removeTarget = computed(
  () =>
    meanings.value.find((meaning) => meaning.uid === removeTargetUid.value) ?? null,
);

const removeBody = computed(() => {
  const target = removeTarget.value;
  const language = target?.languageId
    ? languagesById.value.get(target.languageId)
    : null;
  const name = language ? `the ${language.name} meaning` : "this meaning";
  return `This removes ${name} from the word when you save. Other meanings stay in your library.`;
});

function confirmRemoveMeaning(): void {
  const target = removeTarget.value;
  if (!target || meanings.value.length <= 1) {
    removeOpen.value = false;
    return;
  }
  const targetId = target.id;
  const index = meanings.value.findIndex((meaning) => meaning.uid === target.uid);

  meanings.value = meanings.value.filter((meaning) => meaning.uid !== target.uid);
  if (targetId !== null) {
    for (const meaning of meanings.value) {
      meaning.links = meaning.links.filter((link) => link.target.id !== targetId);
    }
  }
  if (activeUid.value === target.uid) {
    const next = meanings.value[Math.min(index, meanings.value.length - 1)];
    activeUid.value = next?.uid ?? "";
  }
  removeOpen.value = false;
  removeTargetUid.value = null;
  clearFormErrorIfValid();
}

function openCreateLanguage(): void {
  openLanguageUid.value = null;
  createLanguageOpen.value = true;
}

function onLanguageCreated(language: Language): void {
  const meaning = activeMeaning.value;
  if (meaning) {
    meaning.languageId = language.id;
    meaning.touched.language = true;
  }
  createLanguageOpen.value = false;
  clearFormErrorIfValid();
}

function openLinkModal(): void {
  if (!activeMeaning.value) {
    return;
  }
  linkOpen.value = true;
}

function onMeaningLinked(payload: {
  target: LinkedMeaning;
  relation: MeaningRelation;
  note: string | null;
}): void {
  const meaning = activeMeaning.value;
  if (!meaning) {
    return;
  }
  if (!meaning.links.some((link) => link.target.id === payload.target.id)) {
    meaning.links.push({
      target: payload.target,
      relation: payload.relation,
      note: payload.note,
    });
  }
  linkOpen.value = false;
  clearFormErrorIfValid();
}

function removeLink(meaning: EditorMeaning, targetId: number): void {
  meaning.links = meaning.links.filter((link) => link.target.id !== targetId);
  clearFormErrorIfValid();
}

function relationshipLabel(relation: MeaningRelation): string {
  return relation === "confused_with" ? "Easily confused with" : "Similar to";
}

async function loadTagSuggestions(): Promise<void> {
  const requestId = ++tagRequest;
  try {
    const suggestions = await tagsRepository.search(tagDraft.value);
    if (requestId !== tagRequest) {
      return;
    }
    const meaning = activeMeaning.value;
    tagSuggestions.value = suggestions.filter(
      (tag) => !meaning?.tags.includes(tag.name),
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
  const meaning = activeMeaning.value;
  if (!meaning) {
    return false;
  }
  const normalized = raw.trim().toLowerCase().replace(/^#+/, "").slice(0, 24);
  if (!normalized || meaning.tags.includes(normalized) || meaning.tags.length >= 10) {
    return false;
  }
  meaning.tags.push(normalized);
  tagDraft.value = "";
  tagsOpen.value = false;
  clearFormErrorIfValid();
  return true;
}

function onTagKeyDown(event: KeyboardEvent): void {
  const meaning = activeMeaning.value;
  if (!meaning) {
    return;
  }
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addTag(tagDraft.value);
    return;
  }
  if (event.key === "Backspace" && !tagDraft.value && meaning.tags.length > 0) {
    event.preventDefault();
    meaning.tags.pop();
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
  const meaning = activeMeaning.value;
  if (!meaning) {
    return;
  }
  meaning.tags = meaning.tags.filter((tag) => tag !== name);
  clearFormErrorIfValid();
}

function clearFormErrorIfValid(): void {
  if (
    !wordError.value &&
    !duplicateWordId.value &&
    !meanings.value.some((meaning) => meaningHasError(meaning))
  ) {
    formError.value = null;
  }
}

async function checkDuplicateWord(): Promise<void> {
  const text = word.value.trim();
  duplicateWordId.value = null;
  if (!text) {
    return;
  }
  const requestId = ++duplicateRequest;
  try {
    const existing = await wordsRepository.findByText(text);
    if (requestId !== duplicateRequest || word.value.trim() !== text) {
      return;
    }
    if (existing && existing.id !== wordId.value) {
      duplicateWordId.value = existing.id;
    }
  } catch {
    // A lookup failure should not replace the user's form state; the save path
    // still reports database failures through the banner.
  }
}

async function focusFirstInvalid(): Promise<void> {
  if (wordError.value || duplicateWordId.value) {
    wordInput.value?.focus();
    return;
  }
  const invalid = meanings.value.find((meaning) => meaningHasError(meaning));
  if (!invalid) {
    return;
  }
  activeUid.value = invalid.uid;
  await nextTick();
  const order: (keyof EditorTouched)[] = [
    "language",
    "title",
    "description",
    "example",
  ];
  for (const field of order) {
    if (meaningErrors(invalid)[field]) {
      const element = panelRef.value?.querySelector<HTMLElement>(
        `[data-field="${field}"]`,
      );
      element?.focus();
      return;
    }
  }
}

function buildSaveInput(): SaveWordInput {
  return {
    text: word.value.trim(),
    kind: kind.value,
    meanings: meanings.value.map((meaning) => ({
      id: meaning.id ?? undefined,
      languageId: meaning.languageId as number,
      title: meaning.title.trim(),
      description: meaning.description.trim(),
      example: meaning.example.trim(),
      gotcha: meaning.gotcha.trim() || null,
      tags: meaning.tags,
      links: meaning.links.map((link) => ({
        targetMeaningId: link.target.id,
        relation: link.relation,
        note: link.note?.trim() || null,
      })),
    })),
  };
}

async function save(): Promise<void> {
  if (saving.value) {
    return;
  }
  showErrors.value = true;
  formError.value = null;
  openLanguageUid.value = null;
  tagsOpen.value = false;

  await checkDuplicateWord();

  const invalid = meanings.value.some((meaning) => meaningHasError(meaning));
  if (wordError.value || invalid || duplicateWordId.value) {
    formError.value = "Fix the required fields before saving.";
    await focusFirstInvalid();
    return;
  }

  saving.value = true;
  let savedId: number | null = null;
  try {
    const input = buildSaveInput();
    const saved =
      isEdit.value && wordId.value !== null
        ? await wordsRepository.updateWithMeanings(wordId.value, input)
        : await wordsRepository.createWithMeanings(input);
    savedId = saved.id;
  } catch (error) {
    if (error instanceof DuplicateWordError) {
      const existing = await wordsRepository.findByText(word.value.trim());
      if (existing) {
        duplicateWordId.value = existing.id;
        formError.value = "Fix the required fields before saving.";
      } else {
        formError.value = errorMessage(error);
      }
    } else {
      formError.value = errorMessage(error);
    }
  } finally {
    saving.value = false;
  }

  if (savedId === null) {
    return;
  }

  const finalId = savedId;
  wordId.value = finalId;
  // The save is already committed; a sidebar refresh failure must not turn a
  // successful save into an error that invites the user to save again.
  try {
    await appStore.loadLanguages();
  } catch (error) {
    console.error("Polylex could not refresh the language list.", error);
  }
  allowLeave.value = true;
  await router.replace({ name: "word-entry", params: { id: finalId } });
}

function applyWord(detail: {
  id: number;
  text: string;
  kind: WordKind;
  meanings: {
    id: number;
    languageId: number;
    title: string;
    description: string;
    example: string;
    gotcha: string | null;
    tags: Tag[];
    links: { target: LinkedMeaning; relation: MeaningRelation; note: string | null }[];
  }[];
}): void {
  wordId.value = detail.id;
  word.value = detail.text;
  kind.value = detail.kind;
  meanings.value = detail.meanings.map((meaning) => ({
    uid: newUid(),
    id: meaning.id,
    languageId: meaning.languageId,
    title: meaning.title,
    description: meaning.description,
    example: meaning.example,
    gotcha: meaning.gotcha ?? "",
    tags: meaning.tags.map((tag) => tag.name),
    links: meaning.links.map((link) => ({
      target: link.target,
      relation: link.relation,
      note: link.note,
    })),
    touched: {
      language: false,
      title: false,
      description: false,
      example: false,
    },
  }));
  activeUid.value = meanings.value[0]?.uid ?? "";
}

async function loadWord(): Promise<void> {
  loading.value = true;
  notFound.value = false;
  loadError.value = null;
  initialSnapshot.value = "";
  showErrors.value = false;
  formError.value = null;
  duplicateWordId.value = null;

  if (!isEdit.value) {
    word.value = "";
    kind.value = "Keyword";
    meanings.value = [createEmptyMeaning()];
    activeUid.value = meanings.value[0].uid;
    wordId.value = null;
    initialSnapshot.value = snapshotString();
    loading.value = false;
    void nextTick(() => wordInput.value?.focus());
    return;
  }

  const id = editWordId.value;
  if (!Number.isInteger(id) || id <= 0) {
    notFound.value = true;
    loading.value = false;
    return;
  }

  try {
    const detail = await wordsRepository.get(id);
    applyWord({
      id: detail.id,
      text: detail.text,
      kind: detail.kind,
      meanings: detail.meanings.map((meaning) => ({
        id: meaning.id,
        languageId: meaning.languageId,
        title: meaning.title,
        description: meaning.description,
        example: meaning.example,
        gotcha: meaning.gotcha,
        tags: meaning.tags,
        links: meaning.links.map((link) => ({
          target: link.otherMeaning,
          relation: link.relation,
          note: link.note,
        })),
      })),
    });

    if (route.query.addMeaning === "1" && !allLanguagesUsed.value) {
      addMeaning(false);
    }

    initialSnapshot.value = snapshotString();
    loading.value = false;
    void nextTick(() => {
      if (route.query.addMeaning === "1") {
        panelRef.value
          ?.querySelector<HTMLElement>('[data-field="language"]')
          ?.focus();
      }
    });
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
    if (
      discardOpen.value ||
      removeOpen.value ||
      linkOpen.value ||
      createLanguageOpen.value
    ) {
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
  if (openLanguageUid.value && !event.target.closest(".language-select")) {
    openLanguageUid.value = null;
  }
  if (tagsOpen.value && !event.target.closest(".tag-field")) {
    tagsOpen.value = false;
  }
}

watch(activeUid, () => {
  tagDraft.value = "";
  tagsOpen.value = false;
  openLanguageUid.value = null;
});

// A duplicate warning describes the current text, so typing a new word should
// clear it immediately instead of waiting for the next blur.
watch(word, () => {
  duplicateWordId.value = null;
  clearFormErrorIfValid();
});

watch(
  () => route.params.id,
  () => {
    void loadWord();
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
  void loadWord();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
});
</script>

<template>
  <section class="word-editor-page">
    <div v-if="loading" class="editor-loading" aria-live="polite">Loading word&hellip;</div>

    <div v-else-if="notFound" class="not-found-state">
      <span class="not-found-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <path d="M3 4.2h4.3c1.1 0 2 .9 2 2v10.1H5c-1.1 0-2-.9-2-2V4.2Z" />
          <path d="M17 4.2h-4.3c-1.1 0-2 .9-2 2v10.1H15c1.1 0 2-.9 2-2V4.2Z" />
        </svg>
      </span>
      <h1 class="not-found-title">Word not found</h1>
      <p class="not-found-subtitle">
        {{ loadError ?? "This word entry could not be loaded or may have been deleted." }}
      </p>
      <RouterLink class="primary-button" :to="{ name: 'library' }">
        Back to Library
      </RouterLink>
    </div>

    <template v-else>
      <header class="editor-header">
        <div class="header-main">
          <RouterLink class="back-link" :to="backLocation">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M13 8H3.4M7 4.4 3.4 8 7 11.6" />
            </svg>
            {{ isEdit ? word.trim() || "Word entry" : "Library" }}
          </RouterLink>

          <p class="page-label">Word editor</p>
          <h1 class="page-title">{{ isEdit ? "Edit word" : "Add word" }}</h1>
          <p class="page-subtitle">
            {{
              isEdit
                ? "Update the word or revise its meanings."
                : "Save a word with at least one meaning."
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
            {{ saving ? "Saving..." : isEdit ? "Save changes" : "Save word" }}
          </button>
        </div>
      </header>

      <div class="editor-grid">
        <section class="details-card" aria-labelledby="word-details-title">
          <h2 id="word-details-title" class="card-heading">Word details</h2>

          <div class="details-fields">
            <div class="field">
              <label class="field-label" for="word-text">
                Word <span class="required">*</span>
              </label>
              <input
                id="word-text"
                ref="wordInput"
                v-model="word"
                type="text"
                class="text-input mono-input"
                :class="{ 'is-invalid': wordError && showErrors }"
                maxlength="40"
                autocomplete="off"
                spellcheck="false"
                placeholder="e.g. in"
                @blur="checkDuplicateWord"
                @input="clearFormErrorIfValid"
              />
              <p v-if="showErrors && wordError" class="field-error">{{ wordError }}</p>
              <p v-else-if="duplicateWordId" class="field-error duplicate-error">
                &ldquo;{{ word.trim() }}&rdquo; is already in your library.
                <RouterLink
                  class="inline-link"
                  :to="{ name: 'word-entry', params: { id: duplicateWordId } }"
                >
                  Open it
                </RouterLink>
              </p>
            </div>

            <div class="field">
              <label class="field-label" for="word-kind">
                Kind <span class="required">*</span>
              </label>
              <select id="word-kind" v-model="kind" class="select-input">
                <option v-for="option in WORD_KINDS" :key="option" :value="option">
                  {{ option }}
                </option>
              </select>
            </div>
          </div>

          <p class="details-helper">
            One word can have multiple meanings, one per language or framework.
          </p>
        </section>

        <section class="meanings-area" aria-label="Meanings">
          <div class="tabs-bar">
            <div class="tabs-scroll" role="tablist" aria-label="Meanings">
              <button
                v-for="(meaning, index) in meanings"
                :key="meaning.uid"
                type="button"
                class="meaning-tab"
                :class="{ 'is-active': meaning.uid === activeUid }"
                role="tab"
                :aria-selected="meaning.uid === activeUid"
                @click="selectMeaning(meaning.uid)"
              >
                <span
                  v-if="meaning.languageId !== null && languagesById.get(meaning.languageId)"
                  class="tab-dot"
                  :style="{
                    background: languageColor(languagesById.get(meaning.languageId)!),
                  }"
                  aria-hidden="true"
                />
                <span class="tab-label">{{ tabLabel(meaning, index) }}</span>
                <span
                  v-if="hasVisibleMeaningError(meaning)"
                  class="tab-error-dot"
                  aria-label="Has validation errors"
                />
              </button>
            </div>

            <button
              type="button"
              class="add-meaning"
              :disabled="allLanguagesUsed"
              title="Add meaning"
              @click="addMeaning()"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 3.2v9.6M3.2 8h9.6" />
              </svg>
              Add meaning
            </button>
          </div>

          <div
            v-if="activeMeaning"
            ref="panelRef"
            class="meaning-panel"
            role="tabpanel"
            :aria-label="tabLabel(activeMeaning, Math.max(activeIndex, 0))"
          >
            <div class="field">
              <span class="field-label">
                Language / framework <span class="required">*</span>
              </span>
              <div class="language-row">
                <div class="language-select">
                  <button
                    type="button"
                    class="select-trigger"
                    :class="{ 'is-invalid': fieldVisibleError(activeMeaning, 'language') }"
                    data-field="language"
                    aria-haspopup="listbox"
                    :aria-expanded="openLanguageUid === activeMeaning.uid"
                    @click="toggleLanguageMenu(activeMeaning)"
                    @keydown="onLanguageTriggerKeyDown($event, activeMeaning)"
                  >
                    <template v-if="activeMeaning.languageId !== null && languagesById.get(activeMeaning.languageId)">
                      <span
                        class="select-dot"
                        :style="{
                          background: languageColor(
                            languagesById.get(activeMeaning.languageId)!,
                          ),
                        }"
                        aria-hidden="true"
                      />
                      <span
                        class="select-value"
                        :style="{
                          color: languageColor(
                            languagesById.get(activeMeaning.languageId)!,
                          ),
                        }"
                      >
                        {{ languagesById.get(activeMeaning.languageId)!.name }}
                      </span>
                    </template>
                    <span v-else class="select-placeholder">Choose a language</span>
                    <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m5 6.5 3 3 3-3" />
                    </svg>
                  </button>

                  <div
                    v-if="openLanguageUid === activeMeaning.uid"
                    ref="languageMenuRef"
                    class="language-menu"
                    role="listbox"
                    aria-label="Languages"
                    @keydown.down="moveLanguageFocus($event, 1)"
                    @keydown.up="moveLanguageFocus($event, -1)"
                    @keydown.esc.stop.prevent="closeLanguageMenuAndRefocus"
                  >
                    <button
                      v-for="language in appStore.libraryLanguages"
                      :key="language.id"
                      type="button"
                      class="language-option"
                      role="option"
                      :disabled="languageUsedByOther(activeMeaning, language.id)"
                      :aria-selected="activeMeaning.languageId === language.id"
                      @click="chooseLanguage(activeMeaning, language)"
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
                      <span
                        v-if="languageUsedByOther(activeMeaning, language.id)"
                        class="option-hint"
                      >
                        Already used in this word
                      </span>
                      <svg
                        v-else-if="activeMeaning.languageId === language.id"
                        class="option-check"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path d="m3.5 8.5 3 3 6-7" />
                      </svg>
                    </button>
                    <p v-if="appStore.libraryLanguages.length === 0" class="menu-empty">
                      No languages yet
                    </p>
                  </div>
                </div>

                <button type="button" class="new-language" @click="openCreateLanguage">
                  New language
                </button>
              </div>
              <p v-if="fieldError(activeMeaning, 'language')" class="field-error">
                {{ fieldError(activeMeaning, "language") }}
              </p>
            </div>

            <div class="field">
              <label class="field-label" for="meaning-title">
                Title <span class="required">*</span>
              </label>
              <input
                id="meaning-title"
                v-model="activeMeaning.title"
                type="text"
                class="text-input"
                :class="{ 'is-invalid': fieldVisibleError(activeMeaning, 'title') }"
                data-field="title"
                maxlength="60"
                autocomplete="off"
                placeholder="e.g. Membership test"
                @blur="activeMeaning.touched.title = true"
                @input="clearFormErrorIfValid"
              />
              <p v-if="fieldError(activeMeaning, 'title')" class="field-error">
                {{ fieldError(activeMeaning, "title") }}
              </p>
            </div>

            <div class="field">
              <label class="field-label" for="meaning-description">
                Description <span class="required">*</span>
              </label>
              <AutoGrowTextarea
                id="meaning-description"
                v-model="activeMeaning.description"
                class="text-area"
                :class="{ 'is-invalid': fieldVisibleError(activeMeaning, 'description') }"
                data-field="description"
                :maxlength="400"
                placeholder="Describe what it does."
                @blur="activeMeaning.touched.description = true"
                @input="clearFormErrorIfValid"
              />
              <p v-if="fieldError(activeMeaning, 'description')" class="field-error">
                {{ fieldError(activeMeaning, "description") }}
              </p>
            </div>

            <div class="field">
              <label class="field-label" for="meaning-example">
                Code example <span class="required">*</span>
              </label>
              <AutoGrowTextarea
                id="meaning-example"
                v-model="activeMeaning.example"
                class="text-area code-area"
                :class="{ 'is-invalid': fieldVisibleError(activeMeaning, 'example') }"
                data-field="example"
                :maxlength="2000"
                placeholder="Write a short example."
                spellcheck="false"
                @blur="activeMeaning.touched.example = true"
                @input="clearFormErrorIfValid"
              />
              <p v-if="fieldError(activeMeaning, 'example')" class="field-error">
                {{ fieldError(activeMeaning, "example") }}
              </p>
            </div>

            <div class="field">
              <label class="field-label" for="meaning-gotcha">Gotcha</label>
              <AutoGrowTextarea
                id="meaning-gotcha"
                v-model="activeMeaning.gotcha"
                class="text-area"
                :maxlength="240"
                placeholder="What might someone confuse this with?"
              />
            </div>

            <div class="field tag-field">
              <span class="field-label">Tags</span>
              <div
                class="tag-input"
                :class="{ 'is-focused': tagsOpen }"
                @mousedown="tagsOpen = true"
              >
                <span
                  v-for="tag in activeMeaning.tags"
                  :key="tag"
                  class="tag-chip"
                >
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
                  :disabled="activeMeaning.tags.length >= 10"
                  :placeholder="activeMeaning.tags.length === 0 ? 'Add a tag' : ''"
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="Add a tag"
                  @input="onTagInput"
                  @keydown="onTagKeyDown"
                  @focus="tagsOpen = true; loadTagSuggestions()"
                />
              </div>
              <p v-if="activeMeaning.tags.length >= 10" class="field-hint">
                Up to 10 tags per meaning.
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

            <div class="field">
              <span class="field-label">Linked meaning</span>
              <div v-if="activeMeaning.links.length === 0" class="link-placeholder-wrap">
                <button type="button" class="link-placeholder" @click="openLinkModal">
                  Choose a relationship
                </button>
              </div>
              <div v-else class="link-list">
                <div
                  v-for="link in activeMeaning.links"
                  :key="link.target.id"
                  class="link-row"
                >
                  <span class="link-relation">{{ relationshipLabel(link.relation) }}</span>
                  <span class="link-arrow" aria-hidden="true">&rarr;</span>
                  <span class="link-target">
                    <span
                      class="link-language"
                      :style="{ color: linkedLanguageColor(link.target) }"
                    >
                      {{ link.target.languageName }}
                    </span>
                    <span class="link-slash" aria-hidden="true">/</span>
                    <span class="link-word">{{ link.target.wordText }}</span>
                  </span>
                  <button
                    type="button"
                    class="link-remove"
                    :aria-label="`Remove link to ${link.target.wordText}`"
                    @click="removeLink(activeMeaning, link.target.id)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6" />
                    </svg>
                  </button>
                </div>
                <button type="button" class="link-another" @click="openLinkModal">
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 3.2v9.6M3.2 8h9.6" />
                  </svg>
                  Link another
                </button>
              </div>
            </div>

            <div class="panel-footer">
              <button
                type="button"
                class="remove-meaning"
                :disabled="meanings.length <= 1"
                :title="
                  meanings.length <= 1
                    ? 'A word needs at least one meaning'
                    : 'Remove meaning'
                "
                @click="requestRemoveMeaning"
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M2.8 4.4h10.4M6 4.4V2.8h4v1.6M4.4 4.4l.6 8.8h6l.6-8.8" />
                </svg>
                Remove meaning
              </button>
            </div>
          </div>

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
      :open="removeOpen"
      title="Remove meaning?"
      :body="removeBody"
      confirm-label="Remove meaning"
      cancel-label="Keep meaning"
      variant="danger"
      @cancel="removeOpen = false"
      @confirm="confirmRemoveMeaning"
    />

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
      :allowed-kinds="libraryLanguageKinds"
      @cancel="createLanguageOpen = false"
      @created="onLanguageCreated"
    />

    <LinkMeaningModal
      :open="linkOpen"
      :exclude-ids="activeLinksExcludeIds"
      @cancel="linkOpen = false"
      @linked="onMeaningLinked"
    />
  </section>
</template>

<style scoped>
.word-editor-page {
  container-type: inline-size;
  container-name: word-editor;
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

.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 16px;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.4;
}

.crumb-link {
  padding: 2px 4px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  text-decoration: none;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.crumb-link:hover {
  background: var(--accent-subtle);
  color: var(--text);
}

.crumb-separator {
  color: var(--text-muted);
}

.crumb-current {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12.5px;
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

.primary-button svg {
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

.details-card,
.meaning-panel {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.details-card {
  padding: 14px;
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
.select-input,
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
.select-input,
.select-trigger {
  height: 36px;
  padding: 0 10px;
}

.mono-input {
  font-family: var(--font-mono);
  font-size: 15px;
}

.text-input::placeholder,
.text-area::placeholder {
  color: var(--text-muted);
}

.text-input:focus,
.select-input:focus,
.text-area:focus,
.select-trigger:focus {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.text-input.is-invalid,
.select-input.is-invalid,
.select-trigger.is-invalid,
.text-area.is-invalid {
  border-color: var(--danger);
  box-shadow: inset 0 0 0 1px var(--danger);
}

.select-input {
  appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
    linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
  background-position:
    calc(100% - 14px) 15px,
    calc(100% - 9px) 15px;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  padding-right: 26px;
}

.text-area {
  display: block;
  min-height: 36px;
  padding: 8px 10px;
  overflow-y: hidden;
  line-height: 1.5;
  resize: none;
}

.code-area {
  min-height: 74px;
  background: var(--surface-code);
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 2;
}

.field-error {
  margin: 6px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.duplicate-error {
  color: var(--danger);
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

.meanings-area {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.tabs-bar {
  display: flex;
  align-items: stretch;
  gap: 8px;
  margin-bottom: 10px;
}

.tabs-scroll {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 6px;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 2px;
}

.meaning-tab {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  max-width: 210px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid transparent;
  border-radius: var(--radius-button);
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.meaning-tab:hover {
  background: color-mix(in srgb, var(--text) 5%, transparent);
  color: var(--text);
}

.meaning-tab.is-active {
  border-color: var(--accent);
  background: var(--accent-subtle);
  color: var(--text);
}

.tab-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.tab-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-error-dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--danger);
}

.add-meaning {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 9px;
  border-radius: var(--radius-button);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.add-meaning:hover:not(:disabled) {
  background: var(--accent-subtle);
  color: var(--accent);
}

.add-meaning:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.add-meaning svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
}

.meaning-panel {
  display: grid;
  gap: 15px;
  padding: 16px;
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

.language-option:hover:not(:disabled),
.language-option[aria-selected="true"] {
  background: var(--accent-subtle);
  color: var(--text);
}

.language-option:disabled {
  opacity: 0.52;
  cursor: not-allowed;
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

.option-hint {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-size: 10.5px;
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

.menu-empty {
  margin: 0;
  padding: 9px 8px;
  color: var(--text-muted);
  font-size: 11.5px;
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

.link-placeholder-wrap {
  display: flex;
}

.link-placeholder {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-main);
  color: var(--text-muted);
  font-size: 13px;
  text-align: left;
  transition:
    border-color 120ms ease,
    color 120ms ease;
}

.link-placeholder:hover {
  border-color: var(--accent);
  color: var(--text);
}

.link-list {
  display: grid;
  gap: 5px;
  padding: 7px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--surface-main);
}

.link-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 3px 2px 3px 6px;
  border-radius: var(--radius-small);
  background: var(--surface-card);
  font-size: 12px;
}

.link-relation {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-weight: 600;
}

.link-arrow {
  flex: 0 0 auto;
  color: var(--text-muted);
}

.link-target {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: baseline;
  gap: 5px;
}

.link-language {
  flex: 0 0 auto;
  font-weight: 600;
}

.link-slash {
  flex: 0 0 auto;
  color: var(--text-muted);
}

.link-word {
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.link-remove {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
}

.link-remove:hover {
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.link-remove svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
}

.link-another {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 4px;
  height: 24px;
  padding: 0 4px;
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 600;
}

.link-another:hover {
  text-decoration: underline;
}

.link-another svg {
  width: 11px;
  height: 11px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.panel-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
}

.remove-meaning {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 7px;
  border-radius: var(--radius-button);
  color: var(--danger);
  font-size: 11.5px;
  font-weight: 600;
  transition: background-color 120ms ease;
}

.remove-meaning:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}

.remove-meaning:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.remove-meaning svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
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

@container word-editor (max-width: 899px) {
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
</style>
