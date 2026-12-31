<script setup lang="ts">
import type { AiChatMessage, AiHealthInfo, AiNavigationAction } from './types';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { preferences } from '@vben/preferences';
import { useAccessStore } from '@vben/stores';

import { Button, Drawer, message, Tag } from 'antdv-next';

import { useCampusStore } from '#/store/campus';

import { fetchAiHealth, streamAiChat } from './sse-client';

defineOptions({ name: 'AiAssistantDrawer' });

const router = useRouter();
const accessStore = useAccessStore();
const campusStore = useCampusStore();

const open = ref(false);
const inputText = ref('');
const sending = ref(false);
const health = ref<AiHealthInfo | null>(null);
const healthError = ref('');
const threadId = ref(createThreadId());
const messages = ref<AiChatMessage[]>([]);
const expandedCitations = ref<Record<string, boolean>>({});
const scrollContainerRef = ref<HTMLDivElement | null>(null);

let activeAbortController: AbortController | null = null;

const isEnglish = computed(() => preferences.app.locale === 'en-US');

const suggestedQuestions = computed(() =>
  isEnglish.value
    ? [
        'How do I batch check-in on Daily Attendance?',
        'Where can I manage and approve student leave?',
        'How does monthly billing settlement and refund work?',
        'How do I customize campus dynamic calendar?',
      ]
    : [
        '班级日考勤怎么批量签到？',
        '请假管理在哪里打开？怎么审批或拆分请假？',
        '月度结算和退费怎么操作？',
        '怎么设置校区动态校历覆盖国家节假日？',
      ],
);

function createThreadId(): string {
  return `kmp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function scrollToBottom() {
  await nextTick();
  const el = scrollContainerRef.value;
  if (el) {
    el.scrollTop = el.scrollHeight;
  }
}

async function refreshHealth() {
  healthError.value = '';
  try {
    health.value = await fetchAiHealth();
  } catch (error) {
    health.value = null;
    healthError.value =
      error instanceof Error ? error.message : '无法连接 kmp-ai 服务';
  }
}

watch(open, (visible) => {
  if (visible && !health.value) {
    void refreshHealth();
  }
});

function stopStreaming() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  sending.value = false;
  const last = messages.value.at(-1);
  if (last && last.role === 'assistant' && last.streaming) {
    last.streaming = false;
    if (!last.content.trim()) {
      last.content = isEnglish.value ? '(Stopped)' : '（已停止生成）';
    }
  }
}

function resetConversation() {
  stopStreaming();
  messages.value = [];
  expandedCitations.value = {};
  threadId.value = createThreadId();
}

function toggleCitations(msgId: string) {
  expandedCitations.value[msgId] = !expandedCitations.value[msgId];
}

async function navigateToRoute(nav: AiNavigationAction) {
  try {
    await router.push(nav.route_path);
    open.value = false;
  } catch {
    message.warning(
      isEnglish.value
        ? `Cannot navigate to ${nav.route_path}`
        : `无法跳转至页面：${nav.route_path}`,
    );
  }
}

async function sendPrompt(customText?: string) {
  const text = (customText ?? inputText.value).trim();
  if (!text || sending.value) return;

  if (!customText) {
    inputText.value = '';
  }

  const userMsg: AiChatMessage = {
    content: text,
    id: `u-${Date.now()}`,
    role: 'user',
  };
  const assistantMsg: AiChatMessage = {
    citations: [],
    content: '',
    id: `a-${Date.now() + 1}`,
    navigations: [],
    role: 'assistant',
    streaming: true,
  };

  messages.value.push(userMsg, assistantMsg);
  sending.value = true;
  await scrollToBottom();

  const controller = new AbortController();
  activeAbortController = controller;

  try {
    await streamAiChat({
      context: {
        accessToken: accessStore.accessToken,
        campusId: campusStore.campusId,
        tenantId: accessStore.currentTenantId,
      },
      locale: preferences.app.locale,
      message: text,
      onDone: () => {
        assistantMsg.streaming = false;
      },
      onMetadata: (meta) => {
        assistantMsg.intent = meta.intent;
        assistantMsg.citations = meta.citations ?? [];
        assistantMsg.navigations = meta.navigations ?? [];
        void scrollToBottom();
      },
      onToken: (chunk) => {
        assistantMsg.content += chunk;
        void scrollToBottom();
      },
      signal: controller.signal,
      threadId: threadId.value,
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      return;
    }
    assistantMsg.error = true;
    assistantMsg.content =
      error instanceof Error
        ? `${error.message}。请确认 kmp-ai 服务已启动（默认 127.0.0.1:8090）。`
        : '请求 AI 助手失败，请检查服务是否已启动。';
  } finally {
    assistantMsg.streaming = false;
    sending.value = false;
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
    await scrollToBottom();
  }
}

function handleTextareaKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void sendPrompt();
  }
}

onBeforeUnmount(() => {
  stopStreaming();
});
</script>

<template>
  <button
    type="button"
    class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
    :title="isEnglish ? 'Open KMP AI Assistant' : '打开 KMP AI 助手'"
    @click="open = true"
  >
    <svg
      class="size-3.5 text-primary"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"
      />
    </svg>
    <span>{{ isEnglish ? 'AI Assistant' : 'AI 助手' }}</span>
  </button>

  <Drawer
    v-model:open="open"
    placement="right"
    :width="440"
    :destroy-on-close="false"
    :title="isEnglish ? 'KMP AI Assistant' : 'KMP 智能助手'"
  >
    <template #extra>
      <Button size="small" @click="resetConversation">
        {{ isEnglish ? 'New Chat' : '新对话' }}
      </Button>
    </template>

    <div class="flex h-full flex-col gap-3">
      <!-- 服务状态栏 -->
      <div
        class="flex items-center justify-between rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs"
      >
        <div v-if="health" class="flex flex-wrap items-center gap-1.5">
          <span class="inline-block size-2 rounded-full bg-emerald-500"></span>
          <span class="text-foreground/90">
            {{ isEnglish ? 'Connected' : '已连接' }} · {{ health.indexed_files
            }}{{ isEnglish ? ' docs' : ' 篇文档' }}
          </span>
          <Tag color="blue" class="!m-0 !text-[11px]">
            {{ health.retrieval_mode }}
          </Tag>
          <Tag
            v-if="!health.llm_configured"
            color="orange"
            class="!m-0 !text-[11px]"
          >
            {{ isEnglish ? 'RAG Fallback' : '检索直出模式' }}
          </Tag>
        </div>
        <div v-else class="flex items-center gap-2 text-amber-600">
          <span class="inline-block size-2 rounded-full bg-amber-500"></span>
          <span>{{
            healthError || (isEnglish ? 'Connecting...' : '正在检查服务...')
          }}</span>
        </div>
        <button
          type="button"
          class="text-xs text-primary hover:underline"
          @click="refreshHealth"
        >
          {{ isEnglish ? 'Refresh' : '刷新' }}
        </button>
      </div>

      <!-- 消息列表 -->
      <div
        ref="scrollContainerRef"
        class="flex-1 space-y-4 overflow-y-auto pr-1"
      >
        <!-- 空状态 + 推荐问题 -->
        <div v-if="messages.length === 0" class="space-y-4 py-4">
          <div class="rounded-xl border border-border/70 bg-card p-4">
            <p class="text-sm font-medium text-foreground">
              {{
                isEnglish
                  ? 'Ask me how to use KMP or jump to any page'
                  : '你好，我是 KMP 系统助手'
              }}
            </p>
            <p class="mt-1 text-xs leading-5 text-muted-foreground">
              {{
                isEnglish
                  ? 'I search the official user manual and provide direct page navigation.'
                  : '基于系统帮助文档为你解答考勤、请假、收费、校历、学籍等操作规则，并支持一键直达对应菜单页面。'
              }}
            </p>
          </div>

          <div class="space-y-2">
            <p class="text-xs font-medium text-muted-foreground">
              {{ isEnglish ? 'Try asking:' : '你可以试试这样问：' }}
            </p>
            <button
              v-for="q in suggestedQuestions"
              :key="q"
              type="button"
              class="block w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-left text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
              @click="sendPrompt(q)"
            >
              {{ q }}
            </button>
          </div>
        </div>

        <!-- 对话气泡 -->
        <div
          v-for="msg in messages"
          :key="msg.id"
          class="flex flex-col gap-1.5"
          :class="msg.role === 'user' ? 'items-end' : 'items-start'"
        >
          <div
            class="max-w-[92%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-sm leading-6"
            :class="
              msg.role === 'user'
                ? 'bg-primary text-primary-foreground'
                : msg.error
                  ? 'border border-destructive/40 bg-destructive/10 text-destructive'
                  : 'border border-border/70 bg-card text-foreground'
            "
          >
            <template v-if="msg.content">{{ msg.content }}</template>
            <span
              v-else-if="msg.streaming"
              class="text-xs text-muted-foreground"
            >
              {{ isEnglish ? 'Thinking...' : '正在检索文档并生成回答...' }}
            </span>
          </div>

          <!-- 推荐页面直达卡片 -->
          <div
            v-if="msg.role === 'assistant' && msg.navigations?.length"
            class="flex max-w-[92%] flex-wrap gap-1.5 pt-0.5"
          >
            <button
              v-for="nav in msg.navigations"
              :key="nav.route_path"
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
              :title="nav.menu_breadcrumb"
              @click="navigateToRoute(nav)"
            >
              <span>{{ nav.label }}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          <!-- 可折叠参考文档来源 -->
          <div
            v-if="msg.role === 'assistant' && msg.citations?.length"
            class="w-[92%] pt-0.5"
          >
            <button
              type="button"
              class="text-xs text-muted-foreground hover:text-foreground"
              @click="toggleCitations(msg.id)"
            >
              {{
                expandedCitations[msg.id]
                  ? isEnglish
                    ? `Hide sources (${msg.citations.length})`
                    : `收起参考来源（${msg.citations.length}）`
                  : isEnglish
                    ? `View sources (${msg.citations.length})`
                    : `查看参考来源（${msg.citations.length}）`
              }}
            </button>
            <div
              v-if="expandedCitations[msg.id]"
              class="mt-1.5 space-y-1.5 rounded-lg border border-border/60 bg-muted/30 p-2.5 text-xs"
            >
              <div
                v-for="(cite, idx) in msg.citations"
                :key="`${msg.id}-${idx}`"
                class="border-b border-border/40 pb-1.5 last:border-b-0 last:pb-0"
              >
                <div class="font-medium text-foreground">
                  [{{ idx + 1 }}] {{ cite.title
                  }}<span v-if="cite.section"> / {{ cite.section }}</span>
                </div>
                <p class="mt-0.5 line-clamp-3 text-muted-foreground">
                  {{ cite.snippet }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部输入区 -->
      <div class="border-t border-border/70 pt-3">
        <div class="flex flex-col gap-2">
          <textarea
            v-model="inputText"
            rows="3"
            class="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary"
            :placeholder="
              isEnglish
                ? 'Ask a question... (Enter to send, Shift+Enter for new line)'
                : '输入你的问题…（Enter 发送，Shift+Enter 换行）'
            "
            :disabled="sending"
            @keydown="handleTextareaKeydown"
          ></textarea>
          <div class="flex items-center justify-between">
            <span class="text-[11px] text-muted-foreground">
              {{
                isEnglish
                  ? 'Powered by kmp-ai · RAG + Navigation'
                  : '由 kmp-ai 提供 · 文档问答与页面导航'
              }}
            </span>
            <div class="flex items-center gap-2">
              <Button v-if="sending" danger size="small" @click="stopStreaming">
                {{ isEnglish ? 'Stop' : '停止' }}
              </Button>
              <Button
                v-else
                type="primary"
                size="small"
                :disabled="!inputText.trim()"
                @click="sendPrompt()"
              >
                {{ isEnglish ? 'Send' : '发送' }}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Drawer>
</template>
