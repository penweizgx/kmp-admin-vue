<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { RosterErrorKind } from './roster-logic';

import type { ClazzRosterItem, ClazzRosterView } from '#/api/enrollment';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  message,
  Space,
  Spin,
  Table,
  Tag,
} from 'antdv-next';

import { getAttendanceAccessScopeApi } from '#/api/attendance';
import { getClazzRosterApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { hasAttendanceScopeRole } from '#/features/attendance/context/attendance-access';
import { parseAttendanceDate } from '#/features/attendance/context/attendance-context';
import { useAttendanceSession } from '#/features/attendance/context/useAttendanceSession';
import { $t } from '#/locales';
import { useEnrollmentAccess } from '#/views/enrollment/composables/useEnrollmentAccess';

import {
  classifyRosterError,
  echoedAsOfDate,
  effectiveEndDateText,
  rosterCounts,
  shouldOfferRetry,
} from './roster-logic';

/**
 * 班级名册区块（F4-B，端点 53）：权限码严格限定为 `enroll:roster:read`（不得回退到 `enroll:student:read`）。
 * 第一版仅用 `asOfDate`（不含 `termId`）；`primaryCount` 与 `auxiliaryCount` 分开展示，不显示容量占用。
 * 详见 docs/frontend/design-notes.md#view-clazz-roster
 */
const props = defineProps<{
  clazzId: string;
  campusId: string;
  campusName: null | string;
}>();

const access = useEnrollmentAccess();

const loading = ref(false);
const failed = ref<null | RosterErrorKind>(null);
const view = ref<ClazzRosterView | null>(null);
const asOfDate = ref<Dayjs | null>(null);

const counts = computed(() =>
  rosterCounts({
    auxiliaryCount: view.value?.auxiliaryCount ?? 0,
    primaryCount: view.value?.primaryCount ?? 0,
  }),
);
const echoed = computed(() => echoedAsOfDate(view.value?.asOfDate));

const columns = computed(() => [
  {
    dataIndex: 'studentName',
    key: 'studentName',
    title: $t('page.clazz.listDetail.roster.columns.name'),
    width: 140,
  },
  {
    dataIndex: 'membershipType',
    key: 'membershipType',
    title: $t('page.clazz.listDetail.roster.columns.membershipType'),
    width: 110,
  },
  {
    dataIndex: 'validFrom',
    key: 'validFrom',
    title: $t('page.clazz.listDetail.roster.columns.validFrom'),
    width: 120,
  },
  {
    dataIndex: 'validTo',
    key: 'validTo',
    title: $t('page.clazz.listDetail.roster.columns.validTo'),
    width: 120,
  },
  {
    dataIndex: 'effectiveEndDate',
    key: 'effectiveEndDate',
    title: $t('page.clazz.listDetail.roster.columns.effectiveEndDate'),
    width: 140,
  },
  {
    dataIndex: 'effectiveStatus',
    key: 'effectiveStatus',
    title: $t('page.clazz.listDetail.roster.columns.effectiveStatus'),
    width: 110,
  },
]);

const session = useAttendanceSession();
const inScope = ref(false);
const scopeFailed = ref(false);
const location = computed(() => {
  const roster = view.value;
  if (
    !roster ||
    !inScope.value ||
    roster.clazzId !== props.clazzId ||
    !parseAttendanceDate(roster.asOfDate)
  )
    return undefined;
  return {
    name: 'AttendanceDaily',
    query: {
      campusId: props.campusId,
      clazzId: props.clazzId,
      date: roster.asOfDate,
    },
  };
});
let sequence = 0;
async function loadRoster(): Promise<void> {
  const request = ++sequence;
  view.value = null;
  inScope.value = false;
  scopeFailed.value = false;
  if (!access.canReadRoster.value) return;
  if (
    session.context.value &&
    session.canReadDaily.value &&
    hasAttendanceScopeRole(access.accessCodes.value)
  ) {
    void getAttendanceAccessScopeApi()
      .then((scope) => {
        if (request === sequence)
          inScope.value =
            scope.campusId === props.campusId &&
            scope.clazzes.some((item) => item.clazzId === props.clazzId);
      })
      .catch(() => {
        if (request === sequence) scopeFailed.value = true;
      });
  }
  loading.value = true;
  failed.value = null;
  try {
    const result = await getClazzRosterApi(props.clazzId, {
      ...(asOfDate.value
        ? { asOfDate: asOfDate.value.format('YYYY-MM-DD') }
        : {}),
    });
    if (request !== sequence) return;
    if (result.clazzId !== props.clazzId) {
      failed.value = 'unknown';
      return;
    }
    view.value = result;
  } catch (error) {
    if (request !== sequence) return;
    const response = pickApiResponse(error);
    failed.value = classifyRosterError(response?.code);
    if (failed.value === 'unknown') {
      // 只有真·异常才弹 toast；`403` / `20002` 由区块内的告警条表达，不重复打扰
      message.error(
        resolveErrorMessage(
          response?.code,
          response?.msg,
          $t('page.clazz.listDetail.roster.loadFailed'),
        ),
      );
    }
    view.value = null;
  } finally {
    if (request === sequence) loading.value = false;
  }
}

function reload(): void {
  void loadRoster();
}

watch(
  [
    () => props.clazzId,
    () => props.campusId,
    access.canReadRoster,
    session.context,
    session.canReadDaily,
  ],
  reload,
  { immediate: true, flush: 'sync' },
);
</script>

<template>
  <Card
    class="mt-4"
    size="small"
    :title="$t('page.clazz.listDetail.rosterTitle')"
  >
    <template #extra>
      <Space>
        <RouterLink v-if="location" class="text-primary" :to="location">
          {{ $t('academic.daily') }}
        </RouterLink>
        <DatePicker
          v-model:value="asOfDate"
          :disabled="!access.canReadRoster.value"
          :placeholder="$t('page.clazz.listDetail.roster.asOfDateHint')"
          size="small"
          @change="reload"
        />
        <Button
          :disabled="!access.canReadRoster.value"
          :loading="loading"
          size="small"
          @click="reload"
        >
          {{ $t('page.clazz.common.refresh') }}
        </Button>
      </Space>
    </template>

    <!-- 缺 `enroll:roster:read`：不发 53（发了也只是 403） -->
    <Alert
      v-if="!access.canReadRoster.value"
      show-icon
      type="warning"
      :title="$t('page.enrollment.access.rosterDenied')"
    />

    <template v-else>
      <Alert
        v-if="failed"
        class="mb-3"
        show-icon
        :type="failed === 'denied' ? 'warning' : 'error'"
        :title="
          failed === 'denied'
            ? $t('page.enrollment.access.rosterDenied')
            : failed === 'notFound'
              ? $t('page.clazz.listDetail.roster.clazzNotFound')
              : $t('page.clazz.listDetail.roster.loadFailed')
        "
      >
        <template v-if="shouldOfferRetry(failed)" #action>
          <Button size="small" @click="reload">
            {{ $t('page.clazz.access.retry') }}
          </Button>
        </template>
      </Alert>

      <Spin v-else :spinning="loading">
        <div v-if="scopeFailed" class="text-muted-foreground">
          {{ $t('academic.scopeFailed') }}
        </div>
        <div class="mb-2 text-sm text-muted-foreground">
          <strong v-if="view" class="text-foreground">{{ campusName || campusId }} · {{ view.clazzName }} ·
          </strong>
          {{
            echoed
              ? $t('page.clazz.listDetail.roster.asOfDateEcho', {
                  date: echoed,
                })
              : $t('page.clazz.listDetail.roster.asOfDatePending')
          }}
          <!-- 两个计数分开显示，永不合并 -->
          ·
          {{
            $t('page.clazz.listDetail.roster.primaryCount', {
              count: String(counts.primary),
            })
          }}
          ·
          {{
            $t('page.clazz.listDetail.roster.auxiliaryCount', {
              count: String(counts.auxiliary),
            })
          }}
        </div>

        <Table
          v-if="view && view.items.length > 0"
          :columns="columns"
          :data-source="view.items"
          :pagination="false"
          :row-key="(row: ClazzRosterItem) => row.membershipId"
          :scroll="{ x: 900 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'studentId'">
              <span class="font-mono">{{ record.studentId }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'studentName'">
              <!--
                学籍缺失时后端返回 null 但**该行仍然返回**（名册不得比事实更少）
                ⇒ 显示占位而不是把这行藏掉。
              -->
              <RouterLink
                v-if="
                  access.canReadStudent.value &&
                  record.studentName &&
                  record.studentId
                "
                class="text-primary"
                :to="{
                  name: 'EnrollmentStudentDetail',
                  params: { studentId: record.studentId },
                }"
              >
                {{ record.studentName }}
              </RouterLink>
              <span v-else>{{ record.studentName ?? '—' }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'membershipType'">
              <Tag
                :color="
                  record.membershipType === 'PRIMARY' ? 'blue' : 'default'
                "
              >
                {{
                  record.membershipType === 'PRIMARY'
                    ? $t('page.enrollment.common.typePrimary')
                    : $t('page.enrollment.common.typeAuxiliary')
                }}
              </Tag>
            </template>
            <template v-else-if="column.dataIndex === 'validTo'">
              {{ record.validTo ?? $t('page.enrollment.common.openEnded') }}
            </template>
            <template v-else-if="column.dataIndex === 'effectiveEndDate'">
              {{ effectiveEndDateText(record.effectiveEndDate) }}
            </template>
            <template v-else-if="column.dataIndex === 'effectiveStatus'">
              {{
                record.effectiveStatus === 'ACTIVE'
                  ? $t('page.enrollment.common.effectiveActive')
                  : $t('page.enrollment.common.effectiveEnded')
              }}
            </template>
          </template>
        </Table>

        <Empty v-else :description="$t('page.clazz.listDetail.roster.empty')" />
      </Spin>
    </template>
  </Card>
</template>
