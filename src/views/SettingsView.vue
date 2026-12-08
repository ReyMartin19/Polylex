<script setup lang="ts">
import { ref } from "vue";
import PageHeader from "../components/PageHeader.vue";
import { errorMessage } from "../db/errors";
import { useAppStore } from "../stores/app";
import type { Theme } from "../types/models";

const appStore = useAppStore();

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
</script>

<template>
  <section class="settings-page">
    <PageHeader
      label="Preferences"
      title="Settings"
      subtitle="Personalize how Polylex looks."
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
    </div>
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
</style>
