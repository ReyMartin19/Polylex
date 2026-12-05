<script setup lang="ts">
import { onErrorCaptured, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";

const error = ref<Error | null>(null);
const route = useRoute();

onErrorCaptured((caught, _instance, info) => {
  console.error("Polylex caught an unexpected view error.", caught, info);
  error.value =
    caught instanceof Error ? caught : new Error(String(caught));
  return false;
});

watch(
  () => route.fullPath,
  () => {
    if (error.value) {
      error.value = null;
    }
  },
);
</script>

<template>
  <div v-if="error" class="view-error" role="alert">
    <div class="view-error-panel">
      <h1 class="view-error-title">Something went wrong</h1>
      <p class="view-error-copy">
        This page could not be displayed. The rest of your library is still
        available.
      </p>
      <RouterLink class="primary-button" :to="{ name: 'library' }">
        Back to Library
      </RouterLink>
    </div>
  </div>
  <slot v-else />
</template>

<style scoped>
.view-error {
  display: grid;
  place-items: center;
  min-height: 100%;
  padding: 24px;
}

.view-error-panel {
  display: flex;
  width: min(420px, 100%);
  flex-direction: column;
  align-items: center;
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-card);
  text-align: center;
}

.view-error-title {
  margin: 0;
  color: var(--text);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.25;
}

.view-error-copy {
  margin: 7px 0 16px;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-button);
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 120ms ease;
}

.primary-button:hover {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
}
</style>
