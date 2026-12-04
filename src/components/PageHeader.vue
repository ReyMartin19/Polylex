<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    title: string;
    subtitle?: string;
    mono?: boolean;
  }>(),
  {
    subtitle: undefined,
    mono: false,
  },
);
</script>

<template>
  <header class="page-header">
    <div class="heading-row">
      <div class="heading-text">
        <p class="page-label">{{ label }}</p>
        <h1 class="page-title" :class="{ 'is-mono': mono }">{{ title }}</h1>
      </div>

      <div v-if="$slots.actions" class="page-actions">
        <slot name="actions" />
      </div>
    </div>

    <p v-if="subtitle" class="page-subtitle">{{ subtitle }}</p>
  </header>
</template>

<style scoped>
.page-header {
  margin-bottom: 28px;
}

.heading-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.heading-text {
  min-width: 0;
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

.page-title {
  margin: 0;
  color: var(--text);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.08;
}

.page-title.is-mono {
  font-family: var(--font-mono);
  font-size: 41px;
  font-weight: 400;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.page-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding-bottom: 2px;
}

.page-subtitle {
  max-width: 60ch;
  margin: 10px 0 0;
  color: var(--text-muted);
  font-size: 13.5px;
  line-height: 1.45;
}
</style>
