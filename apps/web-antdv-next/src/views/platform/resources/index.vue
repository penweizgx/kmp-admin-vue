<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { PermissionResource } from '#/api/permission-utils';

import type { KmpStatusTone } from '#/ui2/components';

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import {
  Button,
  Descriptions,
  DescriptionsItem,
  Empty,
  message,
  Popconfirm,
  Space,
  Spin,
  Table,
} from 'antdv-next';
import dayjs from 'dayjs';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import {
  deletePermissionResourceApi,
  getPermissionResourceApi,
  getPermissionResourcesApi,
} from '#/api/permission';
import { buildResourceTree, findAncestorChain } from '#/api/permission-utils';

import ResourceForm from './components/resource-form.vue';

defineOptions({ name: 'PlatformResourcesPage' });

const resources = ref<PermissionResource[]>([]);
const treeData = ref<PermissionResource[]>([]);
const loading = ref(false);
const loadError = ref(false);
const expandedKeys = ref<string[]>([]);

const selectedCode = ref<null | string>(null);
const resourcePanel = ref<HTMLElement>();

/** 详情和删除守卫要拿到子节点，所以从组树后的数据里找，而不是扁平清单 */
function findTreeResource(
  list: PermissionResource[],
  code: null | string,
): PermissionResource | undefined {
  if (!code) return undefined;
  for (const item of list) {
    if (item.code === code) return item;
    const child = findTreeResource(item.children ?? [], code);
    if (child) return child;
  }
  return undefined;
}

const selectedResource = computed(() =>
  findTreeResource(treeData.value, selectedCode.value),
);
const detail = ref<Awaited<ReturnType<typeof getPermissionResourceApi>> | null>(
  null,
);
const detailLoading = ref(false);
const detailError = ref(false);
let detailRequestId = 0;

/** 右侧面板既是详情区，也是新建/编辑表单区，避免再用弹窗打断上下文 */
const rightMode = ref<'create' | 'detail' | 'edit'>('detail');
const formResource = ref<Partial<PermissionResource>>({});
const showForm = computed(() => rightMode.value !== 'detail');
const formMode = computed(() =>
  rightMode.value === 'edit' ? ('edit' as const) : ('create' as const),
);
const formTitle = computed(() =>
  rightMode.value === 'edit'
    ? $t('page.permission.editTitle')
    : $t('page.permission.createTitle'),
);

/**
 * Table 把空数组也当作“有子级结构”，可能渲染展开图标占位；
 * 这里把空子级与按钮级节点归一成真正叶子节点。
 */
const tableDataSource = computed(() => {
  const normalize = (resource: PermissionResource): PermissionResource => {
    const children =
      resource.type === 'BUTTON' ? [] : (resource.children ?? []);
    return {
      ...resource,
      children:
        children.length > 0
          ? children.map((child) => normalize(child))
          : undefined,
    };
  };
  return treeData.value.map(normalize);
});

const tableExpandable = computed(() => ({
  // `children: []` 在 antdv Table 里仍会显示展开图标；这里只给“有子级”的节点渲染
  rowExpandable: (resource: PermissionResource) =>
    resource.type !== 'BUTTON' && (resource.children?.length ?? 0) > 0,
}));

const tableColumns = computed<TableColumnsType<PermissionResource>>(() => [
  {
    dataIndex: 'name',
    key: 'name',
    title: $t('page.permission.tree'),
  },
  {
    dataIndex: 'type',
    key: 'type',
    width: 88,
    title: $t('page.permission.field.type'),
  },
  {
    dataIndex: 'code',
    key: 'code',
    title: $t('page.permission.field.code'),
  },
]);

/**
 * 扁平清单 → 树
 *
 * 后端清单按 `sort`、`code` 排序，但需要前端按 `parentCode` 自行组树
 * （`kmp3/docs/API.md` §5.7）。
 */
async function loadResources(preferredCode?: null | string) {
  loading.value = true;
  loadError.value = false;
  try {
    const list = await getPermissionResourcesApi();
    resources.value = list;
    treeData.value = buildResourceTree(list);

    // 刷新后尽量保留用户展开的节点；新出现的根目录仍默认展开
    const previousExpanded = new Set(expandedKeys.value);
    expandedKeys.value = [
      ...new Set([
        ...treeData.value.map((item) => item.code),
        ...treeData.value
          .map((item) => item.code)
          .filter((code) => previousExpanded.has(code)),
      ]),
    ];

    const nextCode =
      preferredCode && list.some((item) => item.code === preferredCode)
        ? preferredCode
        : null;
    if (nextCode) {
      await selectResource(nextCode);
    } else {
      clearSelection();
    }
  } catch {
    // 统一请求拦截器已经给出错误提示；这里只负责让页面可重试，不白屏
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

function resetDetail() {
  detailRequestId += 1;
  detail.value = null;
  detailError.value = false;
  detailLoading.value = false;
}

function clearSelection() {
  selectedCode.value = null;
  resetDetail();
  rightMode.value = 'detail';
}

async function selectResource(code: string) {
  resetDetail();
  const requestId = detailRequestId;
  selectedCode.value = code;
  rightMode.value = 'detail';

  // 选中节点时自动展开祖先链，避免用户从详情跳到父节点时树不可见
  expandedKeys.value = [
    ...new Set([
      ...expandedKeys.value,
      ...findAncestorChain(resources.value, code),
    ]),
  ];

  detailLoading.value = true;
  const result = await getPermissionResourceApi(code).catch(() => null);
  if (requestId !== detailRequestId) return;

  detail.value = result;
  detailError.value = result === null;
  detailLoading.value = false;
}

function focusResourcePanel() {
  void nextTick(() => resourcePanel.value?.focus());
}

function inspectResource(code: string) {
  void selectResource(code);
  focusResourcePanel();
}

function openCreateRoot() {
  resetDetail();
  formResource.value = { parentCode: null, type: 'DIRECTORY' };
  rightMode.value = 'create';
  focusResourcePanel();
}

function openCreateChildFor(resource?: PermissionResource) {
  if (!resource) return;

  resetDetail();
  // 目录与菜单都可以新建子菜单；进入表单后也能把类型切为按钮
  formResource.value = { parentCode: resource.code, type: 'MENU' };
  selectedCode.value = resource.code;
  rightMode.value = 'create';
}

function openCreateChild() {
  openCreateChildFor(selectedResource.value);
}

function openEditFor(resource?: PermissionResource) {
  if (!resource) return;

  resetDetail();
  // 编辑用全量替换，必须从当前行回填全部字段，避免保存时误清空
  formResource.value = { ...resource };
  selectedCode.value = resource.code;
  rightMode.value = 'edit';
}

function openEdit() {
  openEditFor(selectedResource.value);
}

function cancelForm() {
  if (selectedCode.value) {
    void selectResource(selectedCode.value);
  } else {
    rightMode.value = 'detail';
  }
}

async function handleFormSuccess(code: string) {
  // 创建/更新成功后回到右侧详情，并让树表和详情一起刷新
  rightMode.value = 'detail';
  await loadResources(code);
}

async function deleteSelected() {
  await deleteResource(selectedResource.value);
}

async function deleteResource(resource?: PermissionResource) {
  if (!resource) return;

  // 后端 `10019` 会兜底，但前端能直接看到子节点时不需要多发一次注定失败的请求
  if ((resource.children?.length ?? 0) > 0) {
    message.warning($t('page.permission.deleteHasChildren'));
    return;
  }

  const parentCode = resource.parentCode;
  try {
    await deletePermissionResourceApi(resource.code);
  } catch {
    // 统一拦截器已提示 `10018` / `10019` 等错误；这里只阻止继续刷新
    return;
  }

  // 软删成功后选中父节点；根节点删除后清空选择
  await loadResources(parentCode);
}

function guardDelete() {
  const resource = selectedResource.value;
  if (resource?.children?.length) {
    // Popconfirm 只在无子节点时渲染，这里是防御分支
    message.warning($t('page.permission.deleteHasChildren'));
  }
}

function formatDateTime(value?: string) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—';
}

function tableRow(resource: PermissionResource) {
  return {
    class: [
      'cursor-pointer',
      resource.code === selectedCode.value ? 'kmp-row-selected' : '',
    ],
    onClick: (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button')) {
        return;
      }
      inspectResource(resource.code);
    },
  };
}

function typeTone(type: PermissionResource['type']): KmpStatusTone {
  const tones = {
    BUTTON: 'warning',
    DIRECTORY: 'info',
    MENU: 'success',
  } as const;
  return tones[type];
}

onMounted(() => {
  void loadResources();
});

onBeforeUnmount(() => {
  detailRequestId += 1;
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader
      :badge="resources.length ? `${resources.length}` : undefined"
      :title="$t('page.platform.resources')"
    >
      <template #actions>
        <Space wrap>
          <Button
            :loading="loading"
            @click="loadResources(selectedCode)"
          >
            {{ $t('page.permission.refresh') }}
          </Button>
          <Button type="primary" @click="openCreateRoot">
            {{ $t('page.permission.createRoot') }}
          </Button>
        </Space>
      </template>
    </KmpPageHeader>

    <div
      class="grid items-start gap-4"
      :class="{
        'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]':
          treeData.length > 0 || showForm,
      }"
    >
      <div
        class="min-w-0 overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)]"
      >
        <div class="min-h-0 flex-1 overflow-auto p-3">
          <Spin :spinning="loading">
            <div v-if="loadError" class="py-10 text-center">
              <Empty
                :classes="{ description: 'text-muted-foreground' }"
                :description="$t('page.permission.loadFailed')"
              />
              <Button class="mt-2" @click="loadResources(selectedCode)">
                {{ $t('page.permission.retry') }}
              </Button>
            </div>

            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              v-else-if="treeData.length === 0"
              :description="$t('page.permission.empty')"
            />

            <Table
              v-else
              v-model:expanded-row-keys="expandedKeys"
              class="kmp-table"
              :columns="tableColumns"
              :data-source="tableDataSource"
              :expandable="tableExpandable"
              :on-row="tableRow"
              :pagination="false"
              :scroll="{ x: 440 }"
              :show-header="true"
              row-key="code"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'name'">
                  <Button
                    :aria-pressed="record.code === selectedCode"
                    size="small"
                    type="link"
                    @click.stop="inspectResource(record.code)"
                  >
                    {{ record.name }}
                  </Button>
                </template>
                <template v-else-if="column.key === 'type'">
                  <KmpStatusPill
                    :label="$t(`page.permission.type.${record.type}`)"
                    :tone="typeTone(record.type)"
                  />
                </template>
                <template v-else-if="column.key === 'code'">
                  <span class="kmp-tabular font-mono text-xs">
                    {{ record.code }}
                  </span>
                </template>
              </template>
            </Table>
          </Spin>
        </div>
      </div>

      <section
        v-if="treeData.length > 0 || showForm"
        ref="resourcePanel"
        class="kmp-focus-ring min-w-0 scroll-mt-4 rounded-lg"
        tabindex="-1"
        :aria-label="$t('page.permission.resourceDetail')"
      >
        <div
          v-if="showForm"
          class="overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)]"
        >
          <div
            class="flex items-center justify-between border-b border-[var(--kmp-border-subtle)] px-4 py-3"
          >
            <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
              {{ formTitle }}
            </h2>
          </div>
          <div class="p-4">
            <ResourceForm
              :key="`${formMode}-${formResource.code ?? ''}-${formResource.parentCode ?? 'root'}`"
              :mode="formMode"
              :resource="formResource"
              :resources="resources"
              @cancel="cancelForm"
              @success="handleFormSuccess"
            />
          </div>
        </div>

        <div
          v-else-if="!selectedResource"
          class="overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)]"
        >
          <div
            class="flex items-center justify-between border-b border-[var(--kmp-border-subtle)] px-4 py-3"
          >
            <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
              {{ $t('page.permission.resourceDetail') }}
            </h2>
          </div>
          <div class="p-6">
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              :description="$t('page.permission.emptyTip')"
            />
          </div>
        </div>

        <div
          v-else
          class="overflow-hidden rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)]"
        >
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kmp-border-subtle)] px-4 py-3"
          >
            <h2 class="m-0 text-sm font-semibold text-[var(--kmp-text-primary)]">
              {{ selectedResource.name }}
            </h2>
            <Space wrap>
              <Button
                v-if="selectedResource.type !== 'BUTTON'"
                size="small"
                type="primary"
                @click="openCreateChild"
              >
                {{ $t('page.permission.createChild') }}
              </Button>
              <Button size="small" @click="openEdit">
                {{ $t('page.permission.edit') }}
              </Button>
              <Popconfirm
                v-if="!selectedResource.children?.length"
                :cancel-text="$t('common.cancel')"
                :ok-text="$t('common.confirm')"
                :title="
                  $t('page.permission.deleteConfirm', {
                    name: selectedResource.name,
                  })
                "
                @confirm="deleteSelected"
              >
                <Button danger size="small">
                  {{ $t('page.permission.delete') }}
                </Button>
              </Popconfirm>
              <Button v-else danger size="small" @click="guardDelete">
                {{ $t('page.permission.delete') }}
              </Button>
            </Space>
          </div>

          <div class="p-4">
            <Spin :spinning="detailLoading">
              <Descriptions :column="1" bordered size="small">
                <DescriptionsItem :label="$t('page.permission.field.code')">
                  <code class="kmp-tabular">{{ selectedResource.code }}</code>
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.name')">
                  {{ selectedResource.name }}
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.type')">
                  <KmpStatusPill
                    :label="
                      $t(`page.permission.type.${selectedResource.type}`)
                    "
                    :tone="typeTone(selectedResource.type)"
                  />
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.tier')">
                  {{ selectedResource.tier }}
                </DescriptionsItem>
                <DescriptionsItem
                  :label="$t('page.permission.field.registeredAt')"
                >
                  <span class="kmp-tabular">
                    {{ formatDateTime(detail?.registeredAt) }}
                  </span>
                  <Button
                    v-if="detailError"
                    class="ml-2"
                    size="small"
                    @click="selectResource(selectedResource.code)"
                  >
                    {{ $t('page.permission.retry') }}
                  </Button>
                </DescriptionsItem>
                <DescriptionsItem
                  :label="$t('page.permission.field.parentCode')"
                >
                  <Button
                    v-if="selectedResource.parentCode"
                    size="small"
                    type="link"
                    @click="selectResource(selectedResource.parentCode)"
                  >
                    <span class="kmp-tabular font-mono">
                      {{ selectedResource.parentCode }}
                    </span>
                  </Button>
                  <span v-else>—</span>
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.icon')">
                  <code v-if="selectedResource.icon">
                    {{ selectedResource.icon }}
                  </code>
                  <span v-else>—</span>
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.visible')">
                  <KmpStatusPill
                    :label="selectedResource.visible ? '显示' : '隐藏'"
                    :tone="selectedResource.visible ? 'success' : 'neutral'"
                  />
                </DescriptionsItem>
                <DescriptionsItem :label="$t('page.permission.field.sort')">
                  <span class="kmp-tabular">{{ selectedResource.sort }}</span>
                </DescriptionsItem>

                <template v-if="selectedResource.type === 'MENU'">
                  <DescriptionsItem :label="$t('page.permission.field.route')">
                    <code>{{ selectedResource.route || '—' }}</code>
                  </DescriptionsItem>
                  <DescriptionsItem
                    :label="$t('page.permission.field.component')"
                  >
                    <code>{{ selectedResource.component || '—' }}</code>
                  </DescriptionsItem>
                </template>

                <DescriptionsItem
                  v-if="selectedResource.type !== 'DIRECTORY'"
                  :label="$t('page.permission.field.permissionCode')"
                >
                  <code v-if="selectedResource.permissionCode">
                    {{ selectedResource.permissionCode }}
                  </code>
                  <span v-else>—</span>
                </DescriptionsItem>
              </Descriptions>

              <div class="mt-4">
                <h3 class="mb-2 text-sm font-medium">
                  {{ $t('page.permission.field.children') }}
                </h3>
                <div
                  v-if="!selectedResource.children?.length"
                  class="text-muted-foreground text-xs"
                >
                  {{ $t('page.permission.field.noChildren') }}
                </div>
                <ul v-else class="space-y-2">
                  <li
                    v-for="child in selectedResource.children"
                    :key="child.code"
                    class="flex items-center gap-2"
                  >
                    <Button
                      size="small"
                      type="link"
                      @click="selectResource(child.code)"
                    >
                      {{ child.name }}
                    </Button>
                    <KmpStatusPill
                      :label="$t(`page.permission.type.${child.type}`)"
                      :tone="typeTone(child.type)"
                    />
                  </li>
                </ul>
              </div>
            </Spin>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
