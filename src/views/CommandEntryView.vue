<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import ConfirmDialog from "../components/ConfirmDialog.vue";
import LanguageChip from "../components/LanguageChip.vue";
import { errorMessage } from "../db/errors";
import { commandsRepository } from "../db/repositories";
import { writeTextToClipboard } from "../lib/clipboard";
import { useAppStore } from "../stores/app";
import type { CommandDetail, CommandStep } from "../types/models";

type CopyTarget = "all" | number;

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();

const command = ref<CommandDetail | null>(null);
const hasLoaded = ref(false);
const missing = ref(false);

const deleteOpen = ref(false);
const deleting = ref(false);
const deleteError = ref<string | null>(null);
const deleteTrigger = ref<HTMLButtonElement | null>(null);

const copiedTarget = ref<CopyTarget | null>(null);
const copyErrorTarget = ref<CopyTarget | null>(null);
const copyAnnouncement = ref("");

let requestCounter = 0;
let copiedTimer: number | null = null;
let copyErrorTimer: number | null = null;

const stepCountLabel = computed(() => {
  const count = command.value?.steps.length ?? 0;
  return `${count} ${count === 1 ? "step" : "steps"}`;
});

const deleteTitle = computed(
  () => `Delete \u201C${command.value?.title ?? ""}\u201D?`,
);

const deleteBody = computed(() => {
  const count = command.value?.steps.length ?? 0;
  return `This removes the command and its ${count} ${
    count === 1 ? "step" : "steps"
  }. Other commands are kept.`;
});

function clearCopyTimers(): void {
  if (copiedTimer !== null) {
    window.clearTimeout(copiedTimer);
    copiedTimer = null;
  }
  if (copyErrorTimer !== null) {
    window.clearTimeout(copyErrorTimer);
    copyErrorTimer = null;
  }
}

function clearCopyState(): void {
  clearCopyTimers();
  copiedTarget.value = null;
  copyErrorTarget.value = null;
  copyAnnouncement.value = "";
}

async function copyText(text: string, target: CopyTarget): Promise<void> {
  clearCopyTimers();
  copiedTarget.value = null;
  copyErrorTarget.value = null;
  copyAnnouncement.value = "";

  const copied = await writeTextToClipboard(text);

  if (copied) {
    copiedTarget.value = target;
    copyAnnouncement.value = "Copied";
    copiedTimer = window.setTimeout(() => {
      if (copiedTarget.value === target) {
        copiedTarget.value = null;
      }
      copiedTimer = null;
    }, 1500);
    return;
  }

  copyErrorTarget.value = target;
  copyAnnouncement.value = "Couldn't copy";
  copyErrorTimer = window.setTimeout(() => {
    if (copyErrorTarget.value === target) {
      copyErrorTarget.value = null;
    }
    copyErrorTimer = null;
  }, 3000);
}

function copyStep(step: CommandStep): void {
  void copyText(step.command, step.id);
}

function copyAll(): void {
  const detail = command.value;
  if (!detail || detail.steps.length < 2) {
    return;
  }
  void copyText(
    detail.steps.map((step) => step.command).join("\n"),
    "all",
  );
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
  const detail = command.value;
  if (!detail || deleting.value) {
    return;
  }

  deleting.value = true;
  deleteError.value = null;

  try {
    await commandsRepository.delete(detail.id);
  } catch (error) {
    deleteError.value = errorMessage(error);
    deleting.value = false;
    return;
  }

  try {
    await appStore.loadLanguages();
  } catch (error) {
    console.error("Polylex could not refresh the language list.", error);
  }

  appStore.setSelectedCommand(null);
  deleteOpen.value = false;
  deleting.value = false;
  await router.push({ name: "commands" });
}

watch(
  () => route.params.id,
  async (value) => {
    const requestId = ++requestCounter;
    const id = Number(value);

    missing.value = false;
    hasLoaded.value = false;
    command.value = null;
    deleteOpen.value = false;
    deleteError.value = null;
    clearCopyState();

    if (!Number.isInteger(id) || id <= 0) {
      missing.value = true;
      hasLoaded.value = true;
      return;
    }

    try {
      const loaded = await commandsRepository.get(id);
      if (requestId !== requestCounter) {
        return;
      }
      if (!loaded) {
        missing.value = true;
        hasLoaded.value = true;
        return;
      }
      command.value = loaded;
      hasLoaded.value = true;
    } catch (error) {
      if (requestId !== requestCounter) {
        return;
      }
      missing.value = true;
      hasLoaded.value = true;
      console.error(`Polylex could not load command #${id}.`, error);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearCopyTimers();
});
</script>

<template>
  <section class="command-page">
    <div v-if="hasLoaded && missing" class="not-found-state">
      <span class="not-found-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <rect x="2.6" y="3.8" width="14.8" height="12.4" rx="2" />
          <path d="m6.2 8 2.2 2.2-2.2 2.2M11 12.4h3" />
        </svg>
      </span>
      <h1 class="not-found-title">Command not found</h1>
      <p class="not-found-subtitle">
        This command could not be loaded or may have been deleted.
      </p>
      <RouterLink class="primary-button" :to="{ name: 'commands' }">
        Back to Commands
      </RouterLink>
    </div>

    <template v-else-if="command">
      <div class="top-bar">
        <RouterLink class="back-link" :to="{ name: 'commands' }">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13 8H3.4M7 4.4 3.4 8 7 11.6" />
          </svg>
          Commands
        </RouterLink>

        <div class="top-actions">
          <button
            v-if="command.steps.length >= 2"
            type="button"
            class="secondary-button"
            :class="{ 'is-copied': copiedTarget === 'all' }"
            @click="copyAll"
          >
            <svg v-if="copiedTarget === 'all'" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
            <svg v-else viewBox="0 0 16 16" aria-hidden="true">
              <rect x="5.2" y="5.2" width="7.3" height="7.3" rx="1.3" />
              <path
                d="M10.8 5.2V4a1.3 1.3 0 0 0-1.3-1.3H4a1.3 1.3 0 0 0-1.3 1.3v5.5A1.3 1.3 0 0 0 4 10.8h1.2"
              />
            </svg>
            {{ copiedTarget === "all" ? "Copied" : "Copy all" }}
          </button>

          <span
            v-if="copyErrorTarget === 'all'"
            class="copy-error"
            role="alert"
          >
            Couldn't copy
          </span>

          <RouterLink
            class="secondary-button"
            :to="{ name: 'command-edit', params: { id: command.id } }"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M11.3 2.5a1.5 1.5 0 0 1 2.2 2.2L5.3 12.9l-2.9.7.7-2.9 8.2-8.2Z"
              />
            </svg>
            Edit command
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

      <header class="command-header">
        <p class="page-label">Command</p>
        <h1 class="command-title">{{ command.title }}</h1>

        <div class="meta-row">
          <LanguageChip
            v-if="command.language"
            :name="command.language.name"
            :color="command.language.color"
          />
          <span class="step-count">{{ stepCountLabel }}</span>
          <ul v-if="command.tags.length > 0" class="tag-list" aria-label="Tags">
            <li v-for="tag in command.tags" :key="tag.id" class="tag-chip">
              #{{ tag.name }}
            </li>
          </ul>
        </div>

        <p v-if="command.description" class="command-description">
          {{ command.description }}
        </p>
      </header>

      <p class="visually-hidden" aria-live="polite">{{ copyAnnouncement }}</p>

      <ol class="step-list" aria-label="Steps">
        <li
          v-for="(step, index) in command.steps"
          :key="step.id"
          class="step-row"
        >
          <span class="step-number" aria-hidden="true">{{ index + 1 }}</span>

          <div class="step-body">
            <div class="command-block">
              <code class="command-text">{{ step.command }}</code>
              <button
                type="button"
                class="copy-button"
                :class="{ 'is-copied': copiedTarget === step.id }"
                :aria-label="`Copy command for step ${index + 1}`"
                :title="
                  copiedTarget === step.id
                    ? 'Copied'
                    : `Copy command for step ${index + 1}`
                "
                @click="copyStep(step)"
              >
                <svg
                  v-if="copiedTarget === step.id"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path d="m3.5 8.5 3 3 6-7" />
                </svg>
                <svg v-else viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="5.2" y="5.2" width="7.3" height="7.3" rx="1.3" />
                  <path
                    d="M10.8 5.2V4a1.3 1.3 0 0 0-1.3-1.3H4a1.3 1.3 0 0 0-1.3 1.3v5.5A1.3 1.3 0 0 0 4 10.8h1.2"
                  />
                </svg>
              </button>
            </div>

            <p
              v-if="copyErrorTarget === step.id"
              class="copy-error step-copy-error"
              role="alert"
            >
              Couldn't copy
            </p>

            <p v-if="step.note" class="step-note">{{ step.note }}</p>
          </div>
        </li>
      </ol>

      <p v-if="command.steps.length === 0" class="empty-steps">
        This command has no steps yet.
      </p>

      <ConfirmDialog
        :open="deleteOpen"
        :title="deleteTitle"
        :body="deleteBody"
        confirm-label="Delete command"
        cancel-label="Cancel"
        variant="danger"
        :busy="deleting"
        :error-message="deleteError"
        @cancel="closeDeleteModal"
        @confirm="confirmDelete"
      />
    </template>
  </section>
</template>

<style scoped>
.command-page {
  container-type: inline-size;
  container-name: command-content;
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
  flex-wrap: wrap;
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

.command-header {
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

.command-title {
  margin: 0;
  color: var(--text);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin-top: 12px;
}

.step-count {
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.3;
  white-space: nowrap;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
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

.command-description {
  max-width: 70ch;
  margin: 12px 0 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.5;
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

.secondary-button.is-copied {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-subtle);
  color: var(--accent);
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

.step-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
}

.step-number {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-top: 3px;
  border-radius: 6px;
  background: var(--surface-chip);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1;
}

.step-body {
  min-width: 0;
}

.command-block {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 12px 11px 14px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface-code);
}

.command-text {
  flex: 1;
  min-width: 0;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.copy-button {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: -2px -2px -2px 0;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.copy-button:hover,
.copy-button.is-copied {
  background: var(--accent-subtle);
  color: var(--accent);
}

.copy-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.step-note {
  margin: 7px 0 0;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.copy-error {
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.step-copy-error {
  margin: 6px 0 0;
}

.empty-steps {
  margin: 16px 0 0;
  color: var(--text-muted);
  font-size: 13px;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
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

@container command-content (max-width: 519px) {
  .step-row {
    grid-template-columns: 22px minmax(0, 1fr);
    gap: 9px;
  }

  .step-number {
    width: 22px;
    height: 22px;
    font-size: 11px;
  }
}
</style>
