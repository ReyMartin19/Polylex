<script setup lang="ts">
import { RouterLink } from "vue-router";
import PageHeader from "../components/PageHeader.vue";
</script>

<template>
  <section class="word-new-page">
    <PageHeader label="Word entry" title="Add word">
      <template #actions>
        <RouterLink class="back-link" :to="{ name: 'library' }">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13 8H3.4M7 4.4 3.4 8 7 11.6" />
          </svg>
          Library
        </RouterLink>
      </template>
    </PageHeader>
  </section>
</template>

<style scoped>
.word-new-page {
  min-height: 100%;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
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
</style>
