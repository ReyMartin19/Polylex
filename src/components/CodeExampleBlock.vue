<script setup lang="ts">
import { computed } from "vue";
import { highlightCode } from "../lib/highlight";

const props = defineProps<{
  code: string;
  languageName: string;
}>();

const lines = computed(() => props.code.split(/\r\n|\r|\n/));
const isMultiLine = computed(() => lines.value.length >= 2);

const lineNumbers = computed(() =>
  lines.value.map((_, index) => String(index + 1).padStart(2, "0")),
);

const result = computed(() => highlightCode(props.code, props.languageName));
</script>

<template>
  <div class="code-example">
    <div class="code-header">
      <span class="code-label">Example</span>
      <span v-if="isMultiLine" class="code-language">{{ languageName }}</span>
    </div>

    <div class="code-body" :class="{ 'is-multiline': isMultiLine }">
      <div v-if="isMultiLine" class="line-numbers" aria-hidden="true">
        <span v-for="num in lineNumbers" :key="num" class="line-number">{{ num }}</span>
      </div>

      <div class="code-scroll">
        <!-- highlight.js escapes all user text and emits only hljs-* token spans. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <pre v-if="result.highlighted" class="code-pre"><code class="hljs" v-html="result.html" /></pre>
        <pre v-else class="code-pre"><code>{{ code }}</code></pre>
      </div>
    </div>
  </div>
</template>

<style scoped>
.code-example {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-button);
  background: var(--surface-code);
}

.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 11px 4px;
}

.code-label {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.code-language {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  line-height: 1.2;
  text-transform: uppercase;
}

.code-body {
  display: flex;
  align-items: flex-start;
  padding: 3px 11px 10px;
}

.line-numbers {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  padding-right: 11px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 19px;
  text-align: right;
  user-select: none;
}

.line-number {
  height: 19px;
}

.code-scroll {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
}

.code-pre {
  margin: 0;
  color: var(--code-text);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 19px;
  white-space: pre;
}

.code-pre code {
  display: block;
  font-family: inherit;
}

.code-pre :deep(.hljs-keyword),
.code-pre :deep(.hljs-built_in),
.code-pre :deep(.hljs-literal),
.code-pre :deep(.hljs-selector-tag),
.code-pre :deep(.hljs-meta .hljs-keyword),
.code-pre :deep(.hljs-tag .hljs-name) {
  color: var(--code-keyword);
}

.code-pre :deep(.hljs-string),
.code-pre :deep(.hljs-regexp),
.code-pre :deep(.hljs-doctag),
.code-pre :deep(.hljs-template-tag) {
  color: var(--code-string);
}

.code-pre :deep(.hljs-number) {
  color: var(--code-number);
}

.code-pre :deep(.hljs-comment),
.code-pre :deep(.hljs-quote) {
  color: var(--code-comment);
}

.code-pre :deep(.hljs-variable),
.code-pre :deep(.hljs-title),
.code-pre :deep(.hljs-params),
.code-pre :deep(.hljs-property),
.code-pre :deep(.hljs-attr),
.code-pre :deep(.hljs-operator),
.code-pre :deep(.hljs-punctuation),
.code-pre :deep(.hljs-type),
.code-pre :deep(.hljs-symbol),
.code-pre :deep(.hljs-tag) {
  color: var(--code-text);
}
</style>
