<script setup lang="ts">
import PageHeader from "../components/PageHeader.vue";
</script>

<template>
  <section class="settings-page">
    <PageHeader
      label="Preferences"
      title="Settings"
      subtitle="Personalize the appearance and manage your languages."
    />
    <div class="page-placeholder" aria-hidden="true" />
  </section>
</template>

<style scoped>
.settings-page {
  min-height: 100%;
}

.page-placeholder {
  min-height: 300px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-card);
}
</style>
