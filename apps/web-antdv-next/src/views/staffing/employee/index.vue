<script lang="ts" setup>
import type { TableColumnsType } from 'antdv-next';

import type { EmployeeStatus, EmployeeView } from '#/api/employee';
import type {
  EmployeeSortDirection,
  EmployeeSortField,
} from '#/api/employee-utils';

import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Pagination,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { listEmployeesApi } from '#/api/employee';
import {
  EMPLOYEE_KEYWORD_MAX_LENGTH,
  EMPLOYEE_LIST_PAGE_SIZE,
  EMPLOYEE_PAGE_SIZE_MAX,
  isEmployeeSortField,
  normalizeEmployeeKeyword,
  normalizeEmployeePageSize,
} from '#/api/employee-utils';
import { DictSelect, DictTag } from '#/components/dict';
import {
  evaluateEmployeeActions,
  formatDepartments,
  openTeachingCount,
  resolveEmployeeStatusLabel,
} from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';
import {
  createDebouncedRunner,
  createLatestRequestGate,
} from '#/utils/async-request';

import DepartmentModal from './components/department-modal.vue';
import ProfileDrawer from './components/profile-drawer.vue';
import { useActivatedRefresh } from './composables/useActivatedRefresh';
import { loadEmployeeListPage } from './utils/list-request';

/** 员工列表使用服务端分页和检索；请求序号保护所有状态写回。契约见 docs/contracts/staffing.md。 */
defineOptions({ name: 'EmployeeListPage' });

const router = useRouter();
const currentCampus = useCampusStore();
const access = useEmployeeAccess();

/** 当前页的员工（**服务端那一页**，不是全量）。 */
const employees = ref<EmployeeView[]>([]);
const loading = ref(false);
const loadFailed = ref(false);

/** 服务端筛选（端点支持的参数）。 */
const filters = ref<{
  activeTeacherOnly: boolean;
  status: '' | EmployeeStatus;
}>({
  activeTeacherOnly: false,
  status: '',
});
/**
 * 关键字（**服务端检索**：姓名 ∨ 完整手机号 ∨ 工号）。
 *
 * 存的是**输入框里的原样文本**（不预归一）：下发时由 `toEmployeePageParams` 统一 `trim`
 * 并决定要不要下发，页面再额外归一次就会有两份"看起来一样的关键字"。
 */
const keyword = ref('');

/** 分页状态：三者都真发给后端。 */
const page = ref(1);
const pageSize = ref(EMPLOYEE_LIST_PAGE_SIZE);
/** 排序：`null` = 后端缺省 `id,asc`（前端仍显式下发同值，见 `toEmployeePageParams`）。 */
const sortField = ref<EmployeeSortField | null>(null);
const sortDirection = ref<EmployeeSortDirection>('asc');
/**
 * 响应里的 `total` 是**字符串**（平台把 `Long` 一律序列化成字符串）；
 * 这里存的是 `readEmployeePageShell` 折算出来的**数字**，只喂分页控件与"筛选后共 N 人"文案。
 */
const total = ref(0);
const totalPages = ref(0);

const createOpen = ref(false);
const profileTarget = ref<EmployeeView | null>(null);
const departmentTarget = ref<EmployeeView | null>(null);

/** 分页控件可选的每页条数（上限 200 是后端硬约束，越界 ⇒ `90001`）。 */
const pageSizeOptions = computed(() =>
  [10, 20, 50, 100].filter((size) => size <= EMPLOYEE_PAGE_SIZE_MAX),
);

function sortOrderOf(field: EmployeeSortField): 'ascend' | 'descend' | null {
  if (sortField.value !== field) return null;
  return sortDirection.value === 'desc' ? 'descend' : 'ascend';
}

const columns = computed<TableColumnsType<EmployeeView>>(() => [
  {
    dataIndex: 'name',
    key: 'name',
    // `dataIndex` 必须**就是**后端白名单字段名：antd 的 `sorter.field` 取的是 `dataIndex`
    sorter: true,
    sortOrder: sortOrderOf('name'),
    title: $t('page.staffing.employee.column.name'),
  },
  {
    key: 'phone',
    title: $t('page.staffing.employee.column.phone'),
    width: 140,
  },
  {
    key: 'departments',
    title: $t('page.staffing.employee.column.departments'),
    width: 180,
  },
  {
    dataIndex: 'status',
    key: 'status',
    sorter: true,
    sortOrder: sortOrderOf('status'),
    title: $t('page.staffing.employee.column.status'),
    width: 100,
  },
  {
    key: 'teaching',
    title: $t('page.staffing.employee.column.teaching'),
    width: 110,
  },
  {
    key: 'account',
    title: $t('page.staffing.employee.column.account'),
    width: 120,
  },
  {
    key: 'actions',
    title: $t('page.staffing.employee.column.actions'),
    width: 260,
  },
]);

/** 当前排序项（`null` ⇒ 后端缺省 `id,asc`）。 */
function currentSortItem() {
  if (!sortField.value) return null;
  return { direction: sortDirection.value, field: sortField.value };
}

/**
 * 列表请求闸门：**只有最新一次请求能写状态**（机制与取舍见 `utils/list-request.ts`）。
 *
 * 它必须与**页面实例同寿**（而不是每次请求造一个）：`keepAlive` 命中时页面不重新挂载，
 * 闸门跟着实例一起保留——"改关键字"与"从详情返回补拉"两条路径发的请求因此共享同一个序号，
 * 互相可见、互相作废。每个请求各造一个闸门等于没有闸门。
 */
const listRequests = createLatestRequestGate();

/**
 * 关键字防抖（300ms）：停手才请求，且**页码回 1**。
 *
 * 页码回 1 与筛选 / 排序同一个理由：换了关键字，原页码没有意义（第 5 页在新关键字下很可能越界，
 * 后端对越界页只回空表）。刻意**不**在 `onDeactivated` 里取消：那会把用户"敲完就走"的关键字吞掉。
 */
const debouncedKeywordSearch = createDebouncedRunner(() => {
  page.value = 1;
  void loadList();
});

/**
 * 拉取当前页（**页面里唯一**触发列表请求的出口）。
 *
 * 全部时序规则都在 `loadEmployeeListPage` 里：开请求序号 → 取数（越界则夹回最后一页再取一次）
 * → **只有最新一次请求能走到下面三个回调**。三个回调以外**不许**写 `employees` / `total` /
 * `totalPages` / `page` / `loading`——写在外面就是绕过闸门，等于把竞态放回来。
 */
async function loadList(): Promise<void> {
  if (!access.canListEmployees.value) return;
  loading.value = true;
  loadFailed.value = false;
  await loadEmployeeListPage({
    // 参数映射（含 `keyword` 的 trim / 不下发、`page` `size` 夹紧、`sort` 白名单）在
    // `toEmployeePageParams` 里，页面只负责把界面状态交出去
    fetchPage: (query) => listEmployeesApi(query),
    gate: listRequests,
    hooks: {
      // 全局拦截器已提示过；这里只把页面切成"加载失败 + 重试"，不白屏。
      // 过期请求的失败**不会**走到这里（否则旧请求的失败会盖掉新请求的成功）。
      onError: () => {
        loadFailed.value = true;
        employees.value = [];
        total.value = 0;
        totalPages.value = 0;
      },
      onResult: (result, finalPage) => {
        employees.value = result.items;
        // ⚠️ 全仓**唯一**允许把 `total` 折算成数字的地方：`total` 是 `Long` ⇒ 字符串，
        // 折算后只用来喂分页控件与"筛选后共 N 人"文案；id 之类的字段永远不许 `Number()`。
        total.value = result.totalNumber;
        totalPages.value = result.totalPages;
        // 越界时这里是夹紧后的页码（浏览器地址栏没有页码，所以不必额外同步 URL）
        page.value = finalPage;
      },
      // 只有最新一次请求能收 loading：旧请求收掉会让转圈在新请求还在飞时就消失
      onSettled: () => {
        loading.value = false;
      },
    },
    query: {
      activeTeacherOnly: filters.value.activeTeacherOnly,
      keyword: keyword.value,
      page: page.value,
      size: pageSize.value,
      sort: currentSortItem(),
      status: filters.value.status,
      unitId: currentCampus.campusId,
    },
  });
}

/**
 * 首次进入拉一次；**从详情返回 / 切走再切回页签**时（keepAlive 命中，组件不重新挂载）
 * 补拉一次 —— 否则返回列表看到的是离开前那份快照。首次进入的 `onMounted` 与 `onActivated`
 * 双触发由 `useActivatedRefresh` 内部闸门挡住，本页**不要**再自己挂 `onMounted`。
 */
useActivatedRefresh(() => {
  void loadList();
});

// 权限清单是异步下发的：从"没有码"变成"有码"时补一次请求（缺码时接口层不发请求）
watch(
  () => access.canListEmployees.value,
  (allowed) => {
    if (allowed) {
      void loadList();
    } else {
      // 权限被收回 ⇒ 在途请求一律作废（开一个新号即可）：否则它们回来还会把列表写回来，
      // 而"没有读码却看见数据"正是门控要防的那件事。作废后没有新请求来收 loading，自己收。
      listRequests.begin();
      loading.value = false;
      employees.value = [];
      total.value = 0;
      totalPages.value = 0;
    }
  },
);

// 服务端筛选变化 ⇒ 回到第 1 页重新请求（停在原页会是一个越界页）
watch(
  () => [filters.value.status, filters.value.activeTeacherOnly],
  () => {
    page.value = 1;
    void loadList();
  },
);

/**
 * 关键字变化 ⇒ 防抖 300ms 后回第 1 页重新请求（**服务端检索**）。
 *
 * 归一后没变（例如只多打了个空格）就**什么都不做**：下发的参数逐字节相同，请求与回第 1 页
 * 都只是白费——用户的检索条件没变，就不该看到列表跳回第 1 页。
 */
watch(keyword, (next, previous) => {
  if (normalizeEmployeeKeyword(next) === normalizeEmployeeKeyword(previous)) {
    return;
  }
  listRequests.begin();
  debouncedKeywordSearch.schedule();
});

// 页面卸载（页签右键"刷新"会真的卸载）时：丢弃未触发的防抖，并作废在途请求
// （开一个新号即可）——组件都没了，不该再发请求，也不该再有响应往一个不存在的页面里写状态。
onBeforeUnmount(() => {
  debouncedKeywordSearch.cancel();
  listRequests.begin();
});

/** 表格排序变化：只有白名单字段会被采纳，其余一律丢弃（null ⇒ 后端缺省 `id,asc`）。 */
function handleTableChange(
  _pagination: unknown,
  _filters: unknown,
  sorter: unknown,
): void {
  const state = (Array.isArray(sorter) ? sorter[0] : sorter) as
    | null
    | undefined
    | { field?: unknown; order?: unknown };
  const order = state?.order;
  sortField.value =
    isEmployeeSortField(state?.field) &&
    (order === 'ascend' || order === 'descend')
      ? state.field
      : null;
  sortDirection.value = order === 'descend' ? 'desc' : 'asc';
  page.value = 1;
  void loadList();
}

/**
 * 翻页 / 改每页条数。
 *
 * `Pagination` 改 `size` 时会同时触发 `showSizeChange` 与 `change`（`@v-c/pagination`
 * 的 `changePageSize` 两个都发）⇒ **只挂 `@change` 一个出口**，避免一次操作发两次请求。
 */
function handlePageChange(nextPage: number, nextSize?: number): void {
  const size = normalizeEmployeePageSize(nextSize ?? pageSize.value);
  const sizeChanged = size !== pageSize.value;
  pageSize.value = size;
  // 改了每页条数就回第 1 页：否则第 5 页在新条数下可能已经越界
  page.value = sizeChanged ? 1 : Math.max(1, Math.trunc(nextPage));
  void loadList();
}

/** 关键字是否**真的生效**（`trim` 后非空才是下发过的条件；只打空格等于没筛）。 */
const keywordActive = computed(
  () => normalizeEmployeeKeyword(keyword.value) !== '',
);

/** 单位 / 状态 / 在任教师筛选是否生效（三者都是**服务端**筛选）。 */
const serverFilterActive = computed(
  () => filters.value.status !== '' || filters.value.activeTeacherOnly,
);

/** 空表文案要分清**三种成因**，别把"关键字没匹配上"说成"没有员工"： */
const emptyDescription = computed(() => {
  if (keywordActive.value) {
    return $t('page.staffing.employee.list.emptyKeyword');
  }
  return serverFilterActive.value
    ? $t('page.staffing.employee.list.emptyFiltered')
    : $t('page.staffing.employee.list.empty');
});

/** 行内四个操作的可用性：状态机 × 权限码（纯函数），**先权限后状态**。 */
function gatesOf(employee: EmployeeView) {
  return evaluateEmployeeActions(
    {
      accountId: employee.accountId,
      canPurgeDirectly: employee.canPurgeDirectly,
      resigned: employee.resigned,
      status: employee.status,
    },
    access.actionPermissions.value,
  );
}

function reasonOf(reason: null | string): string {
  if (!reason) return '';
  return $t(`page.staffing.employee.deny.${reason}`);
}

function openDetail(employee: EmployeeView) {
  void router.push(`/staffing/employee/${employee.employeeId}`);
}

function afterSaved() {
  void loadList();
}
</script>

<template>
  <div class="kmp-employee-list p-5">
    <KmpPageHeader :title="$t('page.staffing.employee.list.title')">
      <template #actions>
        <Button
          :disabled="!access.canListEmployees"
          :loading="loading"
          @click="loadList"
        >
          {{ $t('page.staffing.employee.common.refresh') }}
        </Button>
        <Tooltip
          :title="
            access.canCreateEmployee
              ? ''
              : $t('page.staffing.employee.form.noCreatePermission')
          "
        >
          <Button
            :disabled="!access.canCreateEmployee"
            type="primary"
            @click="createOpen = true"
          >
            {{ $t('page.staffing.employee.list.create') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发请求，用页面内警告替代筛选区与表格 -->
    <Alert
      v-if="!access.canListEmployees"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.staffing.employee.access.listDenied')"
    >
      <template #action>
        <Button size="small" @click="loadList">
          {{ $t('page.staffing.employee.access.retry') }}
        </Button>
      </template>
    </Alert>

    <template v-if="access.canListEmployees">
      <Alert
        v-if="!access.canReadEmployee"
        class="mb-3"
        show-icon
        type="warning"
        :message="$t('page.staffing.employee.access.detailDenied')"
      />

      <div class="kmp-filter-panel mb-3" data-testid="kmp-employee-filter-bar">
        <DictSelect
          v-model="filters.status"
          class="w-40"
          :allow-clear="true"
          :aria-label="$t('page.staffing.employee.filter.status')"
          dict-code="employee_status"
          :placeholder="$t('page.staffing.employee.filter.all')"
        />
        <!--
          `maxlength` 是**硬要求**：后端对 `trim` 后 > 50 字的关键字回 `400 + 90001`
          （拒绝而不截断），所以第 51 个字根本不该打得进去。
          ⚠️ 这里**不接** `@press-enter` 之类的"立刻搜"：防抖已经覆盖了输入节奏，
          再挂一个立即触发只会让"一次输入、两次请求"重新出现。
        -->
        <Input
          v-model:value="keyword"
          class="w-72"
          :aria-label="$t('page.staffing.employee.filter.keyword')"
          :maxlength="EMPLOYEE_KEYWORD_MAX_LENGTH"
          :placeholder="$t('page.staffing.employee.filter.keywordPlaceholder')"
          allow-clear
        />
        <Checkbox
          v-model:checked="filters.activeTeacherOnly"
          data-testid="kmp-employee-active-teacher-only"
        >
          {{ $t('staffingEmployee.activeTeacherOnly') }}
        </Checkbox>
        <details class="kmp-search-help text-xs text-muted-foreground">
          <summary class="w-fit cursor-pointer">
            {{ $t('staffingEmployee.searchHelp') }}
          </summary>
          <p class="mb-0 mt-1 max-w-prose">
            {{ $t('page.staffing.employee.filter.keywordHint') }}
          </p>
        </details>
      </div>

      <Alert
        v-if="loadFailed"
        class="mb-3"
        :message="$t('page.staffing.employee.common.loadFailed')"
        show-icon
        type="error"
      />

      <Spin :spinning="loading" class="block">
        <Table
          v-if="employees.length > 0"
          class="kmp-table"
          :columns="columns"
          :data-source="employees"
          :pagination="false"
          :scroll="{ x: 1100 }"
          row-key="employeeId"
          size="small"
          @change="handleTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <Button size="small" type="link" @click="openDetail(record)">
                {{ record.name }}
              </Button>
            </template>
            <template v-else-if="column.key === 'phone'">
              <!-- 后端已脱敏：界面**不再二次脱敏**，原样展示 -->
              <span class="kmp-tabular">{{ record.phone }}</span>
            </template>
            <template v-else-if="column.key === 'departments'">
              {{ formatDepartments(record.departments) }}
            </template>
            <template v-else-if="column.key === 'status'">
              <DictTag
                dict-code="employee_status"
                :fallback="resolveEmployeeStatusLabel(record.status)"
                :value="record.status"
              />
            </template>
            <template v-else-if="column.key === 'teaching'">
              <span class="kmp-tabular">
                {{ openTeachingCount(record.teachings) }}
              </span>
            </template>
            <template v-else-if="column.key === 'account'">
              <KmpStatusPill
                :label="
                  record.accountId
                    ? $t('page.staffing.employee.account.linked')
                    : $t('page.staffing.employee.account.notLinked')
                "
                :tone="record.accountId ? 'info' : 'neutral'"
              />
            </template>
            <template v-else-if="column.key === 'actions'">
              <Space>
                <Tooltip
                  :title="
                    access.canReadEmployee
                      ? ''
                      : $t('page.staffing.employee.access.detailDeniedShort')
                  "
                >
                  <Button
                    :disabled="!access.canReadEmployee"
                    size="small"
                    type="link"
                    @click="openDetail(record)"
                  >
                    {{ $t('page.staffing.employee.common.detail') }}
                  </Button>
                </Tooltip>
                <Tooltip :title="reasonOf(gatesOf(record).update.reason)">
                  <Button
                    :disabled="!gatesOf(record).update.allowed"
                    size="small"
                    type="link"
                    @click="profileTarget = record"
                  >
                    {{ $t('page.staffing.employee.common.editProfile') }}
                  </Button>
                </Tooltip>
                <Tooltip :title="reasonOf(gatesOf(record).assignOrg.reason)">
                  <Button
                    :disabled="!gatesOf(record).assignOrg.allowed"
                    size="small"
                    type="link"
                    @click="departmentTarget = record"
                  >
                    {{ $t('page.staffing.employee.common.departments') }}
                  </Button>
                </Tooltip>
              </Space>
            </template>
          </template>
        </Table>

        <Empty
          :classes="{ description: 'text-muted-foreground' }"
          v-else-if="!loading && !loadFailed"
          class="mt-6"
          :description="emptyDescription"
        />
      </Spin>

      <div class="mt-4 flex items-center justify-end gap-3">
        <span class="kmp-tabular text-muted-foreground text-sm">
          <!-- `total` 来自响应（后端口径 = **应用 unitId/status 之后**的条数，不是租户人数） -->
          {{ $t('page.staffing.employee.list.total', { total }) }}
        </span>
        <!-- 分页控件走**服务端**页码：`current` / `page-size` 变化都会重新请求 -->
        <Pagination
          v-if="total > 0"
          :current="page"
          :page-size="pageSize"
          :page-size-options="pageSizeOptions"
          :show-size-changer="true"
          :total="total"
          @change="handlePageChange"
        />
      </div>
    </template>

    <ProfileDrawer
      v-model:open="createOpen"
      :employee="null"
      @saved="afterSaved"
    />
    <ProfileDrawer
      :employee="profileTarget"
      :open="profileTarget !== null"
      @saved="afterSaved"
      @update:open="
        (value: boolean) => (profileTarget = value ? profileTarget : null)
      "
    />
    <DepartmentModal
      :employee="departmentTarget"
      :open="departmentTarget !== null"
      @saved="afterSaved"
      @update:open="
        (value: boolean) => (departmentTarget = value ? departmentTarget : null)
      "
    />
  </div>
</template>

<style scoped>
.kmp-filter-panel {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 12px 14px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}

.kmp-search-help {
  margin-left: auto;
}
</style>
