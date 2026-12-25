<script lang="ts" setup>
import type {
  DictKind,
  PlatformDictDetailView,
  PlatformDictItemRecord,
  PlatformDictTypeSummary,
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
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tag,
} from 'antdv-next';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import {
  createPlatformDictItemApi,
  createPlatformDictTypeApi,
  getPlatformDictDetailApi,
  listPlatformDictTypesApi,
  updatePlatformDictItemApi,
  updatePlatformDictTypeApi,
} from '#/api/dictionary';
import { useDictStore } from '#/store/dict';

const TAG_COLOR_OPTIONS = [
  { label: '无颜色（纯文本）', value: '' },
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
  accessStore.platformAccessCodes.includes('platform:dict:manage'),
);

const types = ref<PlatformDictTypeSummary[]>([]);
const typesLoading = ref(false);
const filterKind = ref<'' | DictKind>('');
const filterKeyword = ref('');

const selectedDictCode = ref<string>('');
const detail = ref<null | PlatformDictDetailView>(null);
const detailLoading = ref(false);

const supportedLocales = computed(
  () => detail.value?.supportedLocales ?? ['zh-CN', 'en-US', 'ja-JP'],
);

// 新建/编辑字典类型弹窗
const typeModalOpen = ref(false);
const typeModalMode = ref<'create' | 'edit'>('create');
const typeSubmitting = ref(false);
const typeForm = reactive({
  defaultName: '',
  description: '',
  dictCode: '',
  enabled: true,
  i18n: {} as Record<string, string>,
  kind: 'BUSINESS' as DictKind,
  version: '',
});

// 新建/编辑字典项弹窗
const itemModalOpen = ref(false);
const itemModalMode = ref<'create' | 'edit'>('create');
const itemSubmitting = ref(false);
const itemForm = reactive({
  defaultLabel: '',
  enabled: true,
  i18n: {} as Record<string, string>,
  itemCode: '',
  sortOrder: 10,
  tagColor: '',
  version: '',
});

const itemColumns = [
  { dataIndex: 'itemCode', key: 'itemCode', title: '编码', width: 170 },
  { dataIndex: 'defaultLabel', key: 'defaultLabel', title: '默认文案', width: 130 },
  { key: 'i18n', title: '多语言翻译' },
  { dataIndex: 'tagColor', key: 'tagColor', title: '标签样式', width: 120 },
  { dataIndex: 'sortOrder', key: 'sortOrder', title: '排序', width: 80 },
  { dataIndex: 'enabled', key: 'enabled', title: '状态', width: 90 },
  { key: 'actions', title: '操作', width: 100 },
];

async function loadTypes() {
  typesLoading.value = true;
  try {
    const list = await listPlatformDictTypesApi({
      keyword: filterKeyword.value.trim() || undefined,
      kind: filterKind.value || undefined,
    });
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
    detail.value = await getPlatformDictDetailApi(dictCode);
  } finally {
    detailLoading.value = false;
  }
}

function selectType(dictCode: string) {
  selectedDictCode.value = dictCode;
  void loadDetail(dictCode);
}

function openCreateTypeModal() {
  typeModalMode.value = 'create';
  typeForm.dictCode = '';
  typeForm.defaultName = '';
  typeForm.description = '';
  typeForm.enabled = true;
  typeForm.kind = 'BUSINESS';
  typeForm.version = '';
  typeForm.i18n = { 'en-US': '', 'ja-JP': '', 'zh-CN': '' };
  typeModalOpen.value = true;
}

function openEditTypeModal(row: PlatformDictTypeSummary) {
  typeModalMode.value = 'edit';
  typeForm.dictCode = row.dictCode;
  typeForm.defaultName = row.defaultName;
  typeForm.description = row.description ?? '';
  typeForm.enabled = row.enabled;
  typeForm.kind = row.kind;
  typeForm.version = row.version;
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) {
    map[loc] = row.i18n[loc]?.name ?? '';
  }
  typeForm.i18n = map;
  typeModalOpen.value = true;
}

async function submitType() {
  if (!typeForm.dictCode.trim() || !typeForm.defaultName.trim()) {
    message.warning('请填写字典编码与默认名称');
    return;
  }
  typeSubmitting.value = true;
  try {
    const i18nPayload: Record<string, { name: string }> = {};
    for (const [loc, val] of Object.entries(typeForm.i18n)) {
      if (val.trim()) i18nPayload[loc] = { name: val.trim() };
    }
    if (typeModalMode.value === 'create') {
      await createPlatformDictTypeApi({
        defaultName: typeForm.defaultName.trim(),
        description: typeForm.description.trim() || null,
        dictCode: typeForm.dictCode.trim(),
        i18n: i18nPayload,
      });
      message.success('已创建业务字典');
      selectedDictCode.value = typeForm.dictCode.trim();
    } else {
      await updatePlatformDictTypeApi(typeForm.dictCode, {
        defaultName: typeForm.defaultName.trim(),
        description: typeForm.description.trim() || null,
        enabled: typeForm.enabled,
        i18n: i18nPayload,
        version: typeForm.version || undefined,
      });
      message.success('已更新字典类型');
    }
    typeModalOpen.value = false;
    await loadTypes();
    await dictStore.reload();
  } finally {
    typeSubmitting.value = false;
  }
}

function openCreateItemModal() {
  itemModalMode.value = 'create';
  itemForm.itemCode = '';
  itemForm.defaultLabel = '';
  itemForm.sortOrder = (detail.value?.items.length ?? 0) * 10 + 10;
  itemForm.tagColor = '';
  itemForm.enabled = true;
  itemForm.version = '';
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) map[loc] = '';
  itemForm.i18n = map;
  itemModalOpen.value = true;
}

function openEditItemModal(row: PlatformDictItemRecord) {
  itemModalMode.value = 'edit';
  itemForm.itemCode = row.itemCode;
  itemForm.defaultLabel = row.defaultLabel;
  itemForm.sortOrder = row.sortOrder;
  itemForm.tagColor = row.tagColor ?? '';
  itemForm.enabled = row.enabled;
  itemForm.version = row.version;
  const map: Record<string, string> = {};
  for (const loc of supportedLocales.value) {
    map[loc] = row.i18n[loc] ?? '';
  }
  itemForm.i18n = map;
  itemModalOpen.value = true;
}

async function submitItem() {
  if (!detail.value) return;
  if (!itemForm.itemCode.trim() || !itemForm.defaultLabel.trim()) {
    message.warning('请填写字典项编码与默认文案');
    return;
  }
  itemSubmitting.value = true;
  try {
    const i18nPayload: Record<string, string> = {};
    for (const [loc, val] of Object.entries(itemForm.i18n)) {
      if (val.trim()) i18nPayload[loc] = val.trim();
    }
    if (itemModalMode.value === 'create') {
      await createPlatformDictItemApi(detail.value.dictCode, {
        defaultLabel: itemForm.defaultLabel.trim(),
        enabled: itemForm.enabled,
        i18n: i18nPayload,
        itemCode: itemForm.itemCode.trim(),
        sortOrder: itemForm.sortOrder,
        tagColor: itemForm.tagColor || null,
      });
      message.success('已新增基线字典项');
    } else {
      await updatePlatformDictItemApi(
        detail.value.dictCode,
        itemForm.itemCode,
        {
          defaultLabel: itemForm.defaultLabel.trim(),
          enabled: detail.value.kind === 'SYSTEM' ? true : itemForm.enabled,
          i18n: i18nPayload,
          sortOrder: itemForm.sortOrder,
          tagColor: itemForm.tagColor || null,
          version: itemForm.version || undefined,
        },
      );
      message.success('已保存字典项');
    }
    itemModalOpen.value = false;
    await loadTypes();
    await dictStore.reload();
  } finally {
    itemSubmitting.value = false;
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
      subtitle="维护全平台系统锁定字典（SYSTEM）与业务可配置字典（BUSINESS）的多语言基线与展示样式"
      title="平台数据字典基线"
    >
      <template #actions>
        <Space wrap>
          <Button :loading="typesLoading" @click="loadTypes">刷新</Button>
          <Button
            v-if="canManage"
            type="primary"
            @click="openCreateTypeModal"
          >
            新建业务字典
          </Button>
        </Space>
      </template>
    </KmpPageHeader>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- 左侧字典类型清单 -->
      <section
        class="flex flex-col overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] lg:col-span-4"
      >
        <div
          class="flex items-center justify-between border-b border-[var(--kmp-border-subtle)] px-4 py-3"
        >
          <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
            字典类型
          </h2>
          <span class="kmp-tabular text-xs text-[var(--kmp-text-muted)]">
            {{ types.length }} 项
          </span>
        </div>

        <div class="p-3">
          <div class="mb-3 flex gap-2">
            <Select
              v-model:value="filterKind"
              :options="[
                { label: '全部类型', value: '' },
                { label: kindLabel('SYSTEM'), value: 'SYSTEM' },
                { label: kindLabel('BUSINESS'), value: 'BUSINESS' },
              ]"
              class="w-32"
              @change="loadTypes"
            />
            <Input
              v-model:value="filterKeyword"
              allow-clear
              placeholder="搜索编码或名称"
              @press-enter="loadTypes"
            />
          </div>

          <div
            v-if="types.length === 0 && !typesLoading"
            class="py-8 text-center"
          >
            <Empty description="暂无字典类型" />
          </div>
          <div v-else class="max-h-[640px] space-y-2 overflow-y-auto pr-1">
            <div
              v-for="item in types"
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
                  <div class="truncate font-medium">{{ item.defaultName }}</div>
                  <div
                    class="kmp-tabular text-muted-foreground truncate font-mono text-xs"
                  >
                    {{ item.dictCode }}
                  </div>
                </div>
                <Space :size="4">
                  <KmpStatusPill
                    :label="kindLabel(item.kind)"
                    :tone="item.kind === 'SYSTEM' ? 'info' : 'success'"
                  />
                  <span
                    class="kmp-tabular text-xs text-[var(--kmp-text-muted)]"
                  >
                    {{ item.itemCount }} 项
                  </span>
                </Space>
              </div>
              <div class="mt-2 flex items-center justify-between text-xs">
                <span class="text-muted-foreground truncate">
                  {{ item.description || '—' }}
                </span>
                <Button
                  v-if="canManage"
                  size="small"
                  type="link"
                  @click.stop="openEditTypeModal(item)"
                >
                  编辑
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 右侧字典项基线 -->
      <section
        class="flex flex-col overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] lg:col-span-8"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kmp-border-subtle)] px-4 py-3"
        >
          <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
            <template v-if="detail">
              {{ detail.defaultName }}
              <span
                class="kmp-tabular ml-1 font-mono text-xs font-normal text-[var(--kmp-text-muted)]"
              >
                ({{ detail.dictCode }})
              </span>
            </template>
            <template v-else>请选择字典类型</template>
          </h2>
          <Space v-if="detail" wrap>
            <KmpStatusPill
              :label="
                detail.kind === 'SYSTEM'
                  ? `${kindLabel(detail.kind)}（不可增删改码）`
                  : `${kindLabel(detail.kind)}（可自由配置）`
              "
              :tone="detail.kind === 'SYSTEM' ? 'info' : 'success'"
            />
            <Button
              v-if="canManage && detail.kind === 'BUSINESS'"
              size="small"
              type="primary"
              @click="openCreateItemModal"
            >
              新增基线项
            </Button>
          </Space>
        </div>

        <div class="p-4">
          <Spin :spinning="detailLoading">
            <Empty v-if="!detail" description="请从左侧选择一个字典类型" />
            <Table
              v-else
              class="kmp-table"
              :columns="itemColumns"
              :data-source="detail.items"
              :pagination="false"
              :scroll="{ x: 820 }"
              row-key="itemCode"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'itemCode'">
                  <span class="kmp-tabular font-mono text-xs">
                    {{ record.itemCode }}
                  </span>
                </template>
                <template v-else-if="column.key === 'i18n'">
                  <div class="flex flex-wrap gap-1">
                    <Tag
                      v-for="loc in supportedLocales"
                      :key="loc"
                      class="text-xs"
                    >
                      {{ loc }}: {{ record.i18n?.[loc] || '—' }}
                    </Tag>
                  </div>
                </template>
                <template v-else-if="column.key === 'tagColor'">
                  <Tag v-if="record.tagColor" :color="record.tagColor">
                    {{ record.defaultLabel }}
                  </Tag>
                  <span v-else class="text-muted-foreground text-xs">纯文本</span>
                </template>
                <template v-else-if="column.key === 'sortOrder'">
                  <span class="kmp-tabular">{{ record.sortOrder }}</span>
                </template>
                <template v-else-if="column.key === 'enabled'">
                  <KmpStatusPill
                    :label="record.enabled ? '启用' : '停用'"
                    :tone="record.enabled ? 'success' : 'neutral'"
                  />
                </template>
                <template v-else-if="column.key === 'actions'">
                  <Button
                    v-if="canManage"
                    size="small"
                    type="link"
                    @click="openEditItemModal(record as PlatformDictItemRecord)"
                  >
                    编辑
                  </Button>
                </template>
              </template>
            </Table>
          </Spin>
        </div>
      </section>
    </div>

    <!-- 新建/编辑字典类型弹窗 -->
    <Modal
      v-model:open="typeModalOpen"
      :confirm-loading="typeSubmitting"
      :title="typeModalMode === 'create' ? '新建业务字典' : '编辑字典类型'"
      @ok="submitType"
    >
      <Form layout="vertical">
        <FormItem label="字典编码（小写下划线）" required>
          <Input
            v-model:value="typeForm.dictCode"
            :disabled="typeModalMode === 'edit'"
            placeholder="例如 admission_channel"
          />
        </FormItem>
        <FormItem label="默认名称" required>
          <Input v-model:value="typeForm.defaultName" placeholder="例如 招生渠道" />
        </FormItem>
        <FormItem label="说明">
          <Input v-model:value="typeForm.description" />
        </FormItem>
        <FormItem
          v-for="loc in supportedLocales"
          :key="loc"
          :label="`名称翻译（${loc}）`"
        >
          <Input v-model:value="typeForm.i18n[loc]" />
        </FormItem>
        <FormItem
          v-if="typeModalMode === 'edit' && typeForm.kind === 'BUSINESS'"
          label="是否启用"
        >
          <Switch v-model:checked="typeForm.enabled" />
        </FormItem>
      </Form>
    </Modal>

    <!-- 新建/编辑字典项弹窗 -->
    <Modal
      v-model:open="itemModalOpen"
      :confirm-loading="itemSubmitting"
      :title="itemModalMode === 'create' ? '新增基线字典项' : '编辑基线字典项'"
      @ok="submitItem"
    >
      <Form layout="vertical">
        <FormItem label="字典项编码（itemCode）" required>
          <Input
            v-model:value="itemForm.itemCode"
            :disabled="itemModalMode === 'edit'"
            placeholder="例如 WECHAT"
          />
        </FormItem>
        <FormItem label="默认文案（兜底）" required>
          <Input v-model:value="itemForm.defaultLabel" />
        </FormItem>
        <FormItem
          v-for="loc in supportedLocales"
          :key="loc"
          :label="`多语言翻译（${loc}）`"
        >
          <Input v-model:value="itemForm.i18n[loc]" />
        </FormItem>
        <div class="grid grid-cols-2 gap-3">
          <FormItem label="排序（升序）">
            <InputNumber v-model:value="itemForm.sortOrder" class="w-full" />
          </FormItem>
          <FormItem label="标签样式">
            <Select
              v-model:value="itemForm.tagColor"
              :options="TAG_COLOR_OPTIONS"
            />
          </FormItem>
        </div>
        <FormItem
          v-if="detail?.kind === 'BUSINESS'"
          label="是否启用（停用后历史记录仍可正常翻译展示）"
        >
          <Switch v-model:checked="itemForm.enabled" />
        </FormItem>
      </Form>
    </Modal>
  </div>
</template>
