<script lang="ts" setup>
import type {
  TenantDictDetailView,
  TenantDictTypeSummary,
  TenantManagedDictItem,
} from '#/api/dictionary';

import { computed, onMounted, reactive, ref } from 'vue';

import { useAccessStore } from '@vben/stores';

import {
  Button,
  Empty,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tag,
} from 'antdv-next';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import {
  createTenantCustomDictItemApi,
  getTenantDictDetailApi,
  listTenantDictTypesApi,
  overrideTenantDictItemApi,
  restoreTenantDictOverrideApi,
  updateTenantCustomDictItemApi,
} from '#/api/dictionary';
import { useDictStore } from '#/store/dict';

const TAG_COLOR_OPTIONS = [
  { label: '继承平台 / 无颜色', value: '' },
  { label: 'success（绿）', value: 'success' },
  { label: 'processing（蓝）', value: 'processing' },
  { label: 'warning（橙）', value: 'warning' },
  { label: 'error（红）', value: 'error' },
  { label: 'cyan（青）', value: 'cyan' },
  { label: 'default（灰）', value: 'default' },
];

function kindLabel(kind: string) {
  return dictStore.getLabel(
    'dict_kind',
    kind,
    kind === 'SYSTEM' ? '系统内置' : '业务扩展',
  );
}

const accessStore = useAccessStore();
const dictStore = useDictStore();

const canManage = computed(() =>
  accessStore.accessCodes.includes('tenant:dict:manage'),
);

const types = ref<TenantDictTypeSummary[]>([]);
const typesLoading = ref(false);
const keyword = ref('');

const selectedDictCode = ref('');
const detail = ref<null | TenantDictDetailView>(null);
const detailLoading = ref(false);

const filteredTypes = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return types.value;
  return types.value.filter(
    (t) =>
      t.dictCode.toLowerCase().includes(kw) ||
      t.name.toLowerCase().includes(kw),
  );
});

const supportedLocales = computed(
  () => detail.value?.supportedLocales ?? ['zh-CN', 'en-US', 'ja-JP'],
);

// 覆写平台基线弹窗
const overrideModalOpen = ref(false);
const overrideSubmitting = ref(false);
const overrideForm = reactive({
  defaultLabel: '',
  enabled: true,
  i18n: {} as Record<string, string>,
  itemCode: '',
  sortOrder: 0,
  tagColor: '',
});

// 新增/编辑租户独有 BUSINESS 项弹窗
const customModalOpen = ref(false);
const customModalMode = ref<'create' | 'edit'>('create');
const customSubmitting = ref(false);
const customForm = reactive({
  defaultLabel: '',
  enabled: true,
  i18n: {} as Record<string, string>,
  itemCode: '',
  sortOrder: 10,
  tagColor: '',
  version: '',
});

const columns = [
  { dataIndex: 'itemCode', key: 'itemCode', title: '编码', width: 160 },
  { key: 'source', title: '来源', width: 110 },
  { key: 'effective', title: '当前生效文案与翻译' },
  { key: 'tagColor', title: '标签样式', width: 110 },
  { key: 'sortOrder', title: '排序', width: 70 },
  { key: 'enabled', title: '状态', width: 85 },
  { key: 'actions', title: '操作', width: 150 },
];

async function loadTypes() {
  typesLoading.value = true;
  try {
    const list = await listTenantDictTypesApi();
    types.value = list;
    if (
      list.length > 0 &&
      (!selectedDictCode.value ||
        !list.some((t) => t.dictCode === selectedDictCode.value))
    ) {
      selectedDictCode.value = list[0]!.dictCode;
      await loadDetail(selectedDictCode.value);
    } else if (selectedDictCode.value) {
      await loadDetail(selectedDictCode.value);
    }
  } finally {
    typesLoading.value = false;
  }
}

async function loadDetail(dictCode: string) {
  if (!dictCode) {
    detail.value = null;
    return;
  }
  detailLoading.value = true;
  try {
    detail.value = await getTenantDictDetailApi(dictCode);
  } finally {
    detailLoading.value = false;
  }
}

function selectType(dictCode: string) {
  selectedDictCode.value = dictCode;
  void loadDetail(dictCode);
}

function openOverrideModal(row: TenantManagedDictItem) {
  overrideForm.itemCode = row.itemCode;
  overrideForm.defaultLabel = row.effective.defaultLabel;
  overrideForm.sortOrder = row.effective.sortOrder;
  overrideForm.tagColor = row.effective.tagColor ?? '';
  overrideForm.enabled = row.effective.enabled;
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) {
    map[loc] = row.effective.i18n[loc] ?? '';
  }
  overrideForm.i18n = map;
  overrideModalOpen.value = true;
}

async function submitOverride() {
  if (!detail.value) return;
  overrideSubmitting.value = true;
  try {
    const i18nPayload: Record<string, string> = {};
    for (const [loc, val] of Object.entries(overrideForm.i18n)) {
      if (val.trim()) i18nPayload[loc] = val.trim();
    }
    await overrideTenantDictItemApi(detail.value.dictCode, overrideForm.itemCode, {
      defaultLabel: overrideForm.defaultLabel.trim() || null,
      enabled: detail.value.kind === 'SYSTEM' ? null : overrideForm.enabled,
      i18n: i18nPayload,
      sortOrder: overrideForm.sortOrder,
      tagColor: overrideForm.tagColor || null,
    });
    message.success('已保存本租户覆写配置');
    overrideModalOpen.value = false;
    await loadTypes();
    await dictStore.reload();
  } finally {
    overrideSubmitting.value = false;
  }
}

async function handleRestore(itemCode: string) {
  if (!detail.value) return;
  await restoreTenantDictOverrideApi(detail.value.dictCode, itemCode);
  message.success('已恢复平台默认');
  await loadTypes();
  await dictStore.reload();
}

function openCreateCustomModal() {
  customModalMode.value = 'create';
  customForm.itemCode = '';
  customForm.defaultLabel = '';
  customForm.sortOrder = (detail.value?.items.length ?? 0) * 10 + 10;
  customForm.tagColor = '';
  customForm.enabled = true;
  customForm.version = '';
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) map[loc] = '';
  customForm.i18n = map;
  customModalOpen.value = true;
}

function openEditCustomModal(row: TenantManagedDictItem) {
  customModalMode.value = 'edit';
  customForm.itemCode = row.itemCode;
  customForm.defaultLabel = row.effective.defaultLabel;
  customForm.sortOrder = row.effective.sortOrder;
  customForm.tagColor = row.effective.tagColor ?? '';
  customForm.enabled = row.effective.enabled;
  customForm.version = row.override?.version ?? '';
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) {
    map[loc] = row.effective.i18n[loc] ?? '';
  }
  customForm.i18n = map;
  customModalOpen.value = true;
}

async function submitCustom() {
  if (!detail.value) return;
  if (!customForm.itemCode.trim() || !customForm.defaultLabel.trim()) {
    message.warning('请填写编码与默认文案');
    return;
  }
  customSubmitting.value = true;
  try {
    const i18nPayload: Record<string, string> = {};
    for (const [loc, val] of Object.entries(customForm.i18n)) {
      if (val.trim()) i18nPayload[loc] = val.trim();
    }
    if (customModalMode.value === 'create') {
      await createTenantCustomDictItemApi(detail.value.dictCode, {
        defaultLabel: customForm.defaultLabel.trim(),
        enabled: customForm.enabled,
        i18n: i18nPayload,
        itemCode: customForm.itemCode.trim(),
        sortOrder: customForm.sortOrder,
        tagColor: customForm.tagColor || null,
      });
      message.success('已新增租户独有项');
    } else {
      await updateTenantCustomDictItemApi(
        detail.value.dictCode,
        customForm.itemCode,
        {
          defaultLabel: customForm.defaultLabel.trim(),
          enabled: customForm.enabled,
          i18n: i18nPayload,
          sortOrder: customForm.sortOrder,
          tagColor: customForm.tagColor || null,
          version: customForm.version || undefined,
        },
      );
      message.success('已更新租户独有项');
    }
    customModalOpen.value = false;
    await loadTypes();
    await dictStore.reload();
  } finally {
    customSubmitting.value = false;
  }
}

onMounted(() => {
  void loadTypes();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader
      :badge="types.length ? `${types.length} 类` : undefined"
      subtitle="可覆写系统字典的显示文案与样式，或为业务字典扩展本机构独有选项；保存后立即在本会话生效"
      title="数据字典配置"
    >
      <template #actions>
        <Button :loading="typesLoading" @click="loadTypes">刷新</Button>
      </template>
    </KmpPageHeader>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- 左侧字典列表 -->
      <section
        class="flex flex-col overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] lg:col-span-4"
      >
        <div
          class="flex items-center justify-between border-b border-[var(--kmp-border-subtle)] px-4 py-3"
        >
          <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
            生效字典
          </h2>
          <span class="kmp-tabular text-xs text-[var(--kmp-text-muted)]">
            {{ filteredTypes.length }} 项
          </span>
        </div>

        <div class="p-3">
          <Input
            v-model:value="keyword"
            allow-clear
            class="mb-3"
            placeholder="搜索字典名称或编码"
          />
          <Empty
            v-if="filteredTypes.length === 0 && !typesLoading"
            description="无匹配字典"
          />
          <div v-else class="max-h-[640px] space-y-2 overflow-y-auto pr-1">
            <div
              v-for="item in filteredTypes"
              :key="item.dictCode"
              :class="[
                'cursor-pointer rounded-md border p-3 transition-colors',
                selectedDictCode === item.dictCode
                  ? 'border-[var(--kmp-primary)] bg-[var(--kmp-bg-active-row)]'
                  : 'border-[var(--kmp-border)] bg-[var(--kmp-bg-canvas)] hover:border-[var(--kmp-border-strong)] hover:bg-[var(--kmp-bg-hover)]',
              ]"
              @click="selectType(item.dictCode)"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="truncate font-medium">{{ item.name }}</div>
                  <div
                    class="kmp-tabular text-muted-foreground truncate font-mono text-xs"
                  >
                    {{ item.dictCode }}
                  </div>
                </div>
                <KmpStatusPill
                  :label="kindLabel(item.kind)"
                  :tone="item.kind === 'SYSTEM' ? 'info' : 'success'"
                />
              </div>
              <div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span class="kmp-tabular text-[var(--kmp-text-muted)]">
                  {{ item.itemCount }} 项
                </span>
                <KmpStatusPill
                  v-if="item.overrideCount > 0"
                  :label="`已覆写 ${item.overrideCount}`"
                  tone="warning"
                />
                <KmpStatusPill
                  v-if="item.customCount > 0"
                  :label="`自定义 ${item.customCount}`"
                  tone="info"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 右侧明细 -->
      <section
        class="flex flex-col overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] lg:col-span-8"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kmp-border-subtle)] px-4 py-3"
        >
          <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
            <template v-if="detail">
              {{ detail.name }}
              <span
                class="kmp-tabular ml-1 font-mono text-xs font-normal text-[var(--kmp-text-muted)]"
              >
                ({{ detail.dictCode }})
              </span>
            </template>
            <template v-else>请选择字典</template>
          </h2>
          <Space v-if="detail" wrap>
            <KmpStatusPill
              :label="
                detail.kind === 'SYSTEM'
                  ? `${kindLabel(detail.kind)}（仅可覆写显示文案与样式）`
                  : `${kindLabel(detail.kind)}（可覆写、停用或新增独有项）`
              "
              :tone="detail.kind === 'SYSTEM' ? 'info' : 'success'"
            />
            <Button
              v-if="canManage && detail.kind === 'BUSINESS'"
              size="small"
              type="primary"
              @click="openCreateCustomModal"
            >
              新增租户项
            </Button>
          </Space>
        </div>

        <div class="p-4">
          <Spin :spinning="detailLoading">
            <Empty v-if="!detail" description="请从左侧选择一个字典" />
            <Table
              v-else
              class="kmp-table"
              :columns="columns"
              :data-source="detail.items"
              :pagination="false"
              :scroll="{ x: 860 }"
              row-key="itemCode"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'itemCode'">
                  <span class="kmp-tabular font-mono text-xs">
                    {{ record.itemCode }}
                  </span>
                </template>
                <template v-else-if="column.key === 'source'">
                  <KmpStatusPill
                    :label="
                      record.source === 'OVERRIDE'
                        ? '已覆写'
                        : record.source === 'CUSTOM'
                          ? '租户自定义'
                          : '平台默认'
                    "
                    :tone="
                      record.source === 'OVERRIDE'
                        ? 'warning'
                        : record.source === 'CUSTOM'
                          ? 'info'
                          : 'neutral'
                    "
                  />
                </template>
                <template v-else-if="column.key === 'effective'">
                  <div class="font-medium">
                    {{ record.effective.defaultLabel }}
                  </div>
                  <div class="mt-1 flex flex-wrap gap-1">
                    <Tag
                      v-for="loc in supportedLocales"
                      :key="loc"
                      class="text-xs"
                    >
                      {{ loc }}: {{ record.effective.i18n?.[loc] || '—' }}
                    </Tag>
                  </div>
                  <div
                    v-if="record.source === 'OVERRIDE' && record.platformBaseline"
                    class="text-muted-foreground mt-1 text-xs"
                  >
                    平台基线：{{ record.platformBaseline.defaultLabel }}
                  </div>
                </template>
                <template v-else-if="column.key === 'tagColor'">
                  <Tag
                    v-if="record.effective.tagColor"
                    :color="record.effective.tagColor"
                  >
                    {{ record.effective.defaultLabel }}
                  </Tag>
                  <span v-else class="text-muted-foreground text-xs">纯文本</span>
                </template>
                <template v-else-if="column.key === 'sortOrder'">
                  <span class="kmp-tabular">
                    {{ record.effective.sortOrder }}
                  </span>
                </template>
                <template v-else-if="column.key === 'enabled'">
                  <KmpStatusPill
                    :label="record.effective.enabled ? '启用' : '停用'"
                    :tone="record.effective.enabled ? 'success' : 'neutral'"
                  />
                </template>
                <template v-else-if="column.key === 'actions'">
                  <Space v-if="canManage" :size="4">
                    <Button
                      v-if="record.source === 'CUSTOM'"
                      size="small"
                      type="link"
                      @click="
                        openEditCustomModal(record as TenantManagedDictItem)
                      "
                    >
                      编辑
                    </Button>
                    <Button
                      v-else
                      size="small"
                      type="link"
                      @click="openOverrideModal(record as TenantManagedDictItem)"
                    >
                      覆写
                    </Button>
                    <Popconfirm
                      v-if="record.source === 'OVERRIDE'"
                      title="确认撤销本租户覆写并恢复平台默认？"
                      @confirm="handleRestore(record.itemCode)"
                    >
                      <Button danger size="small" type="link">恢复默认</Button>
                    </Popconfirm>
                  </Space>
                </template>
              </template>
            </Table>
          </Spin>
        </div>
      </section>
    </div>

    <!-- 覆写平台基线弹窗 -->
    <Modal
      v-model:open="overrideModalOpen"
      :confirm-loading="overrideSubmitting"
      :title="`覆写字典项：${overrideForm.itemCode}`"
      @ok="submitOverride"
    >
      <Form layout="vertical">
        <FormItem label="默认文案">
          <Input v-model:value="overrideForm.defaultLabel" />
        </FormItem>
        <FormItem
          v-for="loc in supportedLocales"
          :key="loc"
          :label="`多语言翻译（${loc}）`"
        >
          <Input v-model:value="overrideForm.i18n[loc]" />
        </FormItem>
        <div class="grid grid-cols-2 gap-3">
          <FormItem label="排序">
            <InputNumber v-model:value="overrideForm.sortOrder" class="w-full" />
          </FormItem>
          <FormItem label="标签样式">
            <Select
              v-model:value="overrideForm.tagColor"
              :options="TAG_COLOR_OPTIONS"
            />
          </FormItem>
        </div>
        <FormItem
          v-if="detail?.kind === 'BUSINESS'"
          label="是否启用（停用后历史记录仍可正常翻译）"
        >
          <Switch v-model:checked="overrideForm.enabled" />
        </FormItem>
      </Form>
    </Modal>

    <!-- 新增/编辑租户自定义项弹窗 -->
    <Modal
      v-model:open="customModalOpen"
      :confirm-loading="customSubmitting"
      :title="customModalMode === 'create' ? '新增租户独有项' : '编辑租户独有项'"
      @ok="submitCustom"
    >
      <Form layout="vertical">
        <FormItem label="编码（itemCode）" required>
          <Input
            v-model:value="customForm.itemCode"
            :disabled="customModalMode === 'edit'"
            placeholder="例如 COMMUNITY_PARTNER"
          />
        </FormItem>
        <FormItem label="默认文案" required>
          <Input v-model:value="customForm.defaultLabel" />
        </FormItem>
        <FormItem
          v-for="loc in supportedLocales"
          :key="loc"
          :label="`多语言翻译（${loc}）`"
        >
          <Input v-model:value="customForm.i18n[loc]" />
        </FormItem>
        <div class="grid grid-cols-2 gap-3">
          <FormItem label="排序">
            <InputNumber v-model:value="customForm.sortOrder" class="w-full" />
          </FormItem>
          <FormItem label="标签样式">
            <Select
              v-model:value="customForm.tagColor"
              :options="TAG_COLOR_OPTIONS"
            />
          </FormItem>
        </div>
        <FormItem label="是否启用">
          <Switch v-model:checked="customForm.enabled" />
        </FormItem>
      </Form>
    </Modal>
  </div>
</template>
