import { createRouter, createWebHashHistory } from "vue-router";

export const router = createRouter({
  // Hash history keeps deep links reliable inside Tauri's custom protocol.
  history: createWebHashHistory(),
  routes: [
    {
      path: "/",
      name: "library",
      component: () => import("../views/LibraryView.vue"),
    },
    {
      path: "/settings",
      name: "settings",
      component: () => import("../views/SettingsView.vue"),
    },
    {
      path: "/word/new",
      name: "word-new",
      component: () => import("../views/WordNewView.vue"),
    },
    {
      path: "/word/:id/edit",
      name: "word-edit",
      component: () => import("../views/WordEditView.vue"),
    },
    {
      path: "/word/:id",
      name: "word-entry",
      component: () => import("../views/WordEntryView.vue"),
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: () => import("../views/NotFoundView.vue"),
    },
  ],
});
