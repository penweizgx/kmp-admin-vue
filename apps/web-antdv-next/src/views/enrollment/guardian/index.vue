<script lang="ts" setup>
import type { GuardianSearchItem } from '#/api/enrollment-utils';

import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  Button,
  Empty,
  Input,
  message,
  Pagination,
  Space,
  Spin,
  Table,
} from 'antdv-next';

import { searchGuardiansByPhoneApi } from '#/api/enrollment';
import { GUARDIAN_PHONE_LENGTH } from '#/api/enrollment-utils';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useLatestRequest } from '#/composables/useLatestRequest';
import {
  findGuardianJourney,
  forgetGuardianJourney,
  GUARDIAN_STATE,
  rememberGuardianJourney,
} from '#/features/enrollment/guardian-journey';
import { useAdmissionJourneyScope } from '#/features/enrollment/useAdmissionJourneyScope';
import { $t } from '#/locales';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { useEnrollmentAccess } from '../composables/useEnrollmentAccess';
import {
  guardianContactText,
  guardianSearchIssue,
  primaryClazzCell,
  resolveGuardianSearchState,
  studentStatusKey,
} from './page-logic';

/**
 * 家长联系查询页（端点 61，`enroll:guardian:read`）。
 *
 * ## 为什么是**另一个**权限码（`D13`）
 *
 * "看某个孩子的家长"（端点 57，嵌在学生详情页里，用 `enroll:student:read`）与
 * "输入一个手机号、看它挂在哪些学生下"是**两种能力**：一个号码可能挂在几十个学生下
 * （多胞胎、兄弟姐妹、校车司机、托管机构、学校总机）。合并的后果是"能看某个孩子档案的人"
 * 顺手获得"按号码横向拉名单"的能力。因此本页用 `enroll:guardian:read`，
 * 缺码时**连请求都不发**（端点已接线 `@PreAuthorize`，发了只会拿到 403 红 toast，
 * 而结果区会把它渲染成"查询失败"，把权限问题误导成系统故障）。
 *
 * ## `phone` 是**必填精确匹配**，不是模糊搜索
 *
 * 缺失 / 非法一律 `400 + 90001`（**不是**"查无结果"）——把"你还没输入"渲染成
 * "这个号码没有关联家长"是在替用户下一个他还没提出的结论。因此本页分四种结果：
 * 未查询（`idle`，一句提示）/ 查询中 / 失败 / 空（查了，确实没有）/ 有数据。
 *
 * ## 主班列不做兜底猜测
 *
 * `primaryClazzDisplayName` 是服务端派生的展示名；"未分班"与"同一时点命中多条主班"
 * 在报文里**都是 `null`**（后端没有多给一个区分字段）⇒ 拿不到就显示 `—`，
 * 绝不本地拼一个或猜一个（见 `page-logic.ts` 的 `primaryClazzCell`）。
 */
defineOptions({ name: 'EnrollmentGuardianSearchPage' });

const access = useEnrollmentAccess();
const router = useRouter();
const scope = useAdmissionJourneyScope();
const request = useLatestRequest();
const source = findGuardianJourney(scope.value);
const restored =
  source && router.options.history.state[GUARDIAN_STATE] === source.token
    ? source
    : undefined;
const submittedPhone = ref('');
const resultArea = ref<HTMLElement>();

/** 每页条数固定 20（后端 `size` 上限 200）；反查结果通常是个位数，不需要"每页 N 条"选择器。 */
const PAGE_SIZE = 20;

const form = reactive<{ phone: string }>({ phone: '' });
const submitted = ref(false);
const loading = ref(false);
const failed = ref(false);
const rows = ref<GuardianSearchItem[]>([]);
const page = ref(1);
const totalPages = ref(0);
const total = ref('0');
/** 回显用：主班是**时点事实**，不显示日期就无法解释"昨天看到的班今天没了"。 */
const asOfDate = ref('');

const state = computed(() =>
  resolveGuardianSearchState({
    failed: failed.value,
    itemCount: rows.value.length,
    loading: loading.value,
    submitted: submitted.value,
  }),
);

const columns = [
  {
    dataIndex: 'studentName',
    key: 'student',
    title: $t('page.enrollment.guardian.search.columns.student'),
  },
  {
    dataIndex: 'studentStatus',
    key: 'status',
    title: $t('page.enrollment.guardian.search.columns.status'),
    width: 100,
  },
  {
    key: 'primaryClazz',
    title: $t('page.enrollment.guardian.search.columns.primaryClazz'),
  },
  {
    key: 'contact',
    title: $t('page.enrollment.guardian.search.columns.name'),
  },
  {
    dataIndex: 'phone',
    key: 'phone',
    title: $t('page.enrollment.guardian.search.columns.phone'),
    width: 140,
  },
];

async function load(): Promise<void> {
  if (!access.canReadGuardian.value) return;
  loading.value = true;
  failed.value = false;
  rows.value = [];
  asOfDate.value = '';
  await request.run(
    () =>
      searchGuardiansByPhoneApi({
        phone: submittedPhone.value,
        page: page.value,
        size: PAGE_SIZE,
      }),
    {
      onResult: (result) => {
        rows.value = result.items;
        page.value = result.page;
        totalPages.value = result.totalPages;
        total.value = result.total;
        asOfDate.value = result.asOfDate ?? '';
        if (
          rows.value.length === 0 &&
          totalPages.value > 0 &&
          page.value > totalPages.value
        ) {
          page.value = totalPages.value;
          void load();
        }
      },
      onError: (error) => {
        failed.value = true;
        rows.value = [];
        total.value = '0';
        totalPages.value = 0;
        const response = pickApiResponse(error);
        message.error(
          resolveErrorMessage(
            response?.code,
            response?.msg,
            $t('page.enrollment.guardian.search.loadFailed'),
          ),
        );
      },
      onSettled: () => {
        loading.value = false;
      },
    },
  );
}

function reset() {
  request.invalidate();
  form.phone = '';
  submittedPhone.value = '';
  submitted.value = false;
  loading.value = false;
  failed.value = false;
  rows.value = [];
  total.value = '0';
  totalPages.value = 0;
  asOfDate.value = '';
  page.value = 1;
  forgetGuardianJourney();
}

watch([scope, access.canReadGuardian], reset, { flush: 'sync' });
watch(
  () => form.phone,
  (value) => {
    if (value.trim() === submittedPhone.value) return;
    request.invalidate();
    submitted.value = false;
    loading.value = false;
    rows.value = [];
  },
  { flush: 'sync' },
);

function openStudent(row: GuardianSearchItem) {
  if (
    !access.canReadStudent.value ||
    !access.canReadGuardian.value ||
    !scope.value ||
    loading.value
  )
    return;
  const token = crypto.randomUUID();
  rememberGuardianJourney({
    phone: submittedPhone.value,
    page: page.value,
    studentId: row.studentId,
    scope: scope.value,
    token,
  });
  void router.push({
    name: 'EnrollmentStudentDetail',
    params: { studentId: row.studentId },
    state: { [GUARDIAN_STATE]: token },
  });
}

onMounted(async () => {
  if (!restored || !access.canReadGuardian.value) return;
  forgetGuardianJourney();
  form.phone = restored.phone;
  submittedPhone.value = restored.phone;
  submitted.value = true;
  page.value = restored.page;
  await load();
  await nextTick();
  [
    ...(resultArea.value?.querySelectorAll<HTMLElement>('[data-student-id]') ??
      []),
  ]
    .find((button) => button.dataset.studentId === restored.studentId)
    ?.focus();
});

function search(): void {
  const issue = guardianSearchIssue(form.phone);
  if (issue) {
    message.warning($t(`page.enrollment.guardian.issues.${issue}`));
    return;
  }
  submittedPhone.value = form.phone.trim();
  submitted.value = true;
  page.value = 1;
  void load();
}

function changePage(next: number): void {
  page.value = next;
  void load();
}
</script>

<template>
  <div class="kmp-guardian-search p-5">
    <KmpPageHeader
      :subtitle="$t('page.enrollment.guardian.search.description')"
      :title="$t('page.enrollment.guardian.search.title')"
    />

    <!-- 缺读码：不发 61，用页面内警告替代整块结果区 -->
    <Alert
      v-if="!access.canReadGuardian.value"
      show-icon
      type="warning"
      :message="$t('page.enrollment.access.guardianSearchDenied')"
    />

    <template v-else>
      <div class="kmp-toolbar mb-4" data-testid="kmp-guardian-filter-bar">
        <Input
          v-model:value="form.phone"
          allow-clear
          class="w-full sm:w-72"
          :aria-label="$t('page.enrollment.guardian.search.phone')"
          :maxlength="GUARDIAN_PHONE_LENGTH"
          :placeholder="$t('page.enrollment.guardian.search.phone')"
          inputmode="tel"
          @press-enter="search"
        />
        <Button :loading="loading" type="primary" @click="search">
          {{ $t('page.enrollment.guardian.search.submit') }}
        </Button>
        <Button @click="reset">
          {{ $t('page.enrollment.profile.reset') }}
        </Button>
      </div>

      <div ref="resultArea">
        <Spin :spinning="loading">
          <div
            v-if="state === 'idle'"
            class="kmp-idle-panel text-sm text-muted-foreground"
          >
            {{ $t('page.enrollment.guardian.search.description') }}
          </div>
          <div v-else-if="state === 'empty'" class="kmp-idle-panel">
            <Empty
              :classes="{ description: 'text-muted-foreground' }"
              :description="$t('page.enrollment.guardian.search.empty')"
            />
          </div>

          <Space
            v-else-if="state === 'failed'"
            direction="vertical"
            size="small"
          >
            <Alert
              show-icon
              type="error"
              :message="$t('page.enrollment.guardian.search.loadFailed')"
            />
            <Button size="small" @click="load">
              {{ $t('page.enrollment.common.refresh') }}
            </Button>
          </Space>

          <template v-else>
            <div
              v-if="asOfDate"
              class="kmp-tabular mb-2 text-xs text-muted-foreground"
            >
              {{
                $t('page.enrollment.guardian.search.asOfDate', {
                  date: asOfDate,
                })
              }}
              ·
              {{ $t('page.enrollment.guardian.search.total', { total }) }}
            </div>

            <Table
              class="kmp-table"
              :columns="columns"
              :data-source="rows"
              :pagination="false"
              :row-key="
                (row: GuardianSearchItem) => `${row.studentId}-${row.contactId}`
              "
              :scroll="{ x: 900 }"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'student'">
                  <div class="flex flex-col leading-tight">
                    <Button
                      v-if="access.canReadStudent.value"
                      class="h-auto! px-0! py-0! text-left"
                      size="small"
                      type="link"
                      :data-student-id="record.studentId"
                      @click="openStudent(record)"
                    >
                      {{ $t('page.enrollment.profile.viewStudent') }} ·
                      {{ record.studentName }}
                    </Button>
                    <div v-else class="font-medium">
                      {{ record.studentName }}
                    </div>
                  </div>
                </template>
                <template v-else-if="column.key === 'status'">
                  <KmpStatusPill
                    :label="
                      $t(
                        `page.enrollment.common.${studentStatusKey(record.studentStatus)}`,
                      )
                    "
                    :tone="
                      record.studentStatus === 'ACTIVE' ? 'success' : 'neutral'
                    "
                  />
                </template>
                <template v-else-if="column.key === 'primaryClazz'">
                  {{ primaryClazzCell(record).text ?? '—' }}
                </template>
                <template v-else-if="column.key === 'contact'">
                  <span v-if="guardianContactText(record).name">
                    {{ guardianContactText(record).name }}
                  </span>
                  <span v-else class="text-muted-foreground">
                    {{ $t('page.enrollment.guardian.unset') }}
                  </span>
                  <span
                    v-if="guardianContactText(record).relation"
                    class="ml-2 text-xs text-muted-foreground"
                  >
                    {{ guardianContactText(record).relation }}
                  </span>
                </template>
                <template v-else-if="column.key === 'phone'">
                  <span class="kmp-tabular font-mono">{{ record.phone }}</span>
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

            <div class="mt-2 text-xs text-muted-foreground">
              {{ $t('page.enrollment.guardian.search.primaryClazzHint') }}
            </div>
          </template>
        </Spin>
      </div>
    </template>
  </div>
</template>

<style scoped>
.kmp-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}

.kmp-idle-panel {
  padding: 28px 16px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
  text-align: center;
}
</style>
