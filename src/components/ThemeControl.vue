<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useAppStore } from "../stores/app";
import type { Theme } from "../types/models";

const appStore = useAppStore();
const open = ref(false);
const isCompact = ref(false);
const root = ref<HTMLElement | null>(null);
let resizeObserver: ResizeObserver | null = null;

const label = computed(() =>
  appStore.theme === "dark" ? "Dark mode" : "Light mode",
);

const triggerTitle = computed(() =>
  isCompact.value
    ? appStore.theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode"
    : label.value,
);

function choose(theme: Theme): void {
  open.value = false;
  void appStore.setTheme(theme).catch((error: unknown) => {
    console.error("Polylex could not save the theme.", error);
  });
}

function onTriggerClick(): void {
  if (isCompact.value) {
    choose(appStore.theme === "dark" ? "light" : "dark");
    return;
  }
  open.value = !open.value;
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!root.value || !(event.target instanceof Node)) {
    return;
  }
  if (!root.value.contains(event.target)) {
    open.value = false;
  }
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape" && open.value) {
    // Closing this menu consumes the key so global Back/search handling does
    // not also react to the same Escape press.
    event.stopPropagation();
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown);
  document.addEventListener("keydown", onDocumentKeyDown);

  const shell = root.value?.closest<HTMLElement>(".app-shell");
  if (shell) {
    const syncCompact = (): void => {
      isCompact.value = shell.clientWidth < 900;
      if (isCompact.value) {
        open.value = false;
      }
    };
    syncCompact();
    resizeObserver = new ResizeObserver(syncCompact);
    resizeObserver.observe(shell);
  }
});

onUnmounted(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  document.removeEventListener("keydown", onDocumentKeyDown);
  resizeObserver?.disconnect();
});
</script>

<template>
  <div ref="root" class="theme-control">
    <button
      type="button"
      class="theme-trigger"
      :title="triggerTitle"
      :aria-label="triggerTitle"
      :aria-haspopup="isCompact ? undefined : 'listbox'"
      :aria-expanded="isCompact ? undefined : open"
      @click="onTriggerClick"
    >
      <svg
        v-if="appStore.theme === 'dark'"
        class="theme-icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
      >
        <path d="M13.2 9.4A5.7 5.7 0 0 1 6.6 2.8a5.7 5.7 0 1 0 6.6 6.6Z" />
      </svg>
      <svg v-else class="theme-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.6" />
        <path
          d="M8 1.3v1.4M8 13.3v1.4M1.3 8h1.4M13.3 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1"
        />
      </svg>
      <span class="theme-label">{{ label }}</span>
      <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m5 6.5 3 3 3-3" />
      </svg>
    </button>

    <div v-if="open" class="theme-menu" role="listbox" aria-label="Theme">
      <button
        type="button"
        class="theme-option"
        role="option"
        :aria-selected="appStore.theme === 'dark'"
        @click="choose('dark')"
      >
        <svg class="theme-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M13.2 9.4A5.7 5.7 0 0 1 6.6 2.8a5.7 5.7 0 1 0 6.6 6.6Z" />
        </svg>
        <span>Dark</span>
        <svg
          v-if="appStore.theme === 'dark'"
          class="check"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      </button>

      <button
        type="button"
        class="theme-option"
        role="option"
        :aria-selected="appStore.theme === 'light'"
        @click="choose('light')"
      >
        <svg class="theme-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="2.6" />
          <path
            d="M8 1.3v1.4M8 13.3v1.4M1.3 8h1.4M13.3 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1"
          />
        </svg>
        <span>Light</span>
        <svg
          v-if="appStore.theme === 'light'"
          class="check"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="m3.5 8.5 3 3 6-7" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.theme-control {
  position: relative;
}

.theme-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 34px;
  padding: 0 8px;
  border-radius: var(--radius-nav);
  color: var(--text-muted);
  font-size: 12px;
  text-align: left;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.theme-trigger:hover,
.theme-trigger[aria-expanded="true"] {
  background: color-mix(in srgb, var(--text) 6%, transparent);
  color: var(--text);
}

.theme-icon {
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.15;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.theme-label {
  flex: 1;
  min-width: 0;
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
}

.theme-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  left: 0;
  z-index: 20;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  box-shadow: 0 10px 26px color-mix(in srgb, var(--text) 16%, transparent);
}

.theme-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 30px;
  padding: 0 7px;
  border-radius: var(--radius-small);
  color: var(--text-muted);
  font-size: 12px;
  text-align: left;
}

.theme-option:hover,
.theme-option[aria-selected="true"] {
  background: var(--accent-subtle);
  color: var(--text);
}

.theme-option .check {
  margin-left: auto;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@container app-shell (max-width: 899px) {
  .theme-trigger {
    justify-content: center;
    width: 38px;
    height: 36px;
    margin: 0 auto;
    padding: 0;
  }

  .theme-label,
  .chevron,
  .theme-menu {
    display: none;
  }
}
</style>
