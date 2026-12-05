<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    body?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: "danger" | "accent";
    busy?: boolean;
    errorMessage?: string | null;
  }>(),
  {
    body: undefined,
    confirmLabel: "Discard",
    cancelLabel: "Keep editing",
    variant: "danger",
    busy: false,
    errorMessage: null,
  },
);

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

const cancelButton = ref<HTMLButtonElement | null>(null);
const confirmButton = ref<HTMLButtonElement | null>(null);

function focusableButtons(): HTMLButtonElement[] {
  return [cancelButton.value, confirmButton.value].filter(
    (button): button is HTMLButtonElement => Boolean(button && !button.disabled),
  );
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (!props.open) {
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (!props.busy) {
      emit("cancel");
    }
    return;
  }

  if (event.key === "Tab") {
    const buttons = focusableButtons();
    if (buttons.length === 0) {
      event.preventDefault();
      return;
    }
    const activeIndex = buttons.findIndex((button) => button === document.activeElement);
    event.preventDefault();
    if (activeIndex < 0) {
      buttons[0]?.focus();
      return;
    }
    const offset = event.shiftKey ? -1 : 1;
    buttons[(activeIndex + offset + buttons.length) % buttons.length]?.focus();
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener("keydown", onWindowKeyDown, true);
      void nextTick(() => cancelButton.value?.focus());
    } else {
      window.removeEventListener("keydown", onWindowKeyDown, true);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeyDown, true);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="modal-scrim"
      role="presentation"
      @click.self="!busy && emit('cancel')"
    >
      <div
        class="modal-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        :aria-describedby="body ? 'confirm-dialog-body' : undefined"
      >
        <div class="modal-header">
          <span class="warning-badge" aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <path d="M10 3.2 2.6 16.2h14.8L10 3.2Z" />
              <path d="M10 8.1v3.8" />
              <circle cx="10" cy="14" r="0.65" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <h2 id="confirm-dialog-title" class="modal-title">{{ title }}</h2>
        </div>

        <p v-if="body" id="confirm-dialog-body" class="modal-body">{{ body }}</p>

        <p v-if="errorMessage" class="modal-error" role="alert">
          {{ errorMessage }}
        </p>

        <div class="modal-actions">
          <button
            ref="cancelButton"
            type="button"
            class="secondary-button"
            :disabled="busy"
            @click="emit('cancel')"
          >
            {{ cancelLabel }}
          </button>

          <button
            ref="confirmButton"
            type="button"
            class="confirm-button"
            :class="variant === 'danger' ? 'is-danger' : 'is-accent'"
            :disabled="busy"
            @click="emit('confirm')"
          >
            <svg v-if="variant === 'accent'" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
            {{ busy ? "Working..." : confirmLabel }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--scrim);
}

.modal-dialog {
  width: min(400px, calc(100vw - 32px));
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text);
  box-shadow: 0 18px 42px var(--scrim);
}

.modal-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.warning-badge {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-button);
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.warning-badge svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.modal-title {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
}

.modal-body {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.5;
}

.modal-error {
  margin: 10px 0 0;
  color: var(--danger);
  font-size: 12px;
  line-height: 1.4;
}

.modal-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.secondary-button,
.confirm-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-button);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    opacity 120ms ease;
}

.secondary-button {
  border: 1px solid var(--border);
  background: var(--surface-card);
  color: var(--text);
}

.secondary-button:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-subtle);
}

.confirm-button.is-danger {
  background: var(--danger);
  color: var(--on-danger);
}

.confirm-button.is-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 88%, var(--text));
}

.confirm-button.is-accent {
  background: var(--accent);
  color: var(--accent-contrast);
}

.confirm-button.is-accent:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 86%, var(--text));
}

.confirm-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.secondary-button:disabled,
.confirm-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
