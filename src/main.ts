import { createApp } from "vue";
import { createPinia } from "pinia";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import App from "./App.vue";
import { router } from "./router";
import { initializeDatabase } from "./db/bootstrap";
import { useAppStore } from "./stores/app";
import "./styles.css";

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);

async function bootstrap(): Promise<void> {
  const appStore = useAppStore(pinia);

  try {
    await initializeDatabase();
  } catch (error) {
    console.error("Polylex could not initialize its local database.", error);
  }

  try {
    await appStore.loadLanguages();
  } catch (error) {
    console.error("Polylex could not load the language list.", error);
  }

  // Both the stored theme and the language list are resolved before mount so
  // the first rendered frame uses the correct theme and data.
  await appStore.loadTheme();
  app.mount("#app");
}

void bootstrap();
