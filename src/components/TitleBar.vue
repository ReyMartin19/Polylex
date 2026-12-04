<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";

const appWindow = getCurrentWindow();
const maximized = ref(false);
let unlistenResized: (() => void) | null = null;
let disposed = false;

async function refreshMaximized(): Promise<void> {
  try {
    const next = await appWindow.isMaximized();
    if (!disposed) {
      maximized.value = next;
    }
  } catch {
    // The window controls still work if the state query is unavailable.
  }
}

function perform(action: () => Promise<void>): void {
  void action().catch((error: unknown) => {
    console.error("Polylex could not perform the window action.", error);
  });
}

onMounted(() => {
  void refreshMaximized();
  void appWindow
    .onResized(() => {
      void refreshMaximized();
    })
    .then((unlisten) => {
      if (disposed) {
        unlisten();
      } else {
        unlistenResized = unlisten;
      }
    })
    .catch(() => {
      // Resize listening is only needed for the maximize/restore icon.
    });
});

onUnmounted(() => {
  disposed = true;
  unlistenResized?.();
});
</script>

<template>
  <header class="titlebar" data-tauri-drag-region>
    <div class="brand" data-tauri-drag-region>
      <span class="app-mark" aria-hidden="true">[ ]</span>
      <span class="app-name">Polylex</span>
    </div>

    <div class="window-controls">
      <button
        type="button"
        class="window-control"
        aria-label="Minimize"
        title="Minimize"
        @click="perform(() => appWindow.minimize())"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 6h8" />
        </svg>
      </button>

      <button
        type="button"
        class="window-control"
        :aria-label="maximized ? 'Restore' : 'Maximize'"
        :title="maximized ? 'Restore' : 'Maximize'"
        @click="perform(() => appWindow.toggleMaximize())"
      >
        <svg v-if="!maximized" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="2.2" y="2.2" width="7.6" height="7.6" rx="0.7" />
        </svg>
        <svg v-else viewBox="0 0 12 12" aria-hidden="true">
          <rect x="2" y="3.4" width="6.6" height="6.6" rx="0.7" />
          <path d="M4 3.4V2.1h5.9v5.9H8.6" />
        </svg>
      </button>

      <button
        type="button"
        class="window-control window-control-close"
        aria-label="Close"
        title="Close"
        @click="perform(() => appWindow.close())"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.4 2.4 9.6 9.6M9.6 2.4 2.4 9.6" />
        </svg>
      </button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  height: 40px;
  background: var(--surface-chrome);
  user-select: none;
  -webkit-user-select: none;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding-left: 14px;
  pointer-events: none;
}

.app-mark {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-small);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1;
  letter-spacing: -0.1em;
}

.app-name {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.window-controls {
  display: flex;
  align-items: center;
  padding-right: 2px;
}

.window-control {
  display: grid;
  place-items: center;
  width: 38px;
  height: 36px;
  color: var(--text-muted);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.window-control:hover {
  background: color-mix(in srgb, var(--text) 8%, transparent);
  color: var(--text);
}

.window-control:active {
  background: color-mix(in srgb, var(--text) 13%, transparent);
}

.window-control-close:hover {
  background: var(--danger);
  color: var(--on-danger);
}

.window-control-close:active {
  background: color-mix(in srgb, var(--danger) 82%, var(--text));
  color: var(--on-danger);
}

.window-control svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
