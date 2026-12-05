<script setup lang="ts">
withDefaults(
  defineProps<{
    message: string;
    dataFolder: string | null;
    retrying?: boolean;
  }>(),
  {
    retrying: false,
  },
);

const emit = defineEmits<{
  retry: [];
}>();
</script>

<template>
  <section class="fatal-state" role="alert" aria-labelledby="database-error-title">
    <div class="fatal-panel">
      <span class="fatal-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <ellipse cx="10" cy="4.8" rx="6.4" ry="2.6" />
          <path d="M3.6 4.8v4.2c0 1.4 2.9 2.6 6.4 2.6s6.4-1.2 6.4-2.6V4.8" />
          <path d="M3.6 9v4.2c0 1.4 2.9 2.6 6.4 2.6s6.4-1.2 6.4-2.6V9" />
        </svg>
      </span>

      <h1 id="database-error-title" class="fatal-title">
        Couldn't open your library
      </h1>
      <p class="fatal-copy">
        Polylex could not open or upgrade its local database. Your data has not
        been changed.
      </p>

      <pre class="fatal-error">{{ message }}</pre>

      <div class="fatal-path">
        <span class="path-label">Data folder</span>
        <code class="path-value">{{ dataFolder ?? "Locating data folder..." }}</code>
      </div>

      <button
        type="button"
        class="primary-button"
        :disabled="retrying"
        @click="emit('retry')"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.8V6h-3.2" />
        </svg>
        {{ retrying ? "Trying again..." : "Try again" }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.fatal-state {
  display: grid;
  place-items: center;
  min-height: 0;
  padding: 28px;
  overflow: auto;
  background: var(--surface-main);
}

.fatal-panel {
  display: flex;
  width: min(540px, 100%);
  flex-direction: column;
  align-items: center;
  padding: 28px 26px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  text-align: center;
}

.fatal-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-bottom: 14px;
  border-radius: var(--radius-button);
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.fatal-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.25;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.fatal-title {
  margin: 0;
  color: var(--text);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.fatal-copy {
  max-width: 44ch;
  margin: 8px 0 16px;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.5;
}

.fatal-error {
  width: 100%;
  margin: 0 0 14px;
  padding: 10px 12px;
  overflow-wrap: anywhere;
  border: 1px solid var(--border);
  border-radius: var(--radius-nav);
  background: var(--surface-code);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.5;
  text-align: left;
  white-space: pre-wrap;
}

.fatal-path {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  text-align: left;
}

.path-label {
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.07em;
  line-height: 1.2;
  text-transform: uppercase;
}

.path-value {
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 11.5px;
  line-height: 1.4;
}

.primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px;
  border-radius: var(--radius-button);
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    opacity 120ms ease;
}

.primary-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
}

.primary-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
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
</style>
