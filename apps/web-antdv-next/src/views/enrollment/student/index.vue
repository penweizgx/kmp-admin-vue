<script lang="ts" setup>
import type { ClazzView } from '#/api/clazz';
import type { StudentStatus, StudentView } from '#/api/enrollment';
import type { RegistrationOutcome } from '#/features/admissions/model';

import { computed, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Input,
  message,
  Modal,
  Pagination,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { listStudentsApi, listUnassignedStudentsApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { ClazzSelect } from '#/components/clazz';
import { DictText } from '#/components/dict';
import { normalizeGenderCode } from '#/composables/use-dict';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { useEnrollmentAccess } from '../composables/useEnrollmentAccess';
import RegistrationReceipt from './components/RegistrationReceipt.vue';
import StudentQuickDrawer from './components/StudentQuickDrawer.vue';
import StudentRegistrationForm from './components/StudentRegistrationForm.vue';
import {
  primaryClazzCell,
  STUDENT_KEYWORD_MAX_LENGTH,
  studentListQuery,
} from './page-logic';

defineOptions({ name: 'EnrollmentStudentListPage' });

const router = useRouter();
const route = useRoute();
const unassigned = ref(route.query.primaryState === 'UNASSIGNED');
const access = useEnrollmentAccess();
const clazzAccess = useClazzAccess();
const accessStore = useAccessStore();
const campusStore = useCampusStore();
const { canReadStudent, canManageStudent } = access;

/** 每页条数固定 20：后端 `size` 上限 200，列表页不需要"每页 N 条"选择器（与员工列表一致）。 */
const PAGE_SIZE = 20;

const loading = ref(false);
const loadFailed = ref(false);
const rows = ref<StudentView[]>([]);
const page = ref(1);
const pageCount = ref(0);
const total = ref('0');
/** 回显用：未传 `asOfDate` 时后端按业务今天解析并回显，页面把它显示出来，避免"到底算的是哪一天"的歧义。 */
const asOfDate = ref('');

const filters = reactive<{
  clazzId: string | undefined;
  keyword: string;
  status: StudentStatus;
}>({
  clazzId: undefined,
  keyword: '',
  status: 'ACTIVE',
});

/**
 * 状态筛选只有两态，**没有「全部」**。
 *
 * 端点 47 无法表达"状态不限"：`status` 未传时，服务端的缺省在列表检索下就是 `ACTIVE`
 * （只有带 `studentId` 精确查询时才是不限，见 `StudentListFilter.of`）。
 * 加一个「全部」会是个筛不出 `LEFT` 的假选项：用户选了它，看到的仍然是在读学生。
 */
const appliedFilters = ref({ ...filters });
let listSequence = 0;

const selectedClazz = ref<ClazzView | null>(null);

const activeClazzLabel = computed(() => {
  if (unassigned.value || !appliedFilters.value.clazzId) return '';
  const clazz = selectedClazz.value;
  if (clazz && clazz.clazzId === appliedFilters.value.clazzId) {
    const baseName = clazz.displayName || clazz.name;
    return !campusStore.campusId && clazz.campusName
      ? `${clazz.campusName} · ${baseName}`
      : baseName;
  }
  return appliedFilters.value.clazzId;
});

function handleClazzChange(value: string | undefined): void {
  filters.clazzId = value;
  search();
}

function clearClazzFilter(): void {
  filters.clazzId = undefined;
  selectedClazz.value = null;
  search();
}

const statusOptions = computed(() => [
  {
    label: $t('page.enrollment.common.statusActive'),
    value: 'ACTIVE' as const,
  },
  { label: $t('page.enrollment.common.statusLeft'), value: 'LEFT' as const },
]);

function genderFallback(raw?: null | string): string | undefined {
  const code = normalizeGenderCode(raw);
  if (code === 'MALE') return '男';
  if (code === 'FEMALE') return '女';
  if (code === 'UNKNOWN') return '未知';
  return code ?? undefined;
}

function selectStatus(next: StudentStatus): void {
  if (unassigned.value || filters.status === next) return;
  filters.status = next;
  search();
}

const columns = computed(() => [
  {
    dataIndex: 'name',
    key: 'name',
    title: $t('page.enrollment.list.columns.name'),
    width: 140,
  },
  {
    dataIndex: 'gender',
    key: 'gender',
    title: $t('page.enrollment.list.columns.gender'),
    width: 90,
  },
  {
    dataIndex: 'birthDate',
    key: 'birthDate',
    title: $t('page.enrollment.list.columns.birthDate'),
    width: 130,
  },
  {
    dataIndex: 'status',
    key: 'status',
    title: $t('page.enrollment.list.columns.status'),
    width: 100,
  },
  {
    key: 'primaryClazz',
    title: $t('page.enrollment.list.columns.primaryClazz'),
  },
  {
    fixed: 'right' as const,
    key: 'actions',
    title: $t('page.enrollment.list.columns.actions'),
    width: 140,
  },
]);

/**
 * 取数。
 *
 * `!access.canReadStudent` 时**一个请求都不发**（缺码必吃 403，表格还会渲染成"没有数据"，
 * 把权限不足误导成数据为空）；失败时保留上一次的成功结果，只在 `loadFailed` 上挂警告条。
 */
async function loadList(): Promise<void> {
  if (!access.canReadStudent.value) return;
  const token = ++listSequence;
  loading.value = true;
  loadFailed.value = false;
  try {
    const query = studentListQuery({
      clazzId: unassigned.value ? undefined : appliedFilters.value.clazzId,
      keyword: appliedFilters.value.keyword,
      page: page.value,
      size: PAGE_SIZE,
      status: appliedFilters.value.status,
    });
    const result = unassigned.value
      ? await listUnassignedStudentsApi({
          keyword: query.keyword,
          page: query.page,
          size: query.size,
        })
      : await listStudentsApi(query);
    if (token !== listSequence) return;
    rows.value = result.items;
    page.value = result.page;
    pageCount.value = result.totalPages;
    total.value = result.total;
    asOfDate.value = result.asOfDate ?? '';
    // 越界页（筛选后总数变少、或从详情返回时页码还停在第 3 页）⇒ 回到最后一页再取一次
    if (
      rows.value.length === 0 &&
      pageCount.value > 0 &&
      page.value > pageCount.value
    ) {
      page.value = pageCount.value;
      await loadList();
    }
  } catch (error) {
    if (token !== listSequence) return;
    loadFailed.value = true;
    const response = pickApiResponse(error);
    message.error(
      resolveErrorMessage(
        response?.code,
        response?.msg,
        $t('page.enrollment.list.loadFailed'),
      ),
    );
  } finally {
    if (token === listSequence) loading.value = false;
  }
}

function search(): void {
  appliedFilters.value = { ...filters };
  page.value = 1;
  void loadList();
}

function resetFilters(): void {
  filters.clazzId = undefined;
  filters.keyword = '';
  filters.status = 'ACTIVE';
  if (unassigned.value) {
    void router.replace({ query: {} });
    return;
  }
  search();
}

function changePage(next: number): void {
  page.value = next;
  void loadList();
}

function gotoDetail(studentId: string): void {
  void router.push(`/enrollment/student/${studentId}`);
}

function gotoClazz(clazzId: string): void {
  void router.push(`/clazz/list/${clazzId}`);
}

const quickDrawerOpen = ref(false);
const quickDrawerStudent = ref<null | StudentView>(null);

function openQuickDrawer(record: StudentView): void {
  quickDrawerStudent.value = record;
  quickDrawerOpen.value = true;
}

function closeQuickDrawer(): void {
  quickDrawerOpen.value = false;
}

const createOpen = ref(false);
const createBusy = ref(false);
const outcome = ref<RegistrationOutcome>();
function closeCreate() {
  createOpen.value = false;
  createBusy.value = false;
  outcome.value = undefined;
}
let leaveConfirmation: Promise<boolean> | undefined;
function confirmDiscard() {
  leaveConfirmation ??= new Promise<boolean>((resolve) => {
    Modal.confirm({
      title: $t('admissions.discard'),
      autoFocusButton: 'cancel',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  }).finally(() => {
    leaveConfirmation = undefined;
  });
  return leaveConfirmation;
}
async function requestClose() {
  if (createBusy.value) return;
  if (outcome.value) return closeCreate();
  if (await confirmDiscard()) closeCreate();
}
function saved(result: RegistrationOutcome) {
  outcome.value = result;
  createBusy.value = false;
  void loadList();
}
watch(
  () => accessStore.currentTenantId,
  () => {
    listSequence++;
    closeCreate();
    closeQuickDrawer();
    quickDrawerStudent.value = null;
    rows.value = [];
    loading.value = false;
    total.value = '0';
    pageCount.value = 0;
    page.value = 1;
    filters.clazzId = undefined;
    selectedClazz.value = null;
    appliedFilters.value = { ...filters };
    void loadList();
  },
);
watch(
  () => campusStore.campusId,
  () => {
    const hadClazzFilter = Boolean(appliedFilters.value.clazzId);
    filters.clazzId = undefined;
    selectedClazz.value = null;
    if (hadClazzFilter) {
      search();
    }
  },
);
watch(
  () => clazzAccess.canReadClazz.value,
  (allowed) => {
    if (!allowed) {
      selectedClazz.value = null;
    }
  },
);
onBeforeRouteLeave(async () => {
  if (!createOpen.value) return true;
  if (createBusy.value) return false;
  if (!outcome.value && !(await confirmDiscard())) return false;
  closeCreate();
  return true;
});

function gotoDetailAfterCreate(studentId: string) {
  closeCreate();
  gotoDetail(studentId);
}

watch(
  () =>
    route.name === 'EnrollmentStudentList'
      ? route.query.primaryState
      : undefined,
  (value) => {
    if (route.name !== 'EnrollmentStudentList') return;
    unassigned.value = value === 'UNASSIGNED';
    filters.status = 'ACTIVE';
    if (unassigned.value) {
      filters.clazzId = undefined;
    }
    rows.value = [];
    search();
  },
);
onMounted(() => {
  void loadList();
});
</script>

<template>
  <div class="kmp-student-list p-5">
    <KmpPageHeader
      :subtitle="
        asOfDate
          ? $t('page.enrollment.list.asOfDate', { date: asOfDate })
          : undefined
      "
      :title="$t('page.enrollment.list.title')"
    >
      <template #actions>
        <Button
          :disabled="!canReadStudent"
          :loading="loading"
          @click="loadList"
        >
          {{ $t('page.enrollment.common.refresh') }}
        </Button>
        <Tooltip
          :title="
            canManageStudent ? '' : $t('page.enrollment.access.noPermission')
          "
        >
          <Button
            :disabled="!canManageStudent"
            type="primary"
            @click="createOpen = true"
          >
            {{ $t('page.enrollment.common.create') }}
          </Button>
        </Tooltip>
      </template>
    </KmpPageHeader>

    <!-- 缺读权限：不发 47，用页面内警告替代筛选区与表格，并给出重试出口 -->
    <Alert
      v-if="!canReadStudent"
      class="mb-3"
      show-icon
      type="warning"
      :message="$t('page.enrollment.access.studentListDenied')"
    >
      <template #action>
        <Button size="small" @click="loadList">
          {{ $t('page.enrollment.access.retry') }}
        </Button>
      </template>
    </Alert>

    <template v-else>
      <Alert
        v-if="unassigned"
        class="mb-3"
        type="info"
        :message="$t('workspace.unassignedFilter')"
      >
        <template #action>
          <Button size="small" @click="resetFilters">
            {{ $t('page.enrollment.common.reset') }}
          </Button>
        </template>
      </Alert>

      <div
        class="kmp-toolbar"
        :class="!unassigned && appliedFilters.clazzId ? 'mb-2' : 'mb-4'"
        data-testid="kmp-student-filter-bar"
      >
        <div
          :aria-label="$t('page.enrollment.list.filters.status')"
          class="kmp-segmented"
          role="tablist"
        >
          <button
            v-for="option in statusOptions"
            :key="option.value"
            :aria-selected="filters.status === option.value"
            class="kmp-segmented__btn kmp-focus-ring"
            :class="{ 'is-active': filters.status === option.value }"
            :disabled="unassigned"
            role="tab"
            type="button"
            @click="selectStatus(option.value)"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="kmp-toolbar__controls">
          <ClazzSelect
            :model-value="filters.clazzId"
            allow-clear
            aria-label="筛选当前班级"
            class="w-full sm:w-52"
            data-testid="kmp-student-clazz-filter"
            :disabled="unassigned"
            placeholder="全部班级"
            @change="handleClazzChange"
            @resolved="selectedClazz = $event"
          />
          <Input
            v-model:value="filters.keyword"
            allow-clear
            class="w-full sm:w-64"
            :aria-label="$t('page.enrollment.list.filters.keyword')"
            :maxlength="STUDENT_KEYWORD_MAX_LENGTH"
            :placeholder="$t('page.enrollment.list.filters.keywordHint')"
            @press-enter="search"
          />
          <Button @click="search">
            {{ $t('page.enrollment.common.search') }}
          </Button>
          <Button type="text" @click="resetFilters">
            {{ $t('page.enrollment.common.reset') }}
          </Button>
        </div>
      </div>

      <div
        v-if="!unassigned && appliedFilters.clazzId"
        class="kmp-filter-chips mb-4"
        data-testid="kmp-student-filter-chips"
      >
        <span class="kmp-filter-chips__label">已选条件</span>
        <span class="kmp-filter-chip">
          <span class="kmp-filter-chip__name">当前班级：</span>
          <span class="kmp-filter-chip__val">{{ activeClazzLabel }}</span>
          <button
            aria-label="移除当前班级筛选"
            class="kmp-filter-chip__close kmp-focus-ring"
            type="button"
            @click="clearClazzFilter"
          >
            ×
          </button>
        </span>
        <button
          class="kmp-filter-chips__clear kmp-focus-ring"
          type="button"
          @click="resetFilters"
        >
          清空筛选
        </button>
      </div>

      <Alert
        v-if="loadFailed"
        class="mb-3"
        show-icon
        type="warning"
        :message="$t('page.enrollment.list.loadFailed')"
      >
        <template #action>
          <Button size="small" @click="loadList">
            {{ $t('page.enrollment.access.retry') }}
          </Button>
        </template>
      </Alert>

      <Spin :spinning="loading">
        <Table
          class="kmp-table"
          :columns="columns"
          :data-source="rows"
          :locale="{ emptyText: $t('page.enrollment.list.empty') }"
          :pagination="false"
          :row-class-name="
            (row: StudentView) =>
              quickDrawerOpen && quickDrawerStudent?.studentId === row.studentId
                ? 'kmp-row-selected'
                : ''
          "
          :row-key="(row: StudentView) => row.studentId"
          :scroll="{ x: 900 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'name'">
              <button
                class="kmp-student-name-link kmp-focus-ring"
                type="button"
                @click="openQuickDrawer(record)"
              >
                {{ record.name }}
              </button>
            </template>
            <template v-else-if="column.dataIndex === 'studentId'">
              <span class="kmp-tabular font-mono text-xs text-muted-foreground">
                {{ record.studentId }}
              </span>
            </template>
            <template v-else-if="column.dataIndex === 'gender'">
              <DictText
                dict-code="gender"
                :fallback="genderFallback(record.gender)"
                :value="normalizeGenderCode(record.gender)"
              />
            </template>
            <template v-else-if="column.dataIndex === 'birthDate'">
              <span class="kmp-tabular">{{ record.birthDate ?? '—' }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'status'">
              <KmpStatusPill
                :label="
                  record.status === 'ACTIVE'
                    ? $t('page.enrollment.common.statusActive')
                    : $t('page.enrollment.common.statusLeft')
                "
                :tone="record.status === 'ACTIVE' ? 'success' : 'neutral'"
              />
            </template>
            <template v-else-if="column.key === 'primaryClazz'">
              <!--
                主班展示名是**服务端派生**的（RM7：同一时点命中多条 ⇒ 返回 null 并告警，
                不得任取一条）⇒ 拿不到就显示 `—`，绝不本地拼一个。
              -->
              <a
                v-if="primaryClazzCell(record).clazzId"
                @click="
                  gotoClazz(String(primaryClazzCell(record).clazzId ?? ''))
                "
              >
                {{ primaryClazzCell(record).text ?? '—' }}
              </a>
              <span v-else class="text-muted-foreground">—</span>
            </template>
            <template v-else-if="column.key === 'actions'">
              <div class="kmp-row-actions">
                <Button
                  class="px-0!"
                  size="small"
                  type="link"
                  @click="openQuickDrawer(record)"
                >
                  快览
                </Button>
                <Button
                  class="px-0!"
                  size="small"
                  type="link"
                  @click="gotoDetail(record.studentId)"
                >
                  {{ $t('page.enrollment.common.detail') }}
                </Button>
              </div>
            </template>
          </template>
        </Table>

        <div class="mt-3 flex justify-end">
          <Pagination
            :current="page"
            :page-size="PAGE_SIZE"
            :show-size-changer="false"
            :total="Number(total)"
            @change="changePage"
          />
        </div>
      </Spin>
    </template>

    <Modal
      :open="createOpen"
      @cancel="requestClose"
      :footer="null"
      :closable="!createBusy"
      :keyboard="!createBusy"
      :mask-closable="false"
      :title="
        outcome
          ? $t('admissions.resultTitle')
          : $t('page.enrollment.register.title')
      "
    >
      <RegistrationReceipt
        v-if="outcome"
        :outcome="outcome"
        @done="closeCreate"
        @charge="closeCreate"
        @open-student="gotoDetailAfterCreate"
      />
      <StudentRegistrationForm
        v-else-if="createOpen"
        @busy="(busy) => (createBusy = busy)"
        @cancel="requestClose"
        @saved="saved"
      />
    </Modal>

    <StudentQuickDrawer
      v-model:open="quickDrawerOpen"
      :initial-student="quickDrawerStudent"
      :student-id="quickDrawerStudent?.studentId ?? null"
      @close="closeQuickDrawer"
    />
  </div>
</template>

<style scoped>
.kmp-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  background: var(--kmp-bg-canvas);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}

.kmp-toolbar__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.kmp-segmented {
  display: inline-flex;
  gap: 2px;
  align-items: center;
  padding: 3px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  border-radius: 7px;
}

.kmp-segmented__btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-text-secondary);
  white-space: nowrap;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 5px;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.kmp-segmented__btn:hover:not(:disabled) {
  color: var(--kmp-text-primary);
}

.kmp-segmented__btn.is-active {
  color: var(--kmp-text-primary);
  background: var(--kmp-bg-elevated);
  box-shadow: 0 1px 2px rgb(15 23 42 / 8%);
}

.kmp-segmented__btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.kmp-student-name-link {
  padding: 0;
  font-weight: 600;
  color: var(--kmp-text-primary);
  text-align: left;
  word-break: break-word;
  cursor: pointer;
  background: transparent;
  border: none;
}

.kmp-student-name-link:hover {
  color: var(--kmp-primary-text);
}

.kmp-row-actions {
  display: inline-flex;
  gap: 10px;
  align-items: center;
}

.kmp-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 12px;
}

.kmp-filter-chips__label {
  margin-right: 2px;
  color: var(--kmp-text-muted);
}

.kmp-filter-chip {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  height: 24px;
  padding: 0 6px 0 8px;
  color: var(--kmp-text-primary);
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  border-radius: 9999px;
}

.kmp-filter-chip__name {
  color: var(--kmp-text-muted);
}

.kmp-filter-chip__val {
  font-weight: 500;
}

.kmp-filter-chip__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  font-size: 13px;
  line-height: 1;
  color: var(--kmp-text-muted);
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 9999px;
}

.kmp-filter-chip__close:hover {
  color: var(--kmp-text-primary);
  background: var(--kmp-bg-hover);
}

.kmp-filter-chips__clear {
  padding: 2px 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-primary-text);
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 4px;
}

.kmp-filter-chips__clear:hover {
  background: var(--kmp-primary-soft);
}
</style>
