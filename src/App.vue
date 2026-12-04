<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import AppSidebar from "./components/AppSidebar.vue";
import StatusBar from "./components/StatusBar.vue";
import TitleBar from "./components/TitleBar.vue";
import { useAppStore } from "./stores/app";

const appStore = useAppStore();
const route = useRoute();
const router = useRouter();

function onWindowKeyDown(event: KeyboardEvent): void {
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    appStore.requestSearchFocus();
    if (route.name !== "library") {
      void router.push({ name: "library" });
    }
    return;
  }

  if (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    route.name !== "library"
  ) {
    router.back();
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
});
</script>

<template>
  <div class="app-shell">
    <TitleBar />

    <div class="app-body">
      <AppSidebar />
      <main class="app-main">
        <RouterView />
      </main>
    </div>

    <StatusBar />
  </div>
</template>

<style scoped>
.app-shell {
  container-type: inline-size;
  container-name: app-shell;
  display: grid;
  grid-template-rows: 40px minmax(0, 1fr) 34px;
  height: 100%;
  min-height: 0;
  background: var(--surface-main);
  color: var(--text);
}

.app-body {
  display: flex;
  min-height: 0;
}

.app-main {
  flex: 1;
  min-width: 0;
  padding: 30px;
  overflow: auto;
  background: var(--surface-main);
}
</style>
