<script setup lang="ts">
import type { MenuRecordRaw } from '@vben/types';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { updatePreferences, usePreferences } from '@vben/preferences';
import { useAccessStore, useTabbarStore } from '@vben/stores';

import { $t } from '#/locales';
import { WORKSPACE_PATH } from '#/router/workspace-paths';
import { useCampusStore } from '#/store/campus';

defineOptions({ name: 'KmpCommandPalette' });

type PaletteGroupKey = 'actions' | 'campuses' | 'pages';

interface PaletteItem {
  badge?: string;
  group: PaletteGroupKey;
  id: string;
  keywords: string[];
  run: () => Promise<void> | void;
  subtitle?: string;
  title: string;
}

interface PaletteGroup {
  items: PaletteItem[];
  key: PaletteGroupKey;
  label: string;
}

const router = useRouter();
const accessStore = useAccessStore();
const campusStore = useCampusStore();
const tabbarStore = useTabbarStore();
const { isDark } = usePreferences();

const open = ref(false);
const query = ref('');
const activeIndex = ref(0);

const triggerRef = ref<HTMLButtonElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const listRef = ref<HTMLDivElement | null>(null);

function translateLabel(key?: string): string {
  if (!key) return '';
  const translated = $t(key);
  return typeof translated === 'string' && translated ? translated : key;
}

function flattenMenuLeaves(
  menus: MenuRecordRaw[] | undefined,
  parents: string[] = [],
): Array<{ groupLabel: string; path: string; title: string }> {
  if (!Array.isArray(menus) || menus.length === 0) return [];
  const result: Array<{ groupLabel: string; path: string; title: string }> = [];
  for (const menu of menus) {
    if (!menu || menu.show === false || menu.disabled) continue;
    const title = translateLabel(menu.name);
    if (Array.isArray(menu.children) && menu.children.length > 0) {
      result.push(
        ...flattenMenuLeaves(menu.children, title ? [...parents, title] : parents),
      );
    } else if (menu.path) {
      result.push({
        groupLabel: parents.join(' / '),
        path: menu.path,
        title: title || menu.path,
      });
    }
  }
  return result;
}

const leafMenus = computed(() => flattenMenuLeaves(accessStore.accessMenus));

const accessiblePaths = computed(() => {
  const paths = new Set<string>();
  for (const item of leafMenus.value) {
    paths.add(item.path);
  }
  return paths;
});

const accessCodes = computed(() =>
  Array.isArray(accessStore.accessCodes) ? accessStore.accessCodes : [],
);

function isQuickActionAllowed(path: string, requiredCode: string): boolean {
  if (accessiblePaths.value.size > 0) {
    return accessiblePaths.value.has(path);
  }
  return accessCodes.value.includes(requiredCode);
}

async function switchCampus(campusId: string) {
  if (!campusId || campusId === campusStore.campusId) return;
  await campusStore.choose(campusId, async () => {
    if (
      router.currentRoute.value.fullPath !== WORKSPACE_PATH &&
      (await router.replace(WORKSPACE_PATH))
    ) {
      return false;
    }
    await tabbarStore.closeAllTabs(router);
    return true;
  });
}

function toggleThemeMode() {
  updatePreferences({
    theme: {
      mode: isDark.value ? 'light' : 'dark',
    },
  });
}

const allItems = computed<PaletteItem[]>(() => {
  const items: PaletteItem[] = [];

  const quickDefs: Array<{
    id: string;
    keywords: string[];
    path: string;
    requiredCode: string;
    subtitle: string;
    title: string;
  }> = [
    {
      id: 'action:admissions',
      keywords: ['招生', '登记', '新生', '入园', 'admission', 'enrollment'],
      path: '/enrollment/admissions',
      requiredCode: 'enrollment:admission:read',
      subtitle: '前往招生登记工作台，录入或跟进新生登记',
      title: '新建招生登记',
    },
    {
      id: 'action:attendance-daily',
      keywords: ['考勤', '点名', '今日', 'attendance', 'daily'],
      path: '/attendance/daily',
      requiredCode: 'attendance:daily:read',
      subtitle: '直达今日班级考勤点名与确认列表',
      title: '今日考勤点名',
    },
    {
      id: 'action:billing-charge',
      keywords: ['收费', '登记收费', '缴费', '日常收费', 'billing', 'charge'],
      path: '/billing/charge',
      requiredCode: 'billing:charge:write',
      subtitle: '前往日常收费办理并登记收费单',
      title: '日常收费办理',
    },
    {
      id: 'action:billing-records',
      keywords: ['收费记录', '流水', '对账', '核对', 'records', 'billing'],
      path: '/billing/records',
      requiredCode: 'billing:record:read',
      subtitle: '按月查询、导出与核对校区收费记录',
      title: '查看收费记录',
    },
    {
      id: 'action:student-list',
      keywords: ['学生', '档案', '幼儿', '名册', 'student', 'enrollment'],
      path: '/enrollment/student',
      requiredCode: 'enrollment:student:read',
      subtitle: '浏览、检索与管理在读学生档案',
      title: '学生档案列表',
    },
  ];

  for (const def of quickDefs) {
    if (!isQuickActionAllowed(def.path, def.requiredCode)) continue;
    items.push({
      group: 'actions',
      id: def.id,
      keywords: def.keywords,
      run: async () => {
        await router.push(def.path);
      },
      subtitle: def.subtitle,
      title: def.title,
    });
  }

  items.push({
    group: 'actions',
    id: 'action:toggle-theme',
    keywords: ['主题', '外观', '深色', '浅色', '暗黑', 'theme', 'dark', 'light'],
    run: () => {
      toggleThemeMode();
    },
    subtitle: isDark.value
      ? '当前为深色外观，点击切换为浅色外观'
      : '当前为浅色外观，点击切换为深色外观',
    title: '切换浅色 / 深色外观',
  });

  if (campusStore.choices.length > 1) {
    for (const choice of campusStore.choices) {
      const isCurrent = choice.campusId === campusStore.campusId;
      items.push({
        badge: isCurrent ? '当前' : undefined,
        group: 'campuses',
        id: `campus:${choice.campusId}`,
        keywords: ['校区', '切换', 'campus', choice.name, choice.campusId],
        run: async () => {
          await switchCampus(choice.campusId);
        },
        subtitle: isCurrent
          ? '当前所在业务校区'
          : '切换全局工作区与经营数据至该校区',
        title: `切换至 ${choice.name}`,
      });
    }
  }

  for (const leaf of leafMenus.value) {
    items.push({
      group: 'pages',
      id: `page:${leaf.path}`,
      keywords: [leaf.title, leaf.groupLabel, leaf.path].filter(Boolean),
      run: async () => {
        await router.push(leaf.path);
      },
      subtitle: leaf.groupLabel ? `${leaf.groupLabel} · ${leaf.path}` : leaf.path,
      title: leaf.title,
    });
  }

  return items;
});

const filteredItems = computed<PaletteItem[]>(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return allItems.value;
  return allItems.value.filter((item) => {
    const haystack = [item.title, item.subtitle ?? '', ...item.keywords]
      .join(' ')
      .toLowerCase();
    return haystack.includes(term);
  });
});

const groupedSections = computed<PaletteGroup[]>(() => {
  const definitions: Array<{ key: PaletteGroupKey; label: string }> = [
    { key: 'actions', label: '快捷办理' },
    { key: 'campuses', label: '切换业务校区' },
    { key: 'pages', label: '页面导航' },
  ];
  const sections: PaletteGroup[] = [];
  for (const def of definitions) {
    const groupItems = filteredItems.value.filter(
      (item) => item.group === def.key,
    );
    if (groupItems.length > 0) {
      sections.push({
        items: groupItems,
        key: def.key,
        label: def.label,
      });
    }
  }
  return sections;
});

const flatVisibleItems = computed<PaletteItem[]>(() =>
  groupedSections.value.flatMap((section) => section.items),
);

const itemIndexMap = computed(() => {
  const map = new Map<string, number>();
  flatVisibleItems.value.forEach((item, index) => {
    map.set(item.id, index);
  });
  return map;
});

watch(flatVisibleItems, (items) => {
  if (items.length === 0) {
    activeIndex.value = 0;
  } else if (activeIndex.value >= items.length) {
    activeIndex.value = 0;
  }
});

watch(query, () => {
  activeIndex.value = 0;
});

function openPalette() {
  open.value = true;
  query.value = '';
  activeIndex.value = 0;
  void nextTick(() => {
    inputRef.value?.focus();
  });
}

function closePalette(restoreFocus = false) {
  if (!open.value) return;
  open.value = false;
  query.value = '';
  activeIndex.value = 0;
  if (restoreFocus) {
    void nextTick(() => {
      triggerRef.value?.focus();
    });
  }
}

function scrollActiveIntoView() {
  void nextTick(() => {
    const activeEl = listRef.value?.querySelector<HTMLElement>(
      `[data-cmdk-index="${activeIndex.value}"]`,
    );
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  });
}

async function executeItem(item: PaletteItem | undefined) {
  if (!item) return;
  closePalette(false);
  await item.run();
}

function handlePaletteKeydown(event: KeyboardEvent) {
  if (!open.value) return;
  const total = flatVisibleItems.value.length;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (total > 0) {
      activeIndex.value = (activeIndex.value + 1) % total;
      scrollActiveIntoView();
    }
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (total > 0) {
      activeIndex.value = (activeIndex.value - 1 + total) % total;
      scrollActiveIntoView();
    }
  } else if (event.key === 'Enter') {
    event.preventDefault();
    void executeItem(flatVisibleItems.value[activeIndex.value]);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closePalette(true);
  }
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    event.key.toLowerCase() === 'k'
  ) {
    event.preventDefault();
    if (open.value) {
      closePalette(true);
    } else {
      openPalette();
    }
    return;
  }
  if (open.value && event.key === 'Escape') {
    event.preventDefault();
    closePalette(true);
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
});

defineExpose({
  closePalette,
  openPalette,
});
</script>

<template>
  <div class="kmp-cmdk-host mr-2">
    <button
      ref="triggerRef"
      type="button"
      class="kmp-cmdk-trigger kmp-focus-ring"
      data-testid="kmp-cmdk-trigger"
      aria-label="打开全局命令面板"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click="openPalette"
    >
      <svg
        aria-hidden="true"
        class="kmp-cmdk-trigger__icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <span class="kmp-cmdk-trigger__placeholder">
        搜索页面、快捷办理或切换校区…
      </span>
      <kbd class="kmp-cmdk-kbd">⌘K</kbd>
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        class="kmp-cmdk-backdrop"
        data-testid="kmp-cmdk-backdrop"
        @click.self="closePalette(true)"
      >
        <div
          class="kmp-cmdk-dialog"
          data-testid="kmp-command-palette"
          role="dialog"
          aria-modal="true"
          aria-label="全局命令面板"
          @keydown="handlePaletteKeydown"
        >
          <div class="kmp-cmdk-header">
            <svg
              aria-hidden="true"
              class="kmp-cmdk-header__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              class="kmp-cmdk-input"
              data-testid="kmp-cmdk-input"
              placeholder="搜索页面、快捷办理或切换校区…"
              autocomplete="off"
              spellcheck="false"
            />
            <button
              type="button"
              class="kmp-cmdk-esc kmp-focus-ring"
              aria-label="关闭命令面板"
              @click="closePalette(true)"
            >
              ESC
            </button>
          </div>

          <div ref="listRef" class="kmp-cmdk-body" role="listbox">
            <template v-if="groupedSections.length > 0">
              <div
                v-for="section in groupedSections"
                :key="section.key"
                class="kmp-cmdk-group"
                :data-testid="`kmp-cmdk-group-${section.key}`"
              >
                <div class="kmp-cmdk-group__title">{{ section.label }}</div>
                <button
                  v-for="item in section.items"
                  :key="item.id"
                  type="button"
                  role="option"
                  :aria-selected="itemIndexMap.get(item.id) === activeIndex"
                  :data-cmdk-index="itemIndexMap.get(item.id)"
                  :data-testid="`kmp-cmdk-item-${item.id}`"
                  class="kmp-cmdk-item"
                  :class="{
                    'is-active': itemIndexMap.get(item.id) === activeIndex,
                  }"
                  @mouseenter="activeIndex = itemIndexMap.get(item.id) ?? 0"
                  @click="executeItem(item)"
                >
                  <div class="kmp-cmdk-item__main">
                    <div class="kmp-cmdk-item__title-row">
                      <span class="kmp-cmdk-item__title">{{ item.title }}</span>
                      <span
                        v-if="item.badge"
                        class="kmp-cmdk-item__badge"
                      >
                        {{ item.badge }}
                      </span>
                    </div>
                    <div v-if="item.subtitle" class="kmp-cmdk-item__subtitle">
                      {{ item.subtitle }}
                    </div>
                  </div>
                  <kbd class="kmp-cmdk-enter" aria-hidden="true">↵</kbd>
                </button>
              </div>
            </template>

            <div
              v-else
              class="kmp-cmdk-empty"
              data-testid="kmp-cmdk-empty"
            >
              未找到匹配「{{ query }}」的页面或命令
            </div>
          </div>

          <div class="kmp-cmdk-footer">
            <span>↑↓ 选择 · ↵ 执行 · ESC 关闭</span>
            <span>KMP 全局命令面板</span>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.kmp-cmdk-host {
  display: inline-flex;
  align-items: center;
}

.kmp-cmdk-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--kmp-border);
  border-radius: 7px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-size: 12.5px;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease;
}

.kmp-cmdk-trigger:hover {
  background: var(--kmp-bg-hover);
  border-color: var(--kmp-border-strong);
  color: var(--kmp-text-secondary);
}

.kmp-cmdk-trigger__icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--kmp-text-muted);
}

.kmp-cmdk-trigger__placeholder {
  display: none;
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (min-width: 768px) {
  .kmp-cmdk-trigger__placeholder {
    display: inline;
  }
}

.kmp-cmdk-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 6px;
  border: 1px solid var(--kmp-border);
  border-radius: 4px;
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-muted);
  font-family: var(--kmp-font-mono);
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
}

.kmp-cmdk-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12vh 16px 24px;
  background: rgba(15, 23, 42, 0.36);
  backdrop-filter: blur(2px);
}

.kmp-cmdk-dialog {
  width: min(600px, 100%);
  overflow: hidden;
  border: 1px solid var(--kmp-border);
  border-radius: 12px;
  background: var(--kmp-bg-elevated);
  color: var(--kmp-text-primary);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.2);
}

.kmp-cmdk-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--kmp-border);
}

.kmp-cmdk-header__icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--kmp-text-muted);
}

.kmp-cmdk-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--kmp-text-primary);
  font-size: 14px;
  outline: none;
}

.kmp-cmdk-input:focus {
  border-color: var(--kmp-primary);
}

.kmp-cmdk-input::placeholder {
  color: var(--kmp-text-muted);
}

.kmp-cmdk-esc {
  flex-shrink: 0;
  height: 24px;
  padding: 0 7px;
  border: 1px solid var(--kmp-border);
  border-radius: 5px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-family: var(--kmp-font-mono);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.kmp-cmdk-esc:hover {
  background: var(--kmp-bg-hover);
  color: var(--kmp-text-primary);
}

.kmp-cmdk-body {
  max-height: 380px;
  overflow-y: auto;
  padding: 6px 0;
}

.kmp-cmdk-group {
  padding: 4px 0;
}

.kmp-cmdk-group__title {
  padding: 6px 16px 4px;
  color: var(--kmp-text-muted);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.kmp-cmdk-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 9px 16px;
  border: none;
  border-left: 2px solid transparent;
  background: transparent;
  color: var(--kmp-text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color 100ms ease;
}

.kmp-cmdk-item.is-active {
  background: var(--kmp-bg-active-row);
  border-left-color: var(--kmp-primary);
}

.kmp-cmdk-item__main {
  min-width: 0;
  flex: 1;
}

.kmp-cmdk-item__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kmp-cmdk-item__title {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.kmp-cmdk-item.is-active .kmp-cmdk-item__title {
  color: var(--kmp-primary-text);
}

.kmp-cmdk-item__badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 9999px;
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
  font-size: 11px;
  font-weight: 500;
}

.kmp-cmdk-item__subtitle {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--kmp-text-muted);
  font-size: 12px;
}

.kmp-cmdk-enter {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border: 1px solid var(--kmp-border);
  border-radius: 5px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-family: var(--kmp-font-mono);
  font-size: 11px;
}

.kmp-cmdk-item.is-active .kmp-cmdk-enter {
  border-color: var(--kmp-primary);
  color: var(--kmp-primary-text);
  background: var(--kmp-bg-elevated);
}

.kmp-cmdk-empty {
  padding: 32px 16px;
  text-align: center;
  color: var(--kmp-text-muted);
  font-size: 13px;
}

.kmp-cmdk-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 16px;
  border-top: 1px solid var(--kmp-border);
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-size: 11.5px;
}
</style>
