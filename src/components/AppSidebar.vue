<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import ThemeControl from "./ThemeControl.vue";

const route = useRoute();

// The list and its placeholder routes are flat siblings, so RouterLink's
// record matching cannot keep Commands active on /commands/new or /commands/:id.
const commandsLinkActive = computed(
  () => route.path === "/commands" || route.path.startsWith("/commands/"),
);
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar-scroll">
      <p class="section-label">Workspace</p>

      <nav class="nav-list" aria-label="Workspace">
        <RouterLink
          to="/"
          class="nav-item"
          exact-active-class="is-active"
          title="Library"
          aria-label="Library"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 3.2h4.1c.8 0 1.4.6 1.4 1.4v8.1H4.1c-.9 0-1.6-.7-1.6-1.6V3.2Z" />
            <path d="M13.5 3.2H9.4c-.8 0-1.4.6-1.4 1.4v8.1h3.9c.9 0 1.6-.7 1.6-1.6V3.2Z" />
          </svg>
          <span class="nav-label">Library</span>
        </RouterLink>

        <RouterLink
          to="/commands"
          class="nav-item"
          :class="{ 'is-active': commandsLinkActive }"
          :aria-current="commandsLinkActive ? 'page' : undefined"
          title="Commands"
          aria-label="Commands"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1.6" />
            <path d="m5.2 6.6 1.8 1.8-1.8 1.8M9 9.8h2" />
          </svg>
          <span class="nav-label">Commands</span>
        </RouterLink>

        <RouterLink
          to="/languages"
          class="nav-item"
          exact-active-class="is-active"
          title="Languages &amp; Tools"
          aria-label="Languages &amp; Tools"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 2.6h4.7l6.3 6.3-4.7 4.7L2.5 7.3V2.6Z" />
            <circle cx="5.3" cy="5.4" r="0.9" />
          </svg>
          <span class="nav-label">Languages &amp; Tools</span>
        </RouterLink>

        <RouterLink
          to="/settings"
          class="nav-item"
          exact-active-class="is-active"
          title="Settings"
          aria-label="Settings"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="2.1" />
            <path
              d="M6.8 1.8h2.4l.4 1.6c.4.1.7.3 1 .5l1.5-.7 1.2 2.1-1.2 1.1c.1.2.1.4.1.6v.6c0 .2 0 .4-.1.6l1.2 1.1-1.2 2.1-1.5-.7c-.3.2-.6.4-1 .5l-.4 1.6H6.8l-.4-1.6c-.4-.1-.7-.3-1-.5l-1.5.7-1.2-2.1 1.2-1.1a3.5 3.5 0 0 1 0-1.2L2.7 5.3l1.2-2.1 1.5.7c.3-.2.6-.4 1-.5l.4-1.6Z"
            />
          </svg>
          <span class="nav-label">Settings</span>
        </RouterLink>
      </nav>
    </div>

    <div class="sidebar-footer">
      <div class="sidebar-divider" />
      <ThemeControl />
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex: 0 0 202px;
  flex-direction: column;
  width: 202px;
  min-height: 0;
  padding: 14px;
  background: var(--surface-chrome);
}

.sidebar-scroll {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

.section-label {
  margin: 0 0 8px;
  padding: 0 8px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.09em;
  line-height: 1.2;
  text-transform: uppercase;
}

.nav-list {
  display: grid;
  gap: 2px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 34px;
  padding: 0 8px;
  border-radius: var(--radius-nav);
  color: var(--text-muted);
  font-size: 13px;
  text-decoration: none;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.nav-item:hover {
  background: color-mix(in srgb, var(--text) 6%, transparent);
  color: var(--text);
}

.nav-item.is-active {
  background: var(--accent-subtle);
  color: var(--accent);
  font-weight: 600;
}

.nav-item svg {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.sidebar-footer {
  flex: 0 0 auto;
}

.sidebar-divider {
  height: 1px;
  margin: 12px 0 10px;
  background: var(--border);
}

@container app-shell (max-width: 899px) {
  .sidebar {
    flex: 0 0 58px;
    width: 58px;
    padding: 14px 10px;
  }

  .section-label,
  .nav-label {
    display: none;
  }

  .nav-list {
    gap: 4px;
  }

  .nav-item {
    justify-content: center;
    width: 38px;
    height: 36px;
    margin: 0 auto;
    padding: 0;
  }

  .sidebar-divider {
    margin: 12px 2px 10px;
  }
}
</style>
