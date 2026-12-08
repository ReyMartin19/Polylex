<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useAppStore } from "../stores/app";
import { themedLanguageColor } from "../lib/languageColor";
import { groupLanguages } from "../lib/languageGroups";
import type { LanguageWithMeaningCount } from "../types/models";

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
}>();

const appStore = useAppStore();
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const menu = ref<HTMLElement | null>(null);

const isCommands = computed(() => appStore.activeSection === "commands");

const defaultLabel = computed(() =>
  isCommands.value ? "All categories" : "All languages",
);

const label = computed(
  () => appStore.activeSelectedLanguage?.name ?? defaultLabel.value,
);

// Library filters never offer tools, while Commands groups all three types.
const filterLanguages = computed(() =>
  isCommands.value ? appStore.languages : appStore.libraryLanguages,
);

const groups = computed(() =>
  isCommands.value ? groupLanguages(filterLanguages.value) : [],
);

function languageColor(language: LanguageWithMeaningCount): string {
  return themedLanguageColor(language.color, appStore.theme);
}

function optionButtons(): HTMLButtonElement[] {
  if (!menu.value) {
    return [];
  }
  return Array.from(
    menu.value.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  );
}

function focusOption(index: number): void {
  const options = optionButtons();
  if (options.length === 0) {
    return;
  }
  const bounded = Math.max(0, Math.min(index, options.length - 1));
  options[bounded]?.focus();
}

function focusSelectedOrEdge(edge: "selected" | "first" | "last"): void {
  const options = optionButtons();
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
    if (selected) {
      selected.focus();
      return;
    }
  }
  options[0]?.focus();
}

function toggle(): void {
  emit("update:open", !props.open);
}

function chooseAll(): void {
  appStore.clearLanguageFilter();
  emit("update:open", false);
  void nextTick(() => trigger.value?.focus());
}

function chooseLanguage(language: LanguageWithMeaningCount): void {
  appStore.setLanguageFilter(language.id);
  emit("update:open", false);
  void nextTick(() => trigger.value?.focus());
}

function onRootKeyDown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (!props.open) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const edge = event.key === "ArrowUp" ? "last" : "selected";
      emit("update:open", true);
      void nextTick(() => focusSelectedOrEdge(edge));
    }
    return;
  }

  const options = optionButtons();
  if (options.length === 0) {
    return;
  }

  const activeIndex = options.findIndex((option) => option === document.activeElement);

  if (event.key === "ArrowDown") {
    event.preventDefault();
    focusOption(activeIndex < 0 ? 0 : Math.min(activeIndex + 1, options.length - 1));
    return;
  }

  if (event.key === "ArrowUp") {
    event.preventDefault();
    focusOption(activeIndex < 0 ? options.length - 1 : Math.max(activeIndex - 1, 0));
    return;
  }

  if (event.key === "Home") {
    event.preventDefault();
    focusOption(0);
    return;
  }

  if (event.key === "End") {
    event.preventDefault();
    focusOption(options.length - 1);
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!props.open || !root.value || !(event.target instanceof Node)) {
    return;
  }
  if (!root.value.contains(event.target)) {
    emit("update:open", false);
  }
}

watch(
  () => props.open,
  (isOpen, wasOpen) => {
    if (wasOpen && !isOpen && menu.value?.contains(document.activeElement)) {
      void nextTick(() => trigger.value?.focus());
    }
  },
);

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown);
});

onUnmounted(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
});
</script>

<template>
  <div ref="root" class="language-filter" @keydown="onRootKeyDown">
    <button
      ref="trigger"
      type="button"
      class="filter-trigger"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
    >
      <svg class="filter-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2.4 3.4h11.2l-4.3 5v4.2l-2.6 1.2V8.4l-4.3-5Z" />
      </svg>
      <span class="filter-label">{{ label }}</span>
      <svg class="chevron" :class="{ 'is-open': open }" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m5 6.5 3 3 3-3" />
      </svg>
    </button>

    <div
      v-if="open"
      ref="menu"
      class="filter-menu"
      role="listbox"
      :aria-label="isCommands ? 'Filter by category' : 'Filter by language'"
    >
      <button
        type="button"
        class="filter-option"
        role="option"
        :aria-selected="appStore.activeLanguageId === null"
        @click="chooseAll"
      >
        <span class="option-name">{{ defaultLabel }}</span>
        <svg
          v-if="appStore.activeLanguageId === null"
          class="check"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      </button>

      <div class="filter-divider" role="presentation" />

      <template v-if="isCommands">
        <template v-for="group in groups" :key="group.kind">
          <p class="filter-group-label">{{ group.label }}</p>
          <button
            v-for="language in group.languages"
            :key="language.id"
            type="button"
            class="filter-option"
            role="option"
            :aria-selected="appStore.activeLanguageId === language.id"
            @click="chooseLanguage(language)"
          >
            <span
              class="option-dot"
              :style="{ background: languageColor(language) }"
              aria-hidden="true"
            />
            <span class="option-name" :style="{ color: languageColor(language) }">
              {{ language.name }}
            </span>
            <span class="option-count">{{ appStore.languageCount(language) }}</span>
            <svg
              v-if="appStore.activeLanguageId === language.id"
              class="check"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          </button>
        </template>
      </template>

      <template v-else>
        <button
          v-for="language in filterLanguages"
          :key="language.id"
          type="button"
          class="filter-option"
          role="option"
          :aria-selected="appStore.activeLanguageId === language.id"
          @click="chooseLanguage(language)"
        >
          <span
            class="option-dot"
            :style="{ background: languageColor(language) }"
            aria-hidden="true"
          />
          <span class="option-name" :style="{ color: languageColor(language) }">
            {{ language.name }}
          </span>
          <span class="option-count">{{ appStore.languageCount(language) }}</span>
          <svg
            v-if="appStore.activeLanguageId === language.id"
            class="check"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <path d="m3.5 8.5 3 3 6-7" />
          </svg>
        </button>
      </template>

      <p v-if="filterLanguages.length === 0" class="filter-empty">
        {{ isCommands ? "No categories yet" : "No languages yet" }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.language-filter {
  position: relative;
}

.filter-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-card);
  color: var(--text-muted);
  font-size: 12.5px;
  transition:
    border-color 120ms ease,
    color 120ms ease;
}

.filter-trigger:hover,
.filter-trigger[aria-expanded="true"] {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  color: var(--text);
}

.filter-icon {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.15;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.filter-label {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chevron {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 120ms ease;
}

.chevron.is-open {
  transform: rotate(180deg);
}

.filter-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  width: 236px;
  max-height: 284px;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  box-shadow: 0 12px 30px color-mix(in srgb, var(--text) 18%, transparent);
}

.filter-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 31px;
  padding: 0 8px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  font-size: 12.5px;
  text-align: left;
}

.filter-option:hover,
.filter-option[aria-selected="true"] {
  background: var(--accent-subtle);
  color: var(--text);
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

.option-count {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1;
}

.filter-option .check {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.filter-divider {
  height: 1px;
  margin: 4px 6px;
  background: var(--border);
}

.filter-group-label {
  margin: 7px 0 3px;
  padding: 0 8px;
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.filter-group-label:first-of-type {
  margin-top: 2px;
}

.filter-empty {
  margin: 4px 0;
  padding: 8px;
  color: var(--text-muted);
  font-size: 11.5px;
}
</style>
