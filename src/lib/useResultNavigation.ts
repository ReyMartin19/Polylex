import { nextTick, onBeforeUnmount, onMounted, type Ref } from "vue";

interface ResultNavigationOptions<T extends { id: number }> {
  items: Ref<T[]>;
  selectedId: () => number | null;
  setSelectedId: (id: number | null) => void;
  /** Attribute used to find a row in the DOM, for example "data-word-id". */
  rowAttribute: string;
  searchInput: Ref<HTMLInputElement | null>;
  filterOpen: Ref<boolean>;
  hasSearch: () => boolean;
  clearSearch: () => void;
  closeFilter: () => void;
  openSelected: () => void;
}

/**
 * Shared result-list navigation used by the Library and Commands screens:
 * selection syncing, arrow-key movement, Enter to open, and Esc to clear the
 * active search or close the filter menu.
 */
export function useResultNavigation<T extends { id: number }>(
  options: ResultNavigationOptions<T>,
) {
  function scrollSelectedIntoView(): void {
    const id = options.selectedId();
    if (id === null) {
      return;
    }
    const row = document.querySelector<HTMLElement>(
      `[${options.rowAttribute}="${id}"]`,
    );
    row?.scrollIntoView({ block: "nearest" });
  }

  function syncSelection(): void {
    if (options.items.value.length === 0) {
      options.setSelectedId(null);
      return;
    }
    if (!options.items.value.some((item) => item.id === options.selectedId())) {
      options.setSelectedId(options.items.value[0].id);
    }
    void nextTick(scrollSelectedIntoView);
  }

  function moveSelection(direction: 1 | -1): void {
    const count = options.items.value.length;
    if (count === 0) {
      return;
    }

    const currentIndex = options.items.value.findIndex(
      (item) => item.id === options.selectedId(),
    );
    let nextIndex: number;

    if (currentIndex < 0) {
      nextIndex = 0;
    } else if (direction === 1) {
      nextIndex = Math.min(currentIndex + 1, count - 1);
    } else {
      nextIndex = Math.max(currentIndex - 1, 0);
    }

    options.setSelectedId(options.items.value[nextIndex].id);
    void nextTick(scrollSelectedIntoView);
  }

  function onWindowKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const target = event.target;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (
        options.filterOpen.value ||
        (target instanceof HTMLElement &&
          target.closest(".filter-menu, .theme-menu"))
      ) {
        return;
      }
      if (options.items.value.length === 0) {
        return;
      }
      event.preventDefault();
      moveSelection(event.key === "ArrowDown" ? 1 : -1);
      return;
    }

    if (event.key === "Enter") {
      const isSearchInput = target === options.searchInput.value;
      const isInteractive =
        target instanceof HTMLElement &&
        target.closest("a, button, input, select, textarea") !== null;

      if (!isSearchInput && isInteractive) {
        return;
      }
      if (options.selectedId() === null) {
        return;
      }
      event.preventDefault();
      options.openSelected();
      return;
    }

    if (event.key === "Escape") {
      if (options.hasSearch()) {
        event.preventDefault();
        options.clearSearch();
        return;
      }
      if (options.filterOpen.value) {
        event.preventDefault();
        options.closeFilter();
      }
    }
  }

  onMounted(() => {
    window.addEventListener("keydown", onWindowKeyDown);
  });

  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onWindowKeyDown);
  });

  return {
    scrollSelectedIntoView,
    syncSelection,
    moveSelection,
    onWindowKeyDown,
  };
}
