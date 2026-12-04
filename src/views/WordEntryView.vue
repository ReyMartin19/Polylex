<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import PageHeader from "../components/PageHeader.vue";
import { wordsRepository } from "../db/repositories";

const route = useRoute();
const wordText = ref("");
const missing = ref(false);

const title = computed(() => {
  if (missing.value) {
    return "Word not found";
  }
  return wordText.value;
});

let requestCounter = 0;

watch(
  () => route.params.id,
  async (value) => {
    const requestId = ++requestCounter;
    const id = Number(value);
    missing.value = false;
    wordText.value = "";

    if (!Number.isInteger(id) || id <= 0) {
      missing.value = true;
      return;
    }

    try {
      const word = await wordsRepository.get(id);
      if (requestId !== requestCounter) {
        return;
      }
      wordText.value = word.text;
    } catch (error) {
      if (requestId !== requestCounter) {
        return;
      }
      missing.value = true;
      console.error(`Polylex could not load word #${id}.`, error);
    }
  },
  { immediate: true },
);
</script>

<template>
  <section class="word-entry-page">
    <PageHeader label="Word entry" :title="title" mono>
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
.word-entry-page {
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
