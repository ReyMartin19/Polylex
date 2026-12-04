<script setup lang="ts">
import { computed } from "vue";
import { useAppStore } from "../stores/app";
import { themedLanguageColor } from "../lib/languageColor";

const props = defineProps<{
  name: string;
  color: string;
}>();

const appStore = useAppStore();
const themedColor = computed(() =>
  themedLanguageColor(props.color, appStore.theme),
);
</script>

<template>
  <span class="language-chip">
    <span class="dot" :style="{ background: themedColor }" aria-hidden="true" />
    <span class="name" :style="{ color: themedColor }">{{ name }}</span>
  </span>
</template>

<style scoped>
.language-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 9px;
  border-radius: var(--radius-small);
  background: var(--surface-chip);
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
}

.dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.name {
  font-weight: 400;
}
</style>
