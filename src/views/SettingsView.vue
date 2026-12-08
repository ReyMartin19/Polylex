<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import PageHeader from "../components/PageHeader.vue";
import LanguageChip from "../components/LanguageChip.vue";
import CreateLanguageModal from "../components/CreateLanguageModal.vue";
import { errorMessage } from "../db/errors";
import { groupLanguages } from "../lib/languageGroups";
import { useAppStore } from "../stores/app";
import type { LanguageWithMeaningCount, Theme } from "../types/models";

const appStore = useAppStore();

const languageGroups = computed(() => groupLanguages(appStore.languages));

const createOpen = ref(false);
const editingLanguage = ref<LanguageWithMeaningCount | null>(null);
const newLanguageButton = ref<HTMLButtonElement | null>(null);
const themeError = ref<string | null>(null);
const themeSaving = ref(false);

function chooseTheme(theme: Theme): void {
  if (appStore.theme === theme || themeSaving.value) {
    return;
  }

  themeError.value = null;
  themeSaving.value = true;
  void appStore
    .setTheme(theme)
    .catch((error: unknown) => {
      themeError.value = errorMessage(error);
    })
    .finally(() => {
      themeSaving.value = false;
    });
}

function openCreate(): void {
  editingLanguage.value = null;
  createOpen.value = true;
}

function openEdit(language: LanguageWithMeaningCount): void {
  editingLanguage.value = language;
  createOpen.value = true;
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
    newLanguageButton.value?.focus();
  });
}

function closeLanguageModal(): void {
  focusLanguageRow(editingLanguage.value?.id ?? null);
  createOpen.value = false;
  editingLanguage.value = null;
}

function onLanguageCreated(language: LanguageWithMeaningCount): void {
  focusLanguageRow(language.id);
  createOpen.value = false;
  editingLanguage.value = null;
}

function onLanguageUpdated(language: LanguageWithMeaningCount): void {
  focusLanguageRow(language.id);
  createOpen.value = false;
  editingLanguage.value = null;
}

function onLanguageDeleted(languageId: number): void {
  focusLanguageRow(languageId);
  createOpen.value = false;
  editingLanguage.value = null;
}
</script>

<template>
  <section class="settings-page">
    <PageHeader
      label="Preferences"
      title="Settings"
      subtitle="Personalize the appearance and manage your languages."
    />

    <div class="settings-stack">
      <section class="settings-card appearance-card" aria-labelledby="appearance-title">
        <div class="card-heading-group">
          <h2 id="appearance-title" class="card-title">Appearance</h2>
          <p class="card-subtitle">Dark is the default theme.</p>
        </div>

        <div class="theme-segment" role="group" aria-label="Theme">
          <button
            type="button"
            class="theme-option"
            :class="{ 'is-active': appStore.theme === 'dark' }"
            :aria-pressed="appStore.theme === 'dark'"
            @click="chooseTheme('dark')"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M13.2 9.4A5.7 5.7 0 0 1 6.6 2.8a5.7 5.7 0 1 0 6.6 6.6Z" />
            </svg>
            Dark
          </button>

          <button
            type="button"
            class="theme-option"
            :class="{ 'is-active': appStore.theme === 'light' }"
            :aria-pressed="appStore.theme === 'light'"
            @click="chooseTheme('light')"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="2.6" />
              <path
                d="M8 1.3v1.4M8 13.3v1.4M1.3 8h1.4M13.3 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1"
              />
            </svg>
            Light
          </button>
        </div>
      </section>

      <p v-if="themeError" class="theme-error" role="alert">
        {{ themeError }}
      </p>

      <section class="settings-card languages-card" aria-labelledby="languages-title">
        <div class="languages-heading">
          <h2 id="languages-title" class="card-title">
            Languages, frameworks &amp; tools
          </h2>

          <button
            ref="newLanguageButton"
            type="button"
            class="secondary-button"
            @click="openCreate"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.2v9.6M3.2 8h9.6" />
            </svg>
            New language
          </button>
        </div>

        <template v-if="appStore.languages.length > 0">
          <div
            v-for="group in languageGroups"
            :key="group.kind"
            class="language-group"
          >
            <h3 class="language-group-title">{{ group.label }}</h3>
            <ul class="language-list">
              <li
                v-for="language in group.languages"
                :key="language.id"
                class="language-row"
              >
                <LanguageChip :name="language.name" :color="language.color" />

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
              </li>
            </ul>
          </div>
        </template>

        <div v-else class="empty-languages">
          <p class="empty-title">No languages yet</p>
          <button type="button" class="secondary-button" @click="openCreate">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.2v9.6M3.2 8h9.6" />
            </svg>
            New language
          </button>
        </div>
      </section>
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
.settings-page {
  min-height: 100%;
}

.settings-stack {
  display: grid;
  gap: 14px;
  max-width: 720px;
}

.settings-card {
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.appearance-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
}

.card-heading-group {
  min-width: 0;
}

.card-title {
  margin: 0;
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
}

.card-subtitle {
  margin: 5px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.theme-segment {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-main);
}

.theme-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.theme-option:hover {
  color: var(--text);
}

.theme-option.is-active {
  border-color: var(--accent);
  background: var(--accent-subtle);
  color: var(--accent);
}

.theme-option svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.theme-error {
  margin: -4px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.languages-card {
  overflow: hidden;
}

.languages-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
}

.language-group-title {
  margin: 0;
  padding: 11px 16px 9px;
  border-top: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.language-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.language-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 45px;
  padding: 8px 16px;
}

.language-row + .language-row {
  border-top: 1px solid var(--border);
}

.language-row :deep(.language-chip) {
  min-width: 0;
}

.language-row :deep(.name) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.ghost-button,
.secondary-button {
  display: inline-flex;
  flex: 0 0 auto;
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

.ghost-button {
  color: var(--text-muted);
}

.ghost-button:hover {
  background: var(--accent-subtle);
  color: var(--text);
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

.ghost-button svg,
.secondary-button svg {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.empty-languages {
  display: flex;
  min-height: 150px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px 16px;
  border-top: 1px solid var(--border);
  text-align: center;
}

.empty-title {
  margin: 0;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.4;
}
</style>
