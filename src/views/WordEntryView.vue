<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import CodeExampleBlock from "../components/CodeExampleBlock.vue";
import ConfirmDeleteModal from "../components/ConfirmDeleteModal.vue";
import LanguageChip from "../components/LanguageChip.vue";
import { errorMessage } from "../db/errors";
import { wordsRepository } from "../db/repositories";
import { themedLanguageColor } from "../lib/languageColor";
import { useAppStore } from "../stores/app";
import type { Language, Meaning, WordDetail, WordLink } from "../types/models";

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();

const word = ref<WordDetail | null>(null);
const hasLoaded = ref(false);
const missing = ref(false);

const deleteOpen = ref(false);
const deleting = ref(false);
const deleteError = ref<string | null>(null);
const deleteTrigger = ref<HTMLButtonElement | null>(null);

let requestCounter = 0;

const languagesById = computed(() => {
  const map = new Map<number, Language>();
  for (const language of appStore.languages) {
    map.set(language.id, language);
  }
  return map;
});

const meaningCountLabel = computed(() => {
  const count = word.value?.meanings.length ?? 0;
  return `${count} ${count === 1 ? "meaning" : "meanings"}`;
});

const gridClass = computed(() => {
  const count = word.value?.meanings.length ?? 0;
  if (count === 3) {
    return "is-three";
  }
  return "is-two";
});

function meaningLanguage(meaning: Meaning): { name: string; color: string } {
  const fromStore = languagesById.value.get(meaning.languageId);
  if (fromStore) {
    return { name: fromStore.name, color: fromStore.color };
  }
  return { name: `Language #${meaning.languageId}`, color: "var(--accent)" };
}

function themedColor(color: string): string {
  if (color.startsWith("var(")) {
    return color;
  }
  return themedLanguageColor(color, appStore.theme);
}

function languageNameFor(languageId: number, fallback: string): string {
  return languagesById.value.get(languageId)?.name ?? fallback;
}

function hasConfusedLink(meaning: Meaning): boolean {
  return meaning.links.some((link) => link.relation === "confused_with");
}

function linkSummary(link: WordLink): string {
  if (link.note) {
    return link.note;
  }
  return `${languageNameFor(link.meaningA.languageId, link.meaningA.languageName)}: ${link.meaningA.title} \u00B7 ${languageNameFor(link.meaningB.languageId, link.meaningB.languageName)}: ${link.meaningB.title}`;
}

function linkTooltip(meaning: Meaning): string {
  if (meaning.links.length === 0) {
    return "";
  }
  return meaning.links
    .map((link) =>
      link.relation === "confused_with"
        ? `Easily confused with ${languageNameFor(link.otherMeaning.languageId, link.otherMeaning.languageName)}`
        : `Similar to ${languageNameFor(link.otherMeaning.languageId, link.otherMeaning.languageName)}`,
    )
    .join(" \u00B7 ");
}

function openDeleteModal(): void {
  deleteError.value = null;
  deleteOpen.value = true;
}

function closeDeleteModal(): void {
  if (deleting.value) {
    return;
  }
  deleteOpen.value = false;
  deleteError.value = null;
  void nextTick(() => deleteTrigger.value?.focus());
}

async function confirmDelete(): Promise<void> {
  if (!word.value || deleting.value) {
    return;
  }
  deleting.value = true;
  deleteError.value = null;

  try {
    await wordsRepository.delete(word.value.id);
    await appStore.loadLanguages();
    deleteOpen.value = false;
    await router.push({ name: "library" });
  } catch (error) {
    deleteError.value = errorMessage(error);
  } finally {
    deleting.value = false;
  }
}

watch(
  () => route.params.id,
  async (value) => {
    const requestId = ++requestCounter;
    const id = Number(value);

    missing.value = false;
    hasLoaded.value = false;
    word.value = null;
    deleteOpen.value = false;
    deleteError.value = null;

    if (!Number.isInteger(id) || id <= 0) {
      missing.value = true;
      hasLoaded.value = true;
      return;
    }

    try {
      const loaded = await wordsRepository.get(id);
      if (requestId !== requestCounter) {
        return;
      }
      word.value = loaded;
      hasLoaded.value = true;
    } catch (error) {
      if (requestId !== requestCounter) {
        return;
      }
      missing.value = true;
      hasLoaded.value = true;
      console.error(`Polylex could not load word #${id}.`, error);
    }
  },
  { immediate: true },
);
</script>

<template>
  <section class="word-entry-page">
    <div v-if="hasLoaded && missing" class="not-found-state">
      <span class="not-found-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <circle cx="8.9" cy="8.9" r="5.7" />
          <path d="m13.1 13.1 3.8 3.8" />
        </svg>
      </span>
      <h1 class="not-found-title">Word not found</h1>
      <p class="not-found-subtitle">
        This word entry could not be loaded or may have been deleted.
      </p>
      <RouterLink class="primary-button" :to="{ name: 'library' }">
        Back to Library
      </RouterLink>
    </div>

    <template v-else-if="word">
      <div class="top-bar">
        <RouterLink class="back-link" :to="{ name: 'library' }">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13 8H3.4M7 4.4 3.4 8 7 11.6" />
          </svg>
          Library
        </RouterLink>

        <div class="top-actions">
          <RouterLink
            class="secondary-button"
            :to="{ name: 'word-edit', params: { id: word.id } }"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M11.3 2.5a1.5 1.5 0 0 1 2.2 2.2L5.3 12.9l-2.9.7.7-2.9 8.2-8.2Z" />
            </svg>
            Edit word
          </RouterLink>

          <button
            ref="deleteTrigger"
            type="button"
            class="ghost-button"
            @click="openDeleteModal"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.8 4.4h10.4M6 4.4V2.8h4v1.6M4.4 4.4l.6 8.8h6l.6-8.8" />
            </svg>
            Delete
          </button>
        </div>
      </div>

      <header class="word-header">
        <p class="page-label">Word entry</p>

        <div class="word-title-row">
          <div class="word-title-group">
            <h1 class="word-title">{{ word.text }}</h1>
            <span class="kind-badge">{{ word.kind }}</span>
          </div>

          <RouterLink
            class="primary-button"
            :to="{ name: 'word-edit', params: { id: word.id }, query: { addMeaning: '1' } }"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.2v9.6M3.2 8h9.6" />
            </svg>
            Add meaning
          </RouterLink>
        </div>

        <p class="meaning-count">{{ meaningCountLabel }}</p>
      </header>

      <div v-if="word.links.length > 0" class="relationship-banners">
        <div
          v-for="link in word.links"
          :key="link.id"
          class="relationship-banner"
          :class="link.relation === 'confused_with' ? 'is-confused' : 'is-similar'"
        >
          <div class="banner-main">
            <svg class="banner-icon" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M6.4 9.6a2.8 2.8 0 0 0 4 0l2.1-2.1a2.8 2.8 0 0 0-4-4L7.3 4.7M9.6 6.4a2.8 2.8 0 0 0-4 0L3.5 8.5a2.8 2.8 0 0 0 4 4l1.2-1.2"
              />
            </svg>
            <p class="banner-copy">
              <strong class="banner-label">
                {{ link.relation === "confused_with" ? "Easily confused" : "Similar to" }}
              </strong>
              <span class="banner-note">{{ linkSummary(link) }}</span>
            </p>
          </div>

          <span class="banner-pair">
            {{ languageNameFor(link.meaningA.languageId, link.meaningA.languageName) }}
            &harr;
            {{ languageNameFor(link.meaningB.languageId, link.meaningB.languageName) }}
          </span>
        </div>
      </div>

      <div class="cards-grid" :class="gridClass">
        <article
          v-for="meaning in word.meanings"
          :key="meaning.id"
          class="meaning-card"
          :class="{ 'is-confused': hasConfusedLink(meaning) }"
        >
          <div class="card-top">
            <LanguageChip
              v-if="meaning.links.length > 0"
              :name="meaningLanguage(meaning).name"
              :color="meaningLanguage(meaning).color"
            />
            <span
              v-else
              class="card-language-name"
              :style="{ color: themedColor(meaningLanguage(meaning).color) }"
            >
              {{ meaningLanguage(meaning).name }}
            </span>

            <span
              v-if="meaning.links.length > 0"
              class="card-link-indicator"
              :class="{ 'is-confused': hasConfusedLink(meaning) }"
              :title="linkTooltip(meaning)"
              :aria-label="linkTooltip(meaning)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M6.4 9.6a2.8 2.8 0 0 0 4 0l2.1-2.1a2.8 2.8 0 0 0-4-4L7.3 4.7M9.6 6.4a2.8 2.8 0 0 0-4 0L3.5 8.5a2.8 2.8 0 0 0 4 4l1.2-1.2"
                />
              </svg>
            </span>
          </div>

          <h2 class="card-title">{{ meaning.title }}</h2>
          <p class="card-description">{{ meaning.description }}</p>

          <CodeExampleBlock
            :code="meaning.example"
            :language-name="meaningLanguage(meaning).name"
          />

          <div v-if="meaning.gotcha" class="gotcha-box">
            <div class="gotcha-heading">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 2.3 1.9 13.3h12.2L8 2.3Z" />
                <path d="M8 6.4v3.2" />
                <circle cx="8" cy="11.4" r="0.6" fill="currentColor" stroke="none" />
              </svg>
              <span>Gotcha</span>
            </div>
            <p class="gotcha-text">{{ meaning.gotcha }}</p>
          </div>

          <ul v-if="meaning.tags.length > 0" class="tag-list" aria-label="Tags">
            <li v-for="tag in meaning.tags" :key="tag.id" class="tag-chip">
              #{{ tag.name }}
            </li>
          </ul>
        </article>

        <div v-if="word.meanings.length <= 1" class="prompt-card">
          <h2 class="prompt-title">Compare another language</h2>
          <p class="prompt-text">
            Add a meaning to see what changes across languages.
          </p>
          <RouterLink
            class="primary-button"
            :to="{ name: 'word-edit', params: { id: word.id }, query: { addMeaning: '1' } }"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.2v9.6M3.2 8h9.6" />
            </svg>
            Add meaning
          </RouterLink>
        </div>
      </div>

      <ConfirmDeleteModal
        :open="deleteOpen"
        :word-text="word.text"
        :meaning-count="word.meanings.length"
        :link-count="word.links.length"
        :deleting="deleting"
        :error-message="deleteError"
        @cancel="closeDeleteModal"
        @confirm="confirmDelete"
      />
    </template>
  </section>
</template>

<style scoped>
.word-entry-page {
  container-type: inline-size;
  container-name: word-content;
  min-height: 100%;
}

.top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px 0 4px;
  border-radius: var(--radius-button);
  color: var(--text-muted);
  font-size: 12.5px;
  text-decoration: none;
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

.word-header {
  margin-bottom: 22px;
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

.word-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.word-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.word-title {
  margin: 0;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 41px;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.08;
  overflow-wrap: anywhere;
}

.kind-badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--radius-small);
  background: var(--surface-chip);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.meaning-count {
  margin: 8px 0 0;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.4;
}

.primary-button,
.secondary-button,
.ghost-button {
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

.ghost-button {
  padding: 0 10px;
  color: var(--text-muted);
}

.ghost-button:hover {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--danger);
}

.primary-button svg,
.secondary-button svg,
.ghost-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.relationship-banners {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.relationship-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 10px 13px;
  border-radius: var(--radius-button);
  font-size: 12.5px;
  line-height: 1.4;
}

.relationship-banner.is-confused {
  border: 1px solid color-mix(in srgb, var(--warn-border) 55%, transparent);
  background: var(--warn-surface);
  color: var(--warn-text);
}

.relationship-banner.is-similar {
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  background: var(--accent-subtle);
  color: var(--accent);
}

.banner-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.banner-icon {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.banner-copy {
  margin: 0;
  min-width: 0;
}

.banner-label {
  margin-right: 7px;
  font-weight: 600;
}

.banner-note {
  color: var(--text);
}

.banner-pair {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.cards-grid {
  display: grid;
  gap: 14px;
  align-items: stretch;
}

.cards-grid.is-two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.cards-grid.is-three {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@container word-content (min-width: 800px) {
  .cards-grid.is-three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container word-content (max-width: 519px) {
  .cards-grid.is-two,
  .cards-grid.is-three {
    grid-template-columns: minmax(0, 1fr);
  }
}

.meaning-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 13px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.meaning-card.is-confused {
  border-color: var(--warn-border);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 24px;
}

.card-language-name {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.2;
}

.card-link-indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}

.card-link-indicator.is-confused {
  color: var(--warn-text);
}

.card-link-indicator svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.card-title {
  margin: 0;
  color: var(--text);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.25;
}

.card-description {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.5;
}

.gotcha-box {
  padding: 10px 11px;
  border-radius: var(--radius-nav);
  background: var(--warn-surface);
}

.gotcha-heading {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  color: var(--warn-text);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
}

.gotcha-heading svg {
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.gotcha-text {
  margin: 0;
  color: var(--text);
  font-size: 12.5px;
  line-height: 1.45;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: auto 0 0;
  padding: 2px 0 0;
  list-style: none;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-small);
  background: var(--surface-chip);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.prompt-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  align-self: start;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
}

.prompt-title {
  margin: 0;
  color: var(--text);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.25;
}

.prompt-text {
  margin: 0 0 6px;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.5;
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
</style>
