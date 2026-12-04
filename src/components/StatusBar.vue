<script setup lang="ts">
import KeyCap from "./KeyCap.vue";
</script>

<template>
  <footer class="statusbar">
    <span class="status-location">Local library</span>

    <div class="status-hints" aria-label="Keyboard shortcuts">
      <span class="status-hint">
        <span class="keys"><KeyCap>Ctrl</KeyCap><KeyCap>K</KeyCap></span>
        Search
      </span>
      <span class="status-hint">
        <span class="keys"><KeyCap>↑</KeyCap><KeyCap>↓</KeyCap></span>
        Navigate
      </span>
      <span class="status-hint">
        <span class="keys"><KeyCap>Esc</KeyCap></span>
        Back
      </span>
    </div>
  </footer>
</template>

<style scoped>
.statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 34px;
  padding: 0 14px;
  border-top: 1px solid var(--border);
  background: var(--surface-chrome);
  color: var(--text-muted);
  font-size: 11px;
}

.status-location {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-hints {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.status-hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.keys {
  display: inline-flex;
  gap: 3px;
}
</style>
