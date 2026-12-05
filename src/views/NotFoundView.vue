<script setup lang="ts">
import { RouterLink } from "vue-router";
</script>

<template>
  <section class="not-found-page">
    <span class="not-found-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20">
        <circle cx="8.9" cy="8.9" r="5.7" />
        <path d="m13.1 13.1 3.8 3.8" />
      </svg>
    </span>
    <p class="page-label">404</p>
    <h1 class="not-found-title">Page not found</h1>
    <p class="not-found-subtitle">
      That page does not exist or may have moved.
    </p>
    <RouterLink class="primary-button" :to="{ name: 'library' }">
      Back to Library
    </RouterLink>
  </section>
</template>

<style scoped>
.not-found-page {
  display: flex;
  min-height: 100%;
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

.page-label {
  margin: 0 0 8px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.09em;
  line-height: 1.2;
  text-transform: uppercase;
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
