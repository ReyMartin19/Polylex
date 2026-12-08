<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import { appConfigDir } from "@tauri-apps/api/path";
import AppSidebar from "./components/AppSidebar.vue";
import DatabaseErrorState from "./components/DatabaseErrorState.vue";
import StatusBar from "./components/StatusBar.vue";
import TitleBar from "./components/TitleBar.vue";
import ViewErrorBoundary from "./components/ViewErrorBoundary.vue";
import { initializeDatabase } from "./db/bootstrap";
import { errorMessage } from "./db/errors";
import { useAppStore } from "./stores/app";

const appStore = useAppStore();
const route = useRoute();
const router = useRouter();

const dataFolder = ref<string | null>(null);
const retrying = ref(false);

function isCommandsRoute(): boolean {
  return route.path === "/commands" || route.path.startsWith("/commands/");
}

watch(
  () => route.path,
  (path) => {
    appStore.setActiveSection(
      path === "/commands" || path.startsWith("/commands/")
        ? "commands"
        : "library",
    );
  },
  { immediate: true },
);

function onWindowKeyDown(event: KeyboardEvent): void {
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    appStore.requestSearchFocus();
    if (route.name === "languages") {
      return;
    }
    if (isCommandsRoute()) {
      if (route.name !== "commands") {
        void router.push({ name: "commands" });
      }
    } else if (route.name !== "library") {
      void router.push({ name: "library" });
    }
    return;
  }

  // The editors own Escape so they can run their unsaved-changes guard.
  const editorRoutes = new Set([
    "word-new",
    "word-edit",
    "command-new",
    "command-edit",
  ]);
  const listRoutes = new Set(["library", "commands", "languages"]);
  const routeName = typeof route.name === "string" ? route.name : null;
  if (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    (routeName === null || !listRoutes.has(routeName)) &&
    (routeName === null || !editorRoutes.has(routeName))
  ) {
    router.back();
  }
}

async function retryDatabase(): Promise<void> {
  if (retrying.value) {
    return;
  }

  retrying.value = true;
  try {
    await initializeDatabase();
    await appStore.loadLanguages();
    await appStore.loadTheme();
    appStore.databaseError = null;
  } catch (error) {
    appStore.databaseError = errorMessage(error);
    console.error("Polylex could not reopen its local database.", error);
  } finally {
    retrying.value = false;
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeyDown);

  void appConfigDir()
    .then((path) => {
      dataFolder.value = path;
    })
    .catch(() => {
      dataFolder.value = "%APPDATA%\\com.polylex.app";
    });
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown);
});
</script>

<template>
  <div class="app-shell" :class="{ 'is-fatal': appStore.databaseError }">
    <TitleBar />

    <DatabaseErrorState
      v-if="appStore.databaseError"
      :message="appStore.databaseError"
      :data-folder="dataFolder"
      :retrying="retrying"
      @retry="retryDatabase"
    />

    <template v-else>
      <div class="app-body">
        <AppSidebar />
        <main class="app-main">
          <ViewErrorBoundary>
            <RouterView />
          </ViewErrorBoundary>
        </main>
      </div>

      <StatusBar />
    </template>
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

.app-shell.is-fatal {
  grid-template-rows: 40px minmax(0, 1fr);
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
