<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    modelValue: string;
    maxlength?: number;
    placeholder?: string;
    rows?: number;
  }>(),
  {
    maxlength: undefined,
    placeholder: undefined,
    rows: 1,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const textarea = ref<HTMLTextAreaElement | null>(null);
let observer: ResizeObserver | null = null;

function resize(): void {
  const element = textarea.value;
  if (!element) {
    return;
  }
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}

function onInput(event: Event): void {
  emit("update:modelValue", (event.target as HTMLTextAreaElement).value);
  resize();
}

watch(
  () => props.modelValue,
  () => {
    void nextTick(resize);
  },
  { flush: "post" },
);

onMounted(() => {
  void nextTick(resize);
  if (typeof ResizeObserver === "undefined") {
    return;
  }
  // Width changes reflow wrapped text, so the height must be recalculated.
  observer = new ResizeObserver(resize);
  if (textarea.value) {
    observer.observe(textarea.value);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

defineExpose({ focus: () => textarea.value?.focus() });
</script>

<template>
  <textarea
    ref="textarea"
    v-bind="$attrs"
    :value="modelValue"
    :maxlength="maxlength"
    :placeholder="placeholder"
    :rows="rows"
    @input="onInput"
  />
</template>
