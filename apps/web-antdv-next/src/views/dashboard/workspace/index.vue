<script lang="ts" setup>
import type { AttendanceTodayOverview } from '#/api/attendance';

import { computed, nextTick, onActivated, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';

import { IconifyIcon } from '@vben/icons';
import { useAccessStore, useUserStore } from '@vben/stores';
import { getLayoutScrollElement } from '@vben/utils';

import { Alert, Button, Skeleton } from 'antdv-next';

import { getAttendanceTodayOverviewApi } from '#/api/attendance';
import { billingApi, getBillingCampuses } from '#/api/billing';
import { getCalendarRange, listCalendarCampuses } from '#/api/campus-calendar';
import { listUnassignedStudentsApi } from '#/api/enrollment';
import {
  BILLING_ACCESS,
  canOpenBillingPage,
  currentBillingCampus,
} from '#/features/billing/access';
import { formatMoney } from '#/features/billing/money';
import { useBillingRead } from '#/features/billing/useBillingRead';
import { usePendingBillingReceipts } from '#/features/billing/usePendingBillingReceipts';
import { $t } from '#/locales';
import { useAuthStore } from '#/store';
import { useCampusStore } from '#/store/campus';
import {
  KmpPageHeader,
  KmpStatePlaceholder,
  KmpStatusPill,
} from '#/ui2/components';

import {
  billingRecordQuery,
  readAttendanceOverview,
  summarizeOverview,
  upcomingRange,
} from './workspace-overview';
import { getWorkspaceShortcuts, setupSteps } from './workspace-shortcuts';

defineOptions({ name: 'Workspace' });

const currentCampus = useCampusStore();

const access = useAccessStore();
const auth = useAuthStore();
const title = ref<HTMLElement>();
const content = ref<HTMLElement>();
const groups = computed(() => {
  const shortcuts = new Map<string, ReturnType<typeof getWorkspaceShortcuts>>();
  for (const shortcut of getWorkspaceShortcuts(access)) {
    const group = shortcuts.get(shortcut.group);
    if (group) group.push(shortcut);
    else shortcuts.set(shortcut.group, [shortcut]);
  }
  return [...shortcuts];
});
const user = useUserStore();
const workspace = computed(() =>
  access.getWorkspace(access.currentTenantId ?? ''),
);
const ready = computed(() =>
  access.currentTenantId &&
  access.isAccessChecked &&
  !auth.switchingTenant &&
  !auth.failedTenantId &&
  user.userInfo?.userId
    ? JSON.stringify([
        access.currentTenantId,
        currentCampus.campusId,
        user.userInfo.userId,
        access.accessCodes.toSorted(),
      ])
    : undefined,
);
const has = (code: string) => access.accessCodes.includes(code);
const shortcuts = computed(() => groups.value.flatMap(([, items]) => items));
const billingPaths = [
  ['BillingCharge', '/billing/charge'],
  ['BillingRecords', '/billing/records'],
  ['BillingStudents', '/billing/students'],
  ['BillingDeposits', '/billing/deposits'],
  ['BillingMonthly', '/billing/monthly'],
  ['BillingSettings', '/billing/settings'],
] as const;
const setup = computed(() =>
  setupSteps(shortcuts.value.filter((item) => canShowShortcut(item.path))),
);
const platform = computed(() =>
  shortcuts.value.filter((item) => item.group === 'platform'),
);
function canShowShortcut(path: string) {
  if (path === '/attendance/daily') return !attendanceDenied.value;
  if (!path.startsWith('/billing/')) return true;
  const page = billingPaths.find(([, target]) => path === target)?.[0];
  return Boolean(
    page && campus.value && canOpenBillingPage(page, campus.value.permissions),
  );
}
const dailyGroups = computed(() =>
  groups.value.flatMap(([group, items]) => {
    const links = items.filter(
      (item) =>
        item.group !== 'platform' &&
        !setup.value.includes(item) &&
        canShowShortcut(item.path),
    );
    return links.length > 0 ? [[group, links] as const] : [];
  }),
);
const hasPath = (path: string) =>
  shortcuts.value.some((item) => item.path === path);
const attendanceKey = computed(() =>
  ready.value &&
  currentCampus.campusId &&
  hasPath('/attendance/daily') &&
  has('attendance:scope:read') &&
  has('attendance:day:read') &&
  (has('attendance:campus:manage') || has('attendance:clazz:maintain'))
    ? ready.value
    : undefined,
);
const attendance = useBillingRead(attendanceKey, () =>
  readAttendanceOverview(
    () => getAttendanceTodayOverviewApi(currentCampus.campusId),
    currentCampus.campusId,
  ),
);
const attendanceDenied = computed(
  () => attendance.value.value === null && !attendance.failed.value,
);
const overview = computed(() =>
  attendance.failed.value ? undefined : attendance.value.value,
);
const summary = computed(() =>
  overview.value ? summarizeOverview(overview.value) : undefined,
);
const studentKey = computed(() =>
  ready.value &&
  hasPath('/enrollment/student') &&
  overview.value?.scope === 'CAMPUS'
    ? ready.value
    : undefined,
);
const unassigned = useBillingRead(studentKey, () =>
  listUnassignedStudentsApi({ page: 1, size: 1 }),
);
const studentTotal = computed(() =>
  unassigned.failed.value || unassigned.loading.value
    ? undefined
    : unassigned.value.value?.total,
);
const billingKey = computed(() =>
  ready.value &&
  currentCampus.campusId &&
  billingPaths.some(([, path]) => hasPath(path))
    ? ready.value
    : undefined,
);
const billing = useBillingRead(billingKey, getBillingCampuses);
const campus = computed(() =>
  billing.failed.value || billing.loading.value
    ? undefined
    : currentBillingCampus(billing.value.value, currentCampus.campusId),
);
const recordKey = computed(() =>
  ready.value &&
  campus.value &&
  campus.value.permissions.includes(BILLING_ACCESS.record) &&
  hasPath('/billing/records')
    ? JSON.stringify([ready.value, campus.value.id, campus.value.today])
    : undefined,
);
const receipts = usePendingBillingReceipts(() => campus.value?.id ?? '');
const pendingCount = computed(() => {
  const count = receipts.pending.value.length;
  return receipts.storageFailed.value ? undefined : count;
});
const records = useBillingRead(recordKey, () => {
  const target = campus.value;
  if (!target) {
    return Promise.reject(new Error('No billing campus selected'));
  }
  return billingApi(target.id).records({
    from: target.today,
    to: target.today,
    status: 'VALID',
    page: 0,
    size: 1,
  });
});
const money = computed(() =>
  records.failed.value || records.loading.value
    ? undefined
    : records.value.value?.totals.receivedCents,
);
const receiptPath = computed(() => {
  if (!campus.value) return undefined;
  const permissions = campus.value.permissions;
  return billingPaths.find(
    ([page, path]) => hasPath(path) && canOpenBillingPage(page, permissions),
  )?.[1];
});
const calendarKey = computed(() =>
  ready.value && overview.value && has('org:calendar:read')
    ? JSON.stringify([
        ready.value,
        overview.value.campusId,
        overview.value.today,
      ])
    : undefined,
);
const calendar = useBillingRead(calendarKey, async (key) => {
  const target = overview.value;
  if (!target) return undefined;
  const signal = new AbortController().signal;
  const calendarCampuses = await listCalendarCampuses(signal);
  const allowed = calendarCampuses.find(
    (item) => item.campusId === target.campusId && item.canRead,
  );
  if (!allowed || key !== calendarKey.value) return undefined;
  return getCalendarRange(target.campusId, upcomingRange(target.today), signal);
});
const enhanced = computed(() =>
  Boolean(attendanceKey.value || billingKey.value),
);
const showBillingCampusCard = computed(
  () => Boolean(billingKey.value) && !campus.value,
);
const showTodos = computed(
  () =>
    overview.value?.scope === 'CAMPUS' ||
    Boolean(studentKey.value) ||
    Boolean(campus.value && receiptPath.value),
);
const showClassProgress = computed(() =>
  Boolean(summary.value && overview.value?.clazzes.length),
);
const hasLeftColumn = computed(() => showTodos.value || showClassProgress.value);
const showMetricStrip = computed(
  () =>
    (overview.value?.scope === 'CAMPUS' && Boolean(summary.value)) ||
    Boolean(recordKey.value) ||
    showBillingCampusCard.value,
);
const headerTitle = computed(() =>
  workspace.value?.employeeName
    ? $t('workspace.hello', { name: workspace.value.employeeName })
    : workspace.value?.platformAdmin
      ? $t('page.institutionNode.platform')
      : $t('page.dashboard.workspace'),
);
const headerSubtitle = computed(() => {
  const parts = [
    currentCampus.campusName || workspace.value?.tenantName,
    overview.value?.today ?? campus.value?.today,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
});
const primaryQuickAction = computed(() => {
  if (
    hasPath('/billing/charge') &&
    campus.value &&
    canOpenBillingPage('BillingCharge', campus.value.permissions)
  ) {
    const item = shortcuts.value.find((entry) => entry.path === '/billing/charge');
    if (item) {
      return {
        label: $t(item.name),
        path: item.path,
        to: { path: item.path, query: { campus: campus.value.id } },
      };
    }
  }
  if (
    overview.value?.scope === 'CLAZZ' &&
    hasPath('/attendance/daily') &&
    canShowShortcut('/attendance/daily')
  ) {
    return {
      label: $t(
        has('attendance:day:manage')
          ? 'workspace.signIn'
          : 'workspace.viewPending',
      ),
      path: '/attendance/daily',
      to: {
        path: '/attendance/daily',
        query: {
          campusId: overview.value.campusId,
          date: overview.value.today,
        },
      },
    };
  }
  return undefined;
});
const hasNoTodos = computed(
  () =>
    (overview.value?.scope !== 'CAMPUS' ||
      (Boolean(summary.value) && !summary.value?.unfinished)) &&
    (!studentKey.value || studentTotal.value === '0') &&
    (!billingKey.value ||
      !receiptPath.value ||
      (Boolean(campus.value) && pendingCount.value === 0)),
);

const allOpen = ref(false);
const onlyPending = ref(false);
const moreClasses = ref(false);
const todoOpen = ref(false);
const displayedClasses = computed(() => {
  const classes = summary.value?.classes ?? [];
  return (
    onlyPending.value
      ? classes.filter((item) => item.summary.pendingCount > 0)
      : classes
  ).slice(0, moreClasses.value ? undefined : 5);
});
const quick = computed(() => {
  const preferred = [
    '/enrollment/admissions',
    '/enrollment/student',
    '/attendance/daily',
    '/billing/charge',
    '/billing/records',
    '/org/calendar',
  ];
  return [
    ...preferred
      .filter((path) => canShowShortcut(path))
      .flatMap((path) => shortcuts.value.filter((item) => item.path === path)),
    ...shortcuts.value.filter(
      (item) =>
        item.group !== 'platform' &&
        item.group !== 'administration' &&
        !preferred.includes(item.path) &&
        canShowShortcut(item.path),
    ),
  ].slice(0, 6);
});

const SHORTCUT_ICONS: Record<string, string> = {
  '/attendance/daily': 'lucide:calendar-check',
  '/billing/charge': 'lucide:receipt-text',
  '/billing/deposits': 'lucide:piggy-bank',
  '/billing/monthly': 'lucide:bar-chart-3',
  '/billing/records': 'lucide:file-spreadsheet',
  '/billing/settings': 'lucide:sliders-horizontal',
  '/billing/students': 'lucide:wallet',
  '/clazz/list': 'lucide:graduation-cap',
  '/clazz/term': 'lucide:book-open',
  '/enrollment/admissions': 'lucide:user-plus',
  '/enrollment/guardian': 'lucide:users',
  '/enrollment/student': 'lucide:contact-round',
  '/org/calendar': 'lucide:calendar-days',
  '/org/campus': 'lucide:building-2',
  '/permission/roles': 'lucide:shield-check',
  '/staffing/employee': 'lucide:id-card',
};

function shortcutIcon(path: string) {
  return SHORTCUT_ICONS[path] ?? 'lucide:compass';
}

function classConfirmedCount(row: AttendanceTodayOverview['clazzes'][number]) {
  return Math.max(0, row.summary.expectedCount - row.summary.pendingCount);
}

function classProgressPct(row: AttendanceTodayOverview['clazzes'][number]) {
  const expected = row.summary.expectedCount;
  if (!expected) return 0;
  return Math.min(100, Math.round((classConfirmedCount(row) * 100) / expected));
}

function classStatusMeta(
  row: AttendanceTodayOverview['clazzes'][number],
): { label: string; tone: 'neutral' | 'success' | 'warning' } {
  if (!overview.value?.calendarDay.attendanceDay) {
    return { label: $t('workspace.restDay'), tone: 'neutral' };
  }
  if (!row.summary.expectedCount) {
    return { label: $t('workspace.noExpected'), tone: 'neutral' };
  }
  if (row.summary.pendingCount) {
    return { label: $t('workspace.incomplete'), tone: 'warning' };
  }
  return { label: $t('workspace.complete'), tone: 'success' };
}

function attendanceTarget(clazzId: string, pending = false) {
  return {
    path: '/attendance/daily',
    query: {
      campusId: overview.value?.campusId,
      clazzId,
      date: overview.value?.today,
      ...(pending ? { status: 'pending' } : {}),
    },
  };
}
function refresh() {
  attendance.refresh();
  unassigned.refresh();
  billing.refresh();
  records.refresh();
  calendar.refresh();
  receipts.refresh();
}
let lastPath: string | undefined;
let lastScroll = 0;

watch(
  () => access.currentTenantId,
  () => {
    allOpen.value = false;
    onlyPending.value = false;
    moreClasses.value = false;
    todoOpen.value = false;
    lastPath = undefined;
    lastScroll = 0;
  },
);

function rememberShortcut(path: string) {
  lastPath = path;
  lastScroll = getLayoutScrollElement()?.scrollTop ?? 0;
}

function retrySwitch() {
  if (auth.failedTenantId) void auth.switchTenant(auth.failedTenantId);
}

async function restoreFocus() {
  await nextTick();
  requestAnimationFrame(() => {
    if (!content.value?.isConnected) return;
    const link = [
      ...content.value.querySelectorAll<HTMLElement>('[data-shortcut]'),
    ].find((item) => item.dataset.shortcut === lastPath);
    (link ?? title.value)?.focus({ preventScroll: true });
    getLayoutScrollElement()?.scrollTo({ top: link ? lastScroll : 0 });
  });
}

onMounted(restoreFocus);
onActivated(() => {
  refresh();
  void restoreFocus();
});
</script>

<template>
  <div ref="content" class="kmp-ws-page @container">
    <div ref="title" tabindex="-1" class="kmp-ws-focus-anchor">
      <KmpPageHeader :title="headerTitle" :subtitle="headerSubtitle">
        <template #actions>
          <KmpStatusPill
            v-if="enhanced && overview"
            :tone="overview.calendarDay.attendanceDay ? 'success' : 'neutral'"
            :label="
              $t(
                overview.calendarDay.attendanceDay
                  ? 'workspace.attendanceDay'
                  : 'workspace.restDay',
              )
            "
          />
          <RouterLink
            v-if="enhanced && primaryQuickAction"
            class="kmp-ws-primary-link kmp-focus-ring"
            :to="primaryQuickAction.to"
            :data-shortcut="`header-${primaryQuickAction.path}`"
            @click="rememberShortcut(`header-${primaryQuickAction.path}`)"
          >
            {{ primaryQuickAction.label }}
          </RouterLink>
          <Button v-if="enhanced" @click="refresh">
            {{ $t('workspace.refresh') }}
          </Button>
        </template>
      </KmpPageHeader>
    </div>

    <div class="kmp-ws-stack">
      <Skeleton
        v-if="
          auth.switchingTenant ||
          (!access.isAccessChecked && !auth.failedTenantId)
        "
        active
      />
      <Alert
        v-else-if="auth.failedTenantId"
        type="error"
        :message="$t('page.institutionNode.switchFailed')"
        show-icon
      >
        <template #action>
          <Button size="small" @click="retrySwitch">
            {{ $t('page.institutionNode.retry') }}
          </Button>
        </template>
      </Alert>
      <template v-else-if="groups.length">
        <template v-if="enhanced">
          <div
            v-if="
              attendanceDenied ||
              attendance.failed.value ||
              attendance.loading.value ||
              (overview && !overview.clazzes.length)
            "
            class="kmp-ws-alerts"
          >
            <Alert
              v-if="attendanceDenied"
              show-icon
              type="info"
              :message="$t('attendance.page.forbidden')"
            />
            <Alert
              v-if="attendance.failed.value"
              show-icon
              type="warning"
              :message="$t('workspace.attendanceUnavailable')"
            >
              <template #action>
                <Button size="small" @click="attendance.refresh">
                  {{ $t('workspace.retry') }}
                </Button>
              </template>
            </Alert>
            <Alert
              v-if="attendance.loading.value"
              type="info"
              :message="$t('workspace.loading')"
            />
            <Alert
              v-if="overview && !overview.clazzes.length"
              type="info"
              :message="$t('workspace.noClasses')"
            />
          </div>

          <section
            v-if="showMetricStrip"
            aria-label="关键指标概览"
            class="kmp-ws-metric-strip"
            data-testid="kmp-metric-strip"
          >
            <template v-if="overview?.scope === 'CAMPUS' && summary">
              <div
                class="kmp-ws-metric-cell"
                data-testid="kmp-metric-item-students"
              >
                <div class="kmp-ws-metric-head">
                  <span class="kmp-ws-metric-label">
                    {{ $t('workspace.students') }}
                  </span>
                  <RouterLink
                    v-if="studentKey && studentTotal && studentTotal !== '0'"
                    class="kmp-ws-metric-link kmp-focus-ring"
                    :to="{
                      path: '/enrollment/student',
                      query: { status: 'ACTIVE', primaryState: 'UNASSIGNED' },
                    }"
                    data-shortcut="metric-unassigned"
                    @click="rememberShortcut('metric-unassigned')"
                  >
                    {{ $t('workspace.viewStudents') }} →
                  </RouterLink>
                </div>
                <div class="kmp-ws-metric-value kmp-tabular">
                  {{ summary.students }}
                </div>
                <div class="kmp-ws-metric-sub kmp-tabular">
                  {{ $t('workspace.primary') }}
                </div>
              </div>

              <div
                class="kmp-ws-metric-cell"
                data-testid="kmp-metric-item-present"
              >
                <div class="kmp-ws-metric-head">
                  <span class="kmp-ws-metric-label">
                    {{ $t('workspace.present') }}
                  </span>
                  <RouterLink
                    v-if="canShowShortcut('/attendance/daily')"
                    class="kmp-ws-metric-link kmp-focus-ring"
                    :to="{
                      path: '/attendance/daily',
                      query: {
                        campusId: overview.campusId,
                        date: overview.today,
                      },
                    }"
                    data-shortcut="metric-attendance"
                    @click="rememberShortcut('metric-attendance')"
                  >
                    {{ $t('workspace.signIn') }} →
                  </RouterLink>
                </div>
                <div class="kmp-ws-metric-value kmp-tabular">
                  {{ summary.present }}
                  <span class="kmp-ws-metric-denom">
                    / {{ summary.expected }}
                  </span>
                </div>
                <div class="kmp-ws-metric-sub kmp-tabular">
                  {{ $t('workspace.rate') }}
                  {{ summary.rate ? `${summary.rate}%` : '—' }}
                </div>
              </div>

              <div
                class="kmp-ws-metric-cell"
                data-testid="kmp-metric-item-pending"
              >
                <div class="kmp-ws-metric-head">
                  <span class="kmp-ws-metric-label">
                    {{ $t('workspace.pending') }}
                  </span>
                  <RouterLink
                    v-if="
                      summary.pending > 0 &&
                      summary.classes[0] &&
                      canShowShortcut('/attendance/daily')
                    "
                    class="kmp-ws-metric-link kmp-focus-ring"
                    :to="attendanceTarget(summary.classes[0].clazzId, true)"
                    data-shortcut="metric-pending"
                    @click="rememberShortcut('metric-pending')"
                  >
                    {{ $t('workspace.signIn') }} →
                  </RouterLink>
                </div>
                <div
                  class="kmp-ws-metric-value kmp-tabular"
                  :class="
                    summary.pending > 0
                      ? 'kmp-ws-metric-value--warning'
                      : 'kmp-ws-metric-value--success'
                  "
                >
                  {{ summary.pending }}
                </div>
                <div class="kmp-ws-metric-sub kmp-tabular">
                  {{
                    $t('workspace.unfinished', { count: summary.unfinished })
                  }}
                </div>
              </div>
            </template>

            <div
              v-if="recordKey"
              class="kmp-ws-metric-cell"
              data-testid="kmp-metric-item-received"
            >
              <div class="kmp-ws-metric-head">
                <span class="kmp-ws-metric-label">
                  {{ $t('workspace.received') }}
                </span>
                <RouterLink
                  v-if="campus && recordKey"
                  class="kmp-ws-metric-link kmp-focus-ring"
                  :to="{
                    path: '/billing/records',
                    query: billingRecordQuery(campus),
                  }"
                  data-shortcut="records-today"
                  @click="rememberShortcut('records-today')"
                >
                  {{ $t('workspace.todayRecords') }} →
                </RouterLink>
              </div>
              <div class="kmp-ws-metric-value kmp-tabular break-all">
                {{ money === undefined ? '—' : `¥${formatMoney(money)}` }}
              </div>
              <div class="kmp-ws-metric-sub kmp-tabular">
                <span>{{ campus?.name }} · {{ campus?.today }}</span>
                <Button
                  v-if="records.failed.value"
                  size="small"
                  class="ml-2"
                  @click="records.refresh"
                >
                  {{ $t('workspace.retry') }}
                </Button>
              </div>
            </div>

            <div
              v-if="showBillingCampusCard"
              class="kmp-ws-metric-cell"
              :class="
                overview?.scope === 'CAMPUS'
                  ? 'kmp-ws-metric-cell--full'
                  : ''
              "
              data-testid="kmp-metric-item-billing-campus"
            >
              <div class="kmp-ws-metric-head">
                <span class="kmp-ws-metric-label">
                  {{ $t('workspace.billingCampus') }}
                </span>
              </div>
              <div class="kmp-ws-metric-sub">
                <Button
                  v-if="billing.failed.value"
                  size="small"
                  @click="billing.refresh"
                >
                  {{ $t('workspace.retry') }}
                </Button>
                <span v-else>
                  {{
                    $t(
                      billing.loading.value
                        ? 'workspace.loading'
                        : 'workspace.noBillingCampus',
                    )
                  }}
                </span>
              </div>
            </div>
          </section>

          <div
            class="kmp-ws-main-grid"
            :class="{ 'kmp-ws-main-grid--single': !hasLeftColumn }"
          >
            <div v-if="hasLeftColumn" class="kmp-ws-col">
              <section
                v-if="showTodos"
                class="kmp-ws-panel"
                :class="overview?.scope === 'CLAZZ' ? 'order-2' : ''"
                data-testid="kmp-ws-todos"
              >
                <div class="kmp-ws-panel-head">
                  <h2 class="kmp-ws-panel-title">
                    {{ $t('workspace.todos') }}
                  </h2>
                </div>

                <div class="kmp-ws-todo-list">
                  <div
                    v-if="summary?.unfinished && overview?.scope === 'CAMPUS'"
                    class="kmp-ws-todo-block"
                  >
                    <div class="kmp-ws-todo-row">
                      <div class="kmp-ws-todo-left">
                        <span
                          aria-hidden="true"
                          class="kmp-ws-todo-dot kmp-ws-todo-dot--warning"
                        ></span>
                        <div class="kmp-ws-todo-body">
                          <div class="kmp-ws-todo-title kmp-tabular">
                            {{ $t('workspace.attendanceTodo') }} ·
                            {{
                              $t('workspace.unfinished', {
                                count: summary.unfinished,
                              })
                            }}
                          </div>
                          <div class="kmp-ws-todo-meta kmp-tabular">
                            {{ summary.pending }} {{ $t('workspace.people') }}
                            {{ $t('workspace.pending') }}
                          </div>
                        </div>
                      </div>
                      <div class="kmp-ws-todo-actions">
                        <RouterLink
                          v-if="summary.unfinished === 1"
                          class="kmp-ws-action-btn kmp-focus-ring"
                          :to="
                            attendanceTarget(summary.classes[0]!.clazzId, true)
                          "
                          data-shortcut="attendance-todo"
                          @click="rememberShortcut('attendance-todo')"
                        >
                          {{
                            $t(
                              has('attendance:day:manage')
                                ? 'workspace.signIn'
                                : 'workspace.viewClasses',
                            )
                          }}
                        </RouterLink>
                        <Button
                          v-else
                          size="small"
                          :aria-expanded="todoOpen"
                          @click="todoOpen = !todoOpen"
                        >
                          {{ $t('workspace.viewClasses') }}
                        </Button>
                      </div>
                    </div>

                    <div v-if="todoOpen" class="kmp-ws-todo-sublist">
                      <RouterLink
                        v-for="row in summary.classes.filter(
                          (item) => item.summary.pendingCount,
                        )"
                        :key="row.clazzId"
                        class="kmp-ws-todo-subrow kmp-focus-ring"
                        :to="attendanceTarget(row.clazzId, true)"
                        :data-shortcut="`todo-${row.clazzId}`"
                        @click="rememberShortcut(`todo-${row.clazzId}`)"
                      >
                        <span class="kmp-ws-todo-subname">
                          {{ row.displayName }}
                        </span>
                        <span class="kmp-ws-todo-submeta kmp-tabular">
                          {{ row.summary.pendingCount }}
                          {{ $t('workspace.pending') }} →
                        </span>
                      </RouterLink>
                    </div>
                  </div>

                  <div
                    v-if="studentKey && studentTotal !== '0'"
                    class="kmp-ws-todo-row"
                  >
                    <div class="kmp-ws-todo-left">
                      <span
                        aria-hidden="true"
                        class="kmp-ws-todo-dot kmp-ws-todo-dot--info"
                      ></span>
                      <div class="kmp-ws-todo-body">
                        <div class="kmp-ws-todo-title kmp-tabular">
                          {{ $t('workspace.unassigned') }} ·
                          {{ studentTotal ?? '—' }}
                        </div>
                        <div class="kmp-ws-todo-meta">
                          {{ currentCampus.campusName }} ·
                          {{ $t('workspace.unassignedFilter') }}
                        </div>
                      </div>
                    </div>
                    <div class="kmp-ws-todo-actions">
                      <Button
                        v-if="unassigned.failed.value"
                        size="small"
                        @click="unassigned.refresh"
                      >
                        {{ $t('workspace.retry') }}
                      </Button>
                      <RouterLink
                        v-else-if="studentTotal"
                        class="kmp-ws-action-btn kmp-focus-ring"
                        :to="{
                          path: '/enrollment/student',
                          query: {
                            status: 'ACTIVE',
                            primaryState: 'UNASSIGNED',
                          },
                        }"
                        data-shortcut="unassigned"
                        @click="rememberShortcut('unassigned')"
                      >
                        {{ $t('workspace.viewStudents') }}
                      </RouterLink>
                    </div>
                  </div>

                  <div
                    v-if="campus && receiptPath && pendingCount !== 0"
                    class="kmp-ws-todo-row"
                  >
                    <div class="kmp-ws-todo-left">
                      <span
                        aria-hidden="true"
                        class="kmp-ws-todo-dot"
                        :class="
                          pendingCount
                            ? 'kmp-ws-todo-dot--warning'
                            : 'kmp-ws-todo-dot--danger'
                        "
                      ></span>
                      <div class="kmp-ws-todo-body">
                        <div class="kmp-ws-todo-title kmp-tabular">
                          {{ $t('workspace.receipts') }} ·
                          {{ pendingCount ?? '—' }}
                        </div>
                        <div class="kmp-ws-todo-meta">
                          {{ campus.name }} · {{ $t('workspace.thisTab') }}
                          <span
                            v-if="pendingCount"
                            class="kmp-ws-todo-warn-note"
                          >
                            · {{ $t('workspace.noDuplicate') }}
                          </span>
                          <span v-else class="kmp-ws-todo-danger-note">
                            · {{ $t('workspace.storageFailed') }}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div class="kmp-ws-todo-actions">
                      <Button
                        v-if="!pendingCount"
                        size="small"
                        @click="receipts.refresh"
                      >
                        {{ $t('workspace.retry') }}
                      </Button>
                      <RouterLink
                        class="kmp-ws-action-btn kmp-focus-ring"
                        :to="{
                          path: receiptPath,
                          query: { campus: campus.id, focus: 'receipts' },
                        }"
                        data-shortcut="receipts"
                        @click="rememberShortcut('receipts')"
                      >
                        {{ $t('workspace.checkReceipts') }}
                      </RouterLink>
                    </div>
                  </div>

                  <div v-if="hasNoTodos" class="kmp-ws-todo-empty">
                    <span
                      aria-hidden="true"
                      class="kmp-ws-todo-empty-icon"
                    >
                      <IconifyIcon icon="lucide:check-circle-2" />
                    </span>
                    <span class="kmp-ws-todo-empty-text">
                      {{ $t('workspace.noTodos') }}
                    </span>
                  </div>
                </div>
              </section>

              <section
                v-if="showClassProgress && summary && overview"
                class="kmp-ws-panel"
                :class="overview.scope === 'CLAZZ' ? 'order-first' : ''"
                data-testid="kmp-ws-class-progress"
              >
                <div class="kmp-ws-panel-head">
                  <h2 class="kmp-ws-panel-title">
                    {{
                      $t(
                        overview.scope === 'CLAZZ'
                          ? 'workspace.myClasses'
                          : 'workspace.classProgress',
                      )
                    }}
                  </h2>
                  <Button
                    size="small"
                    :aria-pressed="onlyPending"
                    @click="onlyPending = !onlyPending"
                  >
                    {{
                      $t(
                        onlyPending
                          ? 'workspace.showAll'
                          : 'workspace.onlyPending',
                      )
                    }}
                  </Button>
                </div>

                <div class="kmp-ws-progress-list">
                  <div
                    v-for="row in displayedClasses"
                    :key="row.clazzId"
                    class="kmp-ws-progress-row"
                  >
                    <div class="kmp-ws-progress-top">
                      <div class="kmp-ws-progress-name-wrap">
                        <span class="kmp-ws-progress-name">
                          {{ row.displayName }}
                        </span>
                        <KmpStatusPill
                          :tone="classStatusMeta(row).tone"
                          :label="classStatusMeta(row).label"
                        />
                      </div>
                      <div class="kmp-ws-progress-actions">
                        <RouterLink
                          v-if="row.summary.pendingCount"
                          class="kmp-ws-action-btn kmp-focus-ring"
                          :to="attendanceTarget(row.clazzId, true)"
                          :aria-label="`${row.displayName} ${$t(has('attendance:day:manage') ? 'workspace.signIn' : 'workspace.viewPending')}`"
                          :data-shortcut="`pending-${row.clazzId}`"
                          @click="rememberShortcut(`pending-${row.clazzId}`)"
                        >
                          {{
                            $t(
                              has('attendance:day:manage')
                                ? 'workspace.signIn'
                                : 'workspace.viewPending',
                            )
                          }}
                        </RouterLink>
                        <RouterLink
                          class="kmp-ws-inline-link kmp-focus-ring"
                          :to="attendanceTarget(row.clazzId)"
                          :aria-label="`${row.displayName} ${$t('workspace.allClass')}`"
                          :data-shortcut="`class-${row.clazzId}`"
                          @click="rememberShortcut(`class-${row.clazzId}`)"
                        >
                          {{ $t('workspace.allClass') }}
                        </RouterLink>
                      </div>
                    </div>

                    <div class="kmp-ws-progress-bar-wrap">
                      <div
                        class="kmp-ws-progress-track"
                        role="progressbar"
                        :aria-valuenow="classProgressPct(row)"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        :aria-label="`${row.displayName} 考勤进度`"
                      >
                        <div
                          class="kmp-ws-progress-fill"
                          :class="{
                            'is-done':
                              row.summary.expectedCount > 0 &&
                              row.summary.pendingCount === 0,
                          }"
                          :style="{ width: `${classProgressPct(row)}%` }"
                        ></div>
                      </div>
                      <span class="kmp-ws-progress-ratio kmp-tabular">
                        {{ classConfirmedCount(row) }} /
                        {{ row.summary.expectedCount }} ·
                        <strong>{{ classProgressPct(row) }}%</strong>
                      </span>
                    </div>

                    <div class="kmp-ws-progress-detail kmp-tabular">
                      {{ $t('workspace.present') }}
                      {{ row.summary.presentCount }}/{{
                        row.summary.expectedCount
                      }}
                      · {{ $t('workspace.leave') }} {{ row.summary.leaveCount }}
                      · {{ $t('workspace.pending') }}
                      {{ row.summary.pendingCount }}
                    </div>
                  </div>

                  <div
                    v-if="onlyPending && !displayedClasses.length"
                    class="kmp-ws-todo-empty"
                  >
                    <span class="kmp-ws-todo-empty-text">
                      {{ $t('workspace.noPending') }}
                    </span>
                    <Button
                      size="small"
                      type="link"
                      @click="onlyPending = false"
                    >
                      {{ $t('workspace.showAll') }}
                    </Button>
                  </div>
                </div>

                <div
                  v-if="summary.classes.length > 5"
                  class="kmp-ws-panel-foot"
                >
                  <Button
                    size="small"
                    type="link"
                    :aria-expanded="moreClasses"
                    @click="moreClasses = !moreClasses"
                  >
                    {{
                      $t(moreClasses ? 'workspace.collapse' : 'workspace.expand')
                    }}
                  </Button>
                </div>
              </section>
            </div>

            <div class="kmp-ws-col">
              <section
                class="kmp-ws-panel"
                data-testid="kmp-ws-quick-commands"
              >
                <div class="kmp-ws-panel-head">
                  <h2 class="kmp-ws-panel-title">
                    {{ $t('workspace.quick') }}
                  </h2>
                  <Button
                    size="small"
                    type="link"
                    :aria-expanded="allOpen"
                    @click="allOpen = !allOpen"
                  >
                    {{ $t('workspace.allEntries') }}
                  </Button>
                </div>

                <div class="kmp-ws-quick-grid">
                  <RouterLink
                    v-for="item in quick"
                    :key="item.path"
                    :to="
                      item.path === '/billing/charge' &&
                      campus &&
                      canOpenBillingPage('BillingCharge', campus.permissions)
                        ? { path: item.path, query: { campus: campus.id } }
                        : item.path
                    "
                    :data-shortcut="item.path"
                    class="kmp-ws-quick-tile kmp-focus-ring"
                    @click="rememberShortcut(item.path)"
                  >
                    <span class="kmp-ws-quick-tile-left">
                      <span aria-hidden="true" class="kmp-ws-quick-icon">
                        <IconifyIcon :icon="shortcutIcon(item.path)" />
                      </span>
                      <span class="kmp-ws-quick-name">{{ $t(item.name) }}</span>
                    </span>
                    <span aria-hidden="true" class="kmp-ws-quick-arrow">→</span>
                  </RouterLink>
                </div>
              </section>

              <section
                v-if="
                  calendarKey &&
                  (calendar.value.value ||
                    calendar.loading.value ||
                    calendar.failed.value)
                "
                class="kmp-ws-panel"
                data-testid="kmp-ws-calendar"
              >
                <div class="kmp-ws-panel-head">
                  <h2 class="kmp-ws-panel-title">
                    {{ $t('workspace.calendar') }}
                  </h2>
                  <span class="kmp-ws-panel-meta">
                    {{ currentCampus.campusName || workspace?.tenantName }}
                  </span>
                </div>

                <div v-if="calendar.failed.value" class="kmp-ws-calendar-state">
                  <Button size="small" @click="calendar.refresh">
                    {{ $t('workspace.retry') }}
                  </Button>
                </div>
                <div
                  v-else-if="calendar.loading.value"
                  class="kmp-ws-calendar-state"
                >
                  <Skeleton active :paragraph="{ rows: 3 }" />
                </div>
                <div v-else class="kmp-ws-calendar-list">
                  <div
                    v-for="day in calendar.value.value?.days"
                    :key="day.date"
                    class="kmp-ws-calendar-row"
                  >
                    <span class="kmp-ws-calendar-date kmp-tabular">
                      {{ day.date }}
                    </span>
                    <KmpStatusPill
                      :tone="
                        day.effective.state === 'REST' ? 'neutral' : 'info'
                      "
                      :label="
                        $t(
                          day.effective.state === 'REST'
                            ? 'workspace.rest'
                            : 'workspace.normal',
                        )
                      "
                    />
                    <span
                      v-if="day.effective.description"
                      class="kmp-ws-calendar-desc"
                    >
                      {{ day.effective.description }}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </template>

        <section v-if="setup.length" class="kmp-ws-panel">
          <div class="kmp-ws-panel-head">
            <h2 class="kmp-ws-panel-title">{{ $t('entry.setup') }}</h2>
          </div>
          <p class="kmp-ws-panel-hint">{{ $t('entry.setupHint') }}</p>
          <div class="kmp-ws-chip-list">
            <RouterLink
              v-for="(item, i) in setup"
              :key="item.path"
              :to="item.path"
              :data-shortcut="item.path"
              class="kmp-ws-step-chip kmp-focus-ring"
              @click="rememberShortcut(item.path)"
            >
              <span class="kmp-ws-step-num kmp-tabular">{{ i + 1 }}</span>
              <span>{{ $t(item.name) }}</span>
            </RouterLink>
          </div>
        </section>

        <template v-if="!enhanced || allOpen">
          <section
            v-for="[group, groupShortcuts] in dailyGroups"
            :key="group"
            class="kmp-ws-panel"
          >
            <div class="kmp-ws-panel-head">
              <h2 class="kmp-ws-panel-title">
                {{ $t(`page.dashboard.groups.${group}`) }}
              </h2>
            </div>
            <ul class="kmp-ws-all-grid">
              <li v-for="shortcut in groupShortcuts" :key="shortcut.path">
                <RouterLink
                  :to="shortcut.path"
                  :data-shortcut="shortcut.path"
                  class="kmp-ws-quick-tile kmp-focus-ring"
                  @click="rememberShortcut(shortcut.path)"
                >
                  <span class="kmp-ws-quick-tile-left">
                    <span aria-hidden="true" class="kmp-ws-quick-icon">
                      <IconifyIcon :icon="shortcutIcon(shortcut.path)" />
                    </span>
                    <span class="kmp-ws-quick-name">
                      {{ $t(shortcut.name) }}
                    </span>
                  </span>
                  <span aria-hidden="true" class="kmp-ws-quick-arrow">→</span>
                </RouterLink>
              </li>
            </ul>
          </section>
        </template>

        <section v-if="platform.length" class="kmp-ws-panel">
          <div class="kmp-ws-panel-head">
            <h2 class="kmp-ws-panel-title">
              {{ $t('page.dashboard.groups.platform') }}
            </h2>
          </div>
          <p class="kmp-ws-panel-hint">{{ $t('entry.platformHint') }}</p>
          <div class="kmp-ws-chip-list">
            <RouterLink
              v-for="item in platform"
              :key="item.path"
              :to="item.path"
              :data-shortcut="item.path"
              class="kmp-ws-step-chip kmp-focus-ring"
              @click="rememberShortcut(item.path)"
            >
              <span>{{ $t(item.name) }}</span>
              <span aria-hidden="true" class="kmp-ws-quick-arrow">→</span>
            </RouterLink>
          </div>
        </section>
      </template>

      <KmpStatePlaceholder
        v-else
        mode="empty"
        title="当前校区暂无可用任务"
        description="请从顶部切换校区或联系管理员获取业务权限。"
      />
    </div>
  </div>
</template>

<style scoped>
.kmp-ws-page {
  padding: 20px 24px 32px;
  min-height: 100%;
}

.kmp-ws-focus-anchor:focus {
  outline: none;
}

.kmp-ws-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.kmp-ws-alerts {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.kmp-ws-primary-link {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  border-radius: 6px;
  background: var(--kmp-primary);
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 120ms ease;
}

.kmp-ws-primary-link:hover {
  background: var(--kmp-primary-hover);
  color: #ffffff;
}

/* Metric Strip */
.kmp-ws-metric-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
  overflow: hidden;
}

.kmp-ws-metric-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 13px 16px;
  border-right: 1px solid var(--kmp-border-subtle);
  border-bottom: 1px solid var(--kmp-border-subtle);
  min-width: 0;
}

.kmp-ws-metric-cell:last-child {
  border-right: none;
}

.kmp-ws-metric-cell--full {
  grid-column: 1 / -1;
  border-right: none;
}

.kmp-ws-metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.kmp-ws-metric-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kmp-ws-metric-link {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-primary-text);
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
}

.kmp-ws-metric-link:hover {
  text-decoration: underline;
}

.kmp-ws-metric-value {
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--kmp-text-primary);
}

.kmp-ws-metric-value--warning {
  color: var(--kmp-status-warning-fg);
}

.kmp-ws-metric-value--success {
  color: var(--kmp-status-success-fg);
}

.kmp-ws-metric-denom {
  font-size: 14px;
  font-weight: 500;
  color: var(--kmp-text-muted);
}

.kmp-ws-metric-sub {
  display: flex;
  align-items: center;
  font-size: 12px;
  color: var(--kmp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Main 2-column layout */
.kmp-ws-main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

@container (min-width: 960px) {
  .kmp-ws-main-grid {
    grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  }

  .kmp-ws-main-grid--single {
    grid-template-columns: minmax(0, 1fr);
  }

  .kmp-ws-metric-cell {
    border-bottom: none;
  }
}

.kmp-ws-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

/* Shared Panel */
.kmp-ws-panel {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-elevated);
  overflow: hidden;
}

.kmp-ws-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-ws-panel-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--kmp-text-primary);
}

.kmp-ws-panel-meta {
  font-size: 12px;
  color: var(--kmp-text-muted);
}

.kmp-ws-panel-hint {
  margin: 0;
  padding: 10px 16px 0;
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.kmp-ws-panel-foot {
  padding: 6px 12px;
  border-top: 1px solid var(--kmp-border-subtle);
}

/* Todo Queue */
.kmp-ws-todo-list {
  display: flex;
  flex-direction: column;
}

.kmp-ws-todo-block {
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-ws-todo-block:last-child {
  border-bottom: none;
}

.kmp-ws-todo-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--kmp-border-subtle);
  transition: background-color 120ms ease;
}

.kmp-ws-todo-block .kmp-ws-todo-row {
  border-bottom: none;
}

.kmp-ws-todo-row:last-child {
  border-bottom: none;
}

.kmp-ws-todo-row:hover {
  background: var(--kmp-bg-hover);
}

.kmp-ws-todo-left {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  flex: 1 1 220px;
}

.kmp-ws-todo-dot {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  margin-top: 6px;
  flex-shrink: 0;
}

.kmp-ws-todo-dot--warning {
  background: var(--kmp-status-warning-dot);
}

.kmp-ws-todo-dot--info {
  background: var(--kmp-status-info-dot);
}

.kmp-ws-todo-dot--danger {
  background: var(--kmp-status-danger-dot);
}

.kmp-ws-todo-body {
  min-width: 0;
}

.kmp-ws-todo-title {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--kmp-text-primary);
}

.kmp-ws-todo-meta {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--kmp-text-muted);
}

.kmp-ws-todo-warn-note {
  color: var(--kmp-status-warning-fg);
}

.kmp-ws-todo-danger-note {
  color: var(--kmp-status-danger-fg);
}

.kmp-ws-todo-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.kmp-ws-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--kmp-border-strong);
  background: var(--kmp-bg-canvas);
  color: var(--kmp-text-primary);
  font-size: 12.5px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.kmp-ws-action-btn:hover {
  background: var(--kmp-bg-hover);
  border-color: var(--kmp-primary);
  color: var(--kmp-primary-text);
}

.kmp-ws-inline-link {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--kmp-primary-text);
  text-decoration: none;
  white-space: nowrap;
}

.kmp-ws-inline-link:hover {
  text-decoration: underline;
}

.kmp-ws-todo-sublist {
  display: flex;
  flex-direction: column;
  background: var(--kmp-bg-subtle);
  border-top: 1px solid var(--kmp-border-subtle);
}

.kmp-ws-todo-subrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px 8px 33px;
  border-bottom: 1px solid var(--kmp-border-subtle);
  text-decoration: none;
  font-size: 12.5px;
  color: var(--kmp-text-primary);
  transition: background-color 120ms ease;
}

.kmp-ws-todo-subrow:last-child {
  border-bottom: none;
}

.kmp-ws-todo-subrow:hover {
  background: var(--kmp-bg-hover);
}

.kmp-ws-todo-subname {
  font-weight: 500;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kmp-ws-todo-submeta {
  color: var(--kmp-primary-text);
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
}

.kmp-ws-todo-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 16px;
  color: var(--kmp-text-muted);
  font-size: 13px;
}

.kmp-ws-todo-empty-icon {
  display: inline-flex;
  color: var(--kmp-status-success-dot);
  font-size: 16px;
}

.kmp-ws-todo-empty-text {
  color: var(--kmp-text-secondary);
}

/* Class Attendance Progress */
.kmp-ws-progress-list {
  display: flex;
  flex-direction: column;
}

.kmp-ws-progress-row {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--kmp-border-subtle);
  transition: background-color 120ms ease;
}

.kmp-ws-progress-row:last-child {
  border-bottom: none;
}

.kmp-ws-progress-row:hover {
  background: var(--kmp-bg-hover);
}

.kmp-ws-progress-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kmp-ws-progress-name-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.kmp-ws-progress-name {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  word-break: break-word;
}

.kmp-ws-progress-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.kmp-ws-progress-bar-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.kmp-ws-progress-track {
  flex: 1 1 auto;
  height: 6px;
  border-radius: 9999px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border-subtle);
  overflow: hidden;
}

.kmp-ws-progress-fill {
  height: 100%;
  border-radius: 9999px;
  background: var(--kmp-primary);
  transition: width 220ms ease;
}

.kmp-ws-progress-fill.is-done {
  background: var(--kmp-status-success-dot);
}

.kmp-ws-progress-ratio {
  font-size: 12px;
  color: var(--kmp-text-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}

.kmp-ws-progress-ratio strong {
  font-weight: 600;
  color: var(--kmp-text-primary);
}

.kmp-ws-progress-detail {
  font-size: 12px;
  color: var(--kmp-text-muted);
}

/* Quick Commands Grid */
.kmp-ws-quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 16px 16px;
}

.kmp-ws-all-grid {
  margin: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(1, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 16px 16px;
}

@container (min-width: 600px) {
  .kmp-ws-all-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (min-width: 960px) {
  .kmp-ws-all-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.kmp-ws-quick-tile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-canvas);
  color: var(--kmp-text-primary);
  text-decoration: none;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.kmp-ws-quick-tile:hover {
  background: var(--kmp-bg-hover);
  border-color: var(--kmp-border-strong);
  color: var(--kmp-text-primary);
}

.kmp-ws-quick-tile-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.kmp-ws-quick-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
  font-size: 14px;
  flex-shrink: 0;
}

.kmp-ws-quick-name {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kmp-ws-quick-arrow {
  font-size: 12px;
  color: var(--kmp-text-muted);
  flex-shrink: 0;
}

/* Calendar */
.kmp-ws-calendar-state {
  padding: 14px 16px;
}

.kmp-ws-calendar-list {
  display: flex;
  flex-direction: column;
}

.kmp-ws-calendar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-ws-calendar-row:last-child {
  border-bottom: none;
}

.kmp-ws-calendar-date {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 4px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border-subtle);
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-primary);
}

.kmp-ws-calendar-desc {
  font-size: 12.5px;
  color: var(--kmp-text-secondary);
}

/* Setup & Platform Chips */
.kmp-ws-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 16px 16px;
}

.kmp-ws-step-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid var(--kmp-border);
  background: var(--kmp-bg-canvas);
  color: var(--kmp-text-primary);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.kmp-ws-step-chip:hover {
  background: var(--kmp-bg-hover);
  border-color: var(--kmp-border-strong);
}

.kmp-ws-step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 9999px;
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
  font-size: 11.5px;
  font-weight: 600;
}
</style>
