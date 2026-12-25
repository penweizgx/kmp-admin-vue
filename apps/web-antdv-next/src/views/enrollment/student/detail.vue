<script setup lang="ts">
import type { StudentClazzHistoryItem } from '#/api/enrollment';

import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useTabbarStore } from '@vben/stores';

import {
  Alert,
  Button,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import { getBillingCampuses } from '#/api/billing';
import { DictText } from '#/components/dict';
import { normalizeGenderCode } from '#/composables/use-dict';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { hasChargeAccess } from '#/features/admissions/model';
import StudentAttendancePanel from '#/features/attendance/student-month/StudentAttendancePanel.vue';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import {
  ADMISSION_JOURNEY_STATE,
  ADMISSION_ROUTE,
  findAdmissionJourney,
  forgetAdmissionJourney,
  STUDENT_DETAIL_ROUTE,
} from '#/features/enrollment/admission-journey';
import {
  findGuardianJourney,
  forgetGuardianJourney,
  GUARDIAN_ROUTE,
  GUARDIAN_STATE,
} from '#/features/enrollment/guardian-journey';
import { useAdmissionJourneyScope } from '#/features/enrollment/useAdmissionJourneyScope';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { useEnrollmentAccess } from '../composables/useEnrollmentAccess';
import GuardianContactsCard from './components/guardian-contacts-card.vue';
import StudentAssignModal from './components/StudentAssignModal.vue';
import StudentLeaveModal from './components/StudentLeaveModal.vue';
import StudentRemoveModal from './components/StudentRemoveModal.vue';
import StudentReviseModal from './components/StudentReviseModal.vue';
import StudentTransferModal from './components/StudentTransferModal.vue';
import StudyTimelineCard from './components/study-timeline-card.vue';
import { useStudentDetail } from './composables/useStudentDetail';
import { membershipActions, profileMemberships } from './page-logic';

defineOptions({ name: 'EnrollmentStudentDetailPage' });
const currentCampus = useCampusStore();
const route = useRoute();
const router = useRouter();
const {
  canManageMembership,
  canManageStudent,
  canReadAdmission,
  canReadStudent,
  canReadGuardian,
  accessCodes,
} = useEnrollmentAccess();
const { canReadClazz } = useClazzAccess();
const studentId = computed(() => String(route.params.studentId ?? ''));
const tabbar = useTabbarStore();
const journeyScope = useAdmissionJourneyScope();
const title = ref<HTMLElement>();
const pageNavigation = ref<HTMLElement>();
const linkedJourney = findAdmissionJourney(journeyScope.value, {
  studentId: studentId.value,
  token: router.options.history.state[ADMISSION_JOURNEY_STATE],
});
const guardianSource = findGuardianJourney(journeyScope.value);
watch(
  [journeyScope, canReadGuardian, canReadStudent],
  () => {
    if (
      !findGuardianJourney(journeyScope.value) ||
      !canReadGuardian.value ||
      !canReadStudent.value
    )
      forgetGuardianJourney();
  },
  { flush: 'sync' },
);
const guardianToken = router.options.history.state[GUARDIAN_STATE];
const canReturnToGuardian = computed(
  () =>
    !!guardianSource &&
    guardianSource.token === guardianToken &&
    guardianSource.studentId === studentId.value &&
    canReadGuardian.value &&
    canReadStudent.value &&
    findGuardianJourney(journeyScope.value)?.token === guardianToken,
);
const sourceAvailable = ref(!!linkedJourney && canReadAdmission.value);
const canReturnToAdmission = computed(
  () => sourceAvailable.value && canReadAdmission.value,
);

function clearSource() {
  sourceAvailable.value = false;
  if (linkedJourney) forgetAdmissionJourney(linkedJourney.token);
}

watch(
  [journeyScope, canReadAdmission, () => tabbar.getTabs],
  () => {
    if (
      linkedJourney &&
      (!findAdmissionJourney(journeyScope.value, linkedJourney) ||
        !canReadAdmission.value ||
        !tabbar.getTabs.some((tab) => tab.name === ADMISSION_ROUTE))
    )
      clearSource();
  },
  { flush: 'sync' },
);
const removeAfterEach = router.afterEach((to, from, failure) => {
  if (
    !failure &&
    guardianSource &&
    from.name === STUDENT_DETAIL_ROUTE &&
    to.name !== GUARDIAN_ROUTE
  )
    forgetGuardianJourney();
  if (
    failure ||
    !linkedJourney ||
    from.name !== STUDENT_DETAIL_ROUTE ||
    String(from.params.studentId) !== linkedJourney.studentId
  )
    return;
  if (to.name !== ADMISSION_ROUTE) clearSource();
});
onUnmounted(removeAfterEach);

watch(
  [studentId, canReadStudent],
  async () => {
    await nextTick();
    (title.value ?? pageNavigation.value?.querySelector('button'))?.focus({
      preventScroll: true,
    });
  },
  { immediate: true },
);
const {
  loading,
  loadFailed,
  student,
  history,
  asOfDate,
  openMemberships,
  historyReady,
  datesMatch,
  historyLoading,
  historyFailed,
  loadHistory,
  studentName,
  statusText,
  timelineToken,
  reload,
  loadArchive,
} = useStudentDetail(studentId, journeyScope);
const effective = computed(() =>
  profileMemberships(student.value, history.value, historyReady.value),
);
const ready = computed(
  () =>
    !!student.value &&
    datesMatch.value &&
    historyReady.value &&
    !loading.value &&
    !loadFailed.value,
);
const canWriteMembership = computed(
  () =>
    ready.value &&
    canManageMembership.value &&
    student.value?.status === 'ACTIVE',
);
const canAssign = computed(
  () => canWriteMembership.value && canReadClazz.value,
);
const canCheckCharge = computed(
  () =>
    ready.value &&
    canReadStudent.value &&
    datesMatch.value &&
    effective.value.campusId === currentCampus.campusId &&
    hasChargeAccess(accessCodes.value),
);
const chargeRequest = useLatestRequest();
const canCharge = ref(false);
const chargeFailed = ref(false);
function checkCharge() {
  chargeRequest.invalidate();
  canCharge.value = false;
  chargeFailed.value = false;
  if (!canCheckCharge.value || !journeyScope.value) return;
  const id = effective.value.campusId;
  void chargeRequest.run(getBillingCampuses, {
    onResult: (campuses) => {
      canCharge.value = campuses.some(
        (campus) => campus.id === id && hasChargeAccess(campus.permissions),
      );
    },
    onError: () => {
      chargeFailed.value = true;
    },
  });
}
watch(
  [canCheckCharge, () => effective.value.campusId, studentId, journeyScope],
  checkCharge,
  { immediate: true, flush: 'sync' },
);
function openCharge() {
  if (!canCharge.value || !canCheckCharge.value) return;
  void router.push({
    name: 'BillingCharge',
    query: { campus: effective.value.campusId, student: studentId.value },
  });
}
const assignModal = ref<InstanceType<typeof StudentAssignModal> | null>(null);
const transferModal = ref<InstanceType<typeof StudentTransferModal> | null>(
  null,
);
const removeModal = ref<InstanceType<typeof StudentRemoveModal> | null>(null);
const leaveModal = ref<InstanceType<typeof StudentLeaveModal> | null>(null);
const reviseModal = ref<InstanceType<typeof StudentReviseModal> | null>(null);
function goBack() {
  if (canReturnToGuardian.value) {
    void router.push({
      name: GUARDIAN_ROUTE,
      state: { [GUARDIAN_STATE]: guardianToken },
    });
    return;
  }

  if (linkedJourney && canReturnToAdmission.value) {
    const state = router.options.history.state;
    if (
      state[ADMISSION_JOURNEY_STATE] === linkedJourney.token &&
      state.back === linkedJourney.sourcePath
    ) {
      router.back();
    } else {
      void router.replace({ name: ADMISSION_ROUTE });
    }
    return;
  }
  void router.push(
    canReadStudent.value
      ? { name: 'EnrollmentStudentList' }
      : '/dashboard/workspace',
  );
}

function exitToStudentList() {
  void router.push({ name: 'EnrollmentStudentList' });
}
function rosterLink(clazzId: string): string {
  return `/clazz/list/${clazzId}`;
}

const activeTab = ref<'attendance' | 'guardians' | 'memberships' | 'timeline'>(
  'memberships',
);

const detailTabs = computed(() => [
  {
    key: 'memberships' as const,
    label: $t('page.enrollment.detail.membershipTitle'),
  },
  { key: 'timeline' as const, label: '就读轨迹' },
  { key: 'guardians' as const, label: '家长联系人' },
  { key: 'attendance' as const, label: '考勤记录' },
]);

function genderFallback(raw?: null | string): string | undefined {
  const code = normalizeGenderCode(raw);
  if (code === 'MALE') return '男';
  if (code === 'FEMALE') return '女';
  if (code === 'UNKNOWN') return '未知';
  return code ?? undefined;
}

const historyColumns = computed(() => [
  {
    dataIndex: 'derivedDisplayName',
    key: 'clazz',
    title: $t('page.enrollment.detail.columns.clazz'),
  },
  {
    dataIndex: 'membershipType',
    key: 'membershipType',
    title: $t('page.enrollment.detail.columns.membershipType'),
    width: 110,
  },
  {
    dataIndex: 'validFrom',
    key: 'validFrom',
    title: $t('page.enrollment.detail.columns.validFrom'),
    width: 120,
  },
  {
    dataIndex: 'validTo',
    key: 'validTo',
    title: $t('page.enrollment.detail.columns.validTo'),
    width: 140,
  },
  {
    dataIndex: 'effectiveStatus',
    key: 'effectiveStatus',
    title: $t('page.enrollment.detail.columns.effectiveStatus'),
    width: 110,
  },
  {
    fixed: 'right' as const,
    key: 'actions',
    title: $t('page.enrollment.detail.columns.actions'),
    width: 170,
  },
]);
</script>

<template>
  <div class="student-profile min-w-0 p-5">
    <nav
      ref="pageNavigation"
      class="mb-2 flex flex-wrap items-center justify-between gap-2"
    >
      <Button class="px-0!" type="link" @click="goBack">
        <span aria-hidden="true">←</span>
        {{
          canReturnToGuardian
            ? $t('page.enrollment.profile.returnGuardian')
            : $t(
                canReturnToAdmission
                  ? 'admissionJourney.returnAdmission'
                  : !canReadStudent
                    ? 'admissionJourney.returnWorkspace'
                    : 'admissionJourney.returnStudentList',
              )
        }}
      </Button>
      <Button
        v-if="(canReturnToAdmission || canReturnToGuardian) && canReadStudent"
        class="px-0!"
        type="link"
        @click="exitToStudentList"
      >
        {{ $t('admissionJourney.openStudentList') }}
      </Button>
    </nav>
    <!-- 缺读权限：47 / 54 一个请求都不发 -->
    <Alert
      v-if="!canReadStudent"
      show-icon
      type="warning"
      :message="$t('page.enrollment.access.detailDenied')"
    >
      <template #action>
        <Button size="small" @click="loadArchive">
          {{ $t('page.enrollment.access.retry') }}
        </Button>
      </template>
    </Alert>

    <template v-else>
      <div ref="title" class="kmp-focus-ring" tabindex="-1">
        <KmpPageHeader
          :badge="student ? `${$t('page.enrollment.detail.fields.studentId')} · ${studentId}` : undefined"
          :title="studentName || $t('page.enrollment.detail.title')"
        >
          <template #actions>
            <KmpStatusPill
              v-if="student"
              :label="
                statusText ||
                (student.status === 'ACTIVE'
                  ? $t('page.enrollment.common.statusActive')
                  : $t('page.enrollment.common.statusLeft'))
              "
              :tone="student.status === 'ACTIVE' ? 'success' : 'neutral'"
            />
            <Button :loading="loading" @click="reload">
              {{ $t('page.enrollment.common.refresh') }}
            </Button>
            <Tooltip
              :title="
                canManageStudent
                  ? ''
                  : $t('page.enrollment.access.noPermission')
              "
            >
              <Button
                :disabled="!canManageStudent || !student"
                @click="reviseModal?.open()"
              >
                {{ $t('page.enrollment.revise.entry') }}
              </Button>
            </Tooltip>
            <Tooltip
              :title="
                canManageStudent
                  ? ''
                  : $t('page.enrollment.access.noPermission')
              "
            >
              <Button
                danger
                :disabled="
                  !canManageStudent ||
                  !ready ||
                  !student ||
                  student.status === 'LEFT'
                "
                @click="leaveModal?.open()"
              >
                {{ $t('page.enrollment.leave.entry') }}
              </Button>
            </Tooltip>
            <Button
              v-if="
                canManageMembership &&
                canReadClazz &&
                student?.status === 'ACTIVE'
              "
              :disabled="!canAssign"
              :type="canCharge ? 'default' : 'primary'"
              @click="assignModal?.open()"
            >
              {{ $t('page.enrollment.membership.assignEntry') }}
            </Button>
            <Button
              v-if="canCharge && canCheckCharge"
              type="primary"
              @click="openCharge"
            >
              {{ $t('admissions.goCharge') }}
            </Button>
            <Button v-if="chargeFailed && canCheckCharge" @click="checkCharge">
              {{ $t('admissions.retryCharge') }}
            </Button>
            <Button v-if="student" @click="goBack">
              {{ $t('page.enrollment.profile.later') }}
            </Button>
          </template>
        </KmpPageHeader>
      </div>

      <Alert
        v-if="loadFailed"
        class="mb-3"
        show-icon
        type="warning"
        :message="$t('page.enrollment.detail.loadFailed')"
      />

      <Alert
        v-else-if="!loading && !student"
        class="mb-3"
        show-icon
        type="error"
        :message="$t('page.enrollment.detail.notFound', { id: studentId })"
      />

      <Spin :spinning="loading">
        <section class="kmp-panel mb-4" data-testid="kmp-student-summary-panel">
          <div class="kmp-summary-grid">
            <div class="kmp-summary-cell">
              <span class="kmp-summary-label">{{
                $t('page.enrollment.detail.fields.gender')
              }}</span>
              <span class="kmp-summary-value">
                <DictText
                  dict-code="gender"
                  :fallback="genderFallback(student?.gender)"
                  :value="normalizeGenderCode(student?.gender)"
                />
              </span>
            </div>
            <div class="kmp-summary-cell">
              <span class="kmp-summary-label">{{
                $t('page.enrollment.detail.fields.birthDate')
              }}</span>
              <span class="kmp-summary-value kmp-tabular">
                {{ student?.birthDate ?? '—' }}
              </span>
            </div>
            <div class="kmp-summary-cell">
              <span class="kmp-summary-label">{{
                $t('page.enrollment.detail.fields.asOfDate')
              }}</span>
              <span class="kmp-summary-value kmp-tabular">
                {{ asOfDate || '—' }}
              </span>
            </div>
            <div class="kmp-summary-cell">
              <span class="kmp-summary-label">{{
                $t('page.enrollment.profile.primary')
              }}</span>
              <span class="kmp-summary-value break-words">
                <template v-if="!historyReady || !datesMatch">
                  {{ $t('page.enrollment.profile.unknown') }}
                </template>
                <template v-else-if="effective.primary.length > 1">
                  {{ $t('page.enrollment.profile.multiple') }}
                </template>
                <template v-else-if="effective.inconsistent">
                  {{ $t('page.enrollment.profile.inconsistent') }}
                </template>
                <template v-else-if="effective.primary.length === 0">
                  {{ $t('page.enrollment.profile.noPrimary') }}
                </template>
                <template v-else>
                  {{ effective.primary[0]?.derivedDisplayName }}
                </template>
              </span>
            </div>
            <div class="kmp-summary-cell kmp-summary-cell--wide">
              <span class="kmp-summary-label">{{
                $t('page.enrollment.profile.auxiliary')
              }}</span>
              <span class="kmp-summary-value break-words">
                <template v-if="!historyReady || !datesMatch">
                  {{ $t('page.enrollment.profile.unknown') }}
                </template>
                <template v-else-if="effective.auxiliary.length === 0">
                  {{ $t('page.enrollment.profile.noAuxiliary') }}
                </template>
                <template v-else>
                  {{
                    effective.auxiliary
                      .map((row) => row.derivedDisplayName)
                      .join(' · ')
                  }}
                </template>
              </span>
            </div>
          </div>
          <Alert
            v-if="historyReady && student && !datesMatch"
            class="mt-3"
            type="warning"
            show-icon
            :message="$t('page.enrollment.profile.dateMismatch')"
          />
        </section>
      </Spin>

      <div
        class="kmp-detail-tabs mb-4"
        data-testid="kmp-student-detail-tabs"
        role="tablist"
      >
        <button
          v-for="tabItem in detailTabs"
          :key="tabItem.key"
          :aria-selected="activeTab === tabItem.key"
          class="kmp-detail-tabs__btn kmp-focus-ring"
          :class="{ 'is-active': activeTab === tabItem.key }"
          :data-testid="`kmp-student-tab-${tabItem.key}`"
          role="tab"
          type="button"
          @click="activeTab = tabItem.key"
        >
          {{ tabItem.label }}
        </button>
      </div>

      <section v-if="activeTab === 'memberships'" class="kmp-section">
        <Alert
          v-if="historyFailed"
          class="mb-3"
          type="warning"
          show-icon
          :message="$t('page.enrollment.detail.historyFailed')"
        >
          <template #action>
            <Button size="small" @click="loadHistory">
              {{ $t('page.enrollment.access.retry') }}
            </Button>
          </template>
        </Alert>
        <Table
          class="kmp-table"
          :columns="historyColumns"
          :data-source="history"
          :loading="historyLoading"
          :locale="{ emptyText: $t('page.enrollment.detail.emptyHistory') }"
          :pagination="false"
          :row-key="(row: StudentClazzHistoryItem) => row.membershipId"
          :scroll="{ x: 900 }"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'derivedDisplayName'">
              <RouterLink v-if="canReadClazz" :to="rosterLink(record.clazzId)">
                {{ record.derivedDisplayName }}
              </RouterLink>
              <span v-else>{{ record.derivedDisplayName }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'membershipType'">
              <KmpStatusPill
                :label="
                  record.membershipType === 'PRIMARY'
                    ? $t('page.enrollment.common.typePrimary')
                    : $t('page.enrollment.common.typeAuxiliary')
                "
                :tone="record.membershipType === 'PRIMARY' ? 'info' : 'neutral'"
              />
            </template>
            <template v-else-if="column.dataIndex === 'validFrom'">
              <span class="kmp-tabular">{{ record.validFrom }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'validTo'">
              <span class="kmp-tabular">
                {{ record.validTo ?? $t('page.enrollment.common.openEnded') }}
              </span>
            </template>
            <template v-else-if="column.dataIndex === 'effectiveStatus'">
              <KmpStatusPill
                :label="
                  record.effectiveStatus === 'ACTIVE'
                    ? $t('page.enrollment.common.effectiveActive')
                    : $t('page.enrollment.common.effectiveEnded')
                "
                :tone="
                  record.effectiveStatus === 'ACTIVE' ? 'success' : 'neutral'
                "
              />
            </template>
            <template v-else-if="column.key === 'actions'">
              <!-- 已闭合是终态：两个按钮都禁用（后端一律 400 + 50004） -->
              <Space
                v-if="canWriteMembership && membershipActions(record).canRemove"
              >
                <Button
                  class="px-0!"
                  size="small"
                  type="link"
                  :disabled="!canAssign"
                  @click="transferModal?.open(record)"
                >
                  {{ $t('page.enrollment.membership.transferEntry') }}
                </Button>
                <Button
                  class="px-0!"
                  size="small"
                  type="link"
                  :disabled="!canManageMembership"
                  @click="removeModal?.open(record)"
                >
                  {{ $t('page.enrollment.membership.removeEntry') }}
                </Button>
              </Space>
              <span v-else class="text-muted-foreground">—</span>
            </template>
          </template>
        </Table>
      </section>

      <!--
        就读轨迹（62 读）：与上面那张归属历史**并列**，不是替换 ——
        54 给未截断的归属事实，62 给"某年某学期在哪个班的哪个年级"的学期展开。
        一次请求、按学年分组、轴外行单独分区；同样**自取数、自判权**。
      -->
      <StudyTimelineCard
        v-else-if="activeTab === 'timeline'"
        :refresh-token="timelineToken"
        :student-id="studentId"
      />

      <!-- 家长联系人（57 读 / 58·59·60 写）：**自取数、自判权**，与上面几块互不影响 -->
      <GuardianContactsCard
        v-else-if="activeTab === 'guardians'"
        :student-id="studentId"
      />

      <StudentAttendancePanel
        v-else-if="activeTab === 'attendance'"
        standalone
        :student-id="studentId"
        :student-name="studentName"
      />
    </template>

    <StudentAssignModal
      v-if="canAssign"
      :student-name="studentName"
      ref="assignModal"
      :key="`assign:${studentId}`"
      :student-id="studentId"
      :memberships="openMemberships"
      @saved="reload"
    />
    <StudentTransferModal
      v-if="canAssign"
      :student-name="studentName"
      ref="transferModal"
      :key="`transfer:${studentId}`"
      :student-id="studentId"
      @saved="reload"
    />
    <StudentRemoveModal
      v-if="canWriteMembership"
      ref="removeModal"
      :key="`remove:${studentId}`"
      @saved="reload"
    />
    <StudentLeaveModal
      v-if="ready && canManageStudent && student?.status === 'ACTIVE'"
      :student-name="studentName"
      ref="leaveModal"
      :key="`leave:${studentId}`"
      :student-id="studentId"
      :memberships="openMemberships"
      @saved="reload"
    />
    <StudentReviseModal
      v-if="canReadStudent && canManageStudent && student"
      ref="reviseModal"
      :key="`revise:${studentId}`"
      :student-id="studentId"
      :student="student"
      @saved="reload"
    />
  </div>
</template>

<style scoped>
.kmp-panel {
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  padding: 14px 16px;
}

.kmp-summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px 20px;
}

.kmp-summary-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.kmp-summary-cell--wide {
  grid-column: span 1;
}

.kmp-summary-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--kmp-text-muted);
}

.kmp-summary-value {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--kmp-text-primary);
  line-height: 1.4;
}

.kmp-detail-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
  border-bottom: 1px solid var(--kmp-border);
}

.kmp-detail-tabs__btn {
  position: relative;
  padding: 8px 0 10px;
  border: none;
  background: transparent;
  color: var(--kmp-text-secondary);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: color 120ms ease;
}

.kmp-detail-tabs__btn:hover {
  color: var(--kmp-text-primary);
}

.kmp-detail-tabs__btn.is-active {
  color: var(--kmp-primary-text);
}

.kmp-detail-tabs__btn.is-active::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2px;
  background: var(--kmp-primary);
  border-radius: 2px 2px 0 0;
}
</style>
