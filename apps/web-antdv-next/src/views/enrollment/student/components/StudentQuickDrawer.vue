<script lang="ts" setup>
import type {
  GuardianContactView,
  StudentClazzHistoryItem,
  StudentStudyTimelineItem,
  StudentView,
} from '#/api/enrollment';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Skeleton } from 'antdv-next';

import {
  getStudentClazzHistoryApi,
  getStudentStudyTimelineApi,
  listGuardianContactsApi,
  listStudentsApi,
} from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { DictText } from '#/components/dict';
import { normalizeGenderCode } from '#/composables/use-dict';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { hasChargeAccess } from '#/features/admissions/model';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import {
  KmpInspectorDrawer,
  KmpStatePlaceholder,
  KmpStatusPill,
} from '#/ui2/components';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import {
  profileMemberships,
  sortHistory,
  studyTimelineDisplayName,
  studyTimelineGradeText,
  studyTimelineRowKey,
} from '../page-logic';

defineOptions({ name: 'StudentQuickDrawer' });

const props = withDefaults(
  defineProps<{
    initialStudent?: null | StudentView;
    open: boolean;
    studentId?: null | string;
  }>(),
  {
    initialStudent: null,
    studentId: null,
  },
);

const emit = defineEmits<{
  close: [];
  'update:open': [open: boolean];
}>();

const router = useRouter();
const currentCampus = useCampusStore();
const { accessCodes, canReadStudent } = useEnrollmentAccess();

type DrawerTabKey = 'guardians' | 'memberships' | 'profile' | 'timeline';

const activeTab = ref<DrawerTabKey>('profile');

const archiveRequest = useLatestRequest();
const historyRequest = useLatestRequest();
const guardianRequest = useLatestRequest();
const timelineRequest = useLatestRequest();

const archiveLoading = ref(false);
const archiveFailed = ref(false);
const archiveError = ref('');
const student = ref<null | StudentView>(null);
const asOfDate = ref('');

const historyLoading = ref(false);
const historyFailed = ref(false);
const historyReady = ref(false);
const history = ref<StudentClazzHistoryItem[]>([]);

const guardiansLoading = ref(false);
const guardiansFailed = ref(false);
const guardians = ref<GuardianContactView[]>([]);

const timelineLoading = ref(false);
const timelineFailed = ref(false);
const timelineItems = ref<StudentStudyTimelineItem[]>([]);
const timelineAsOfDate = ref('');

const displayStudent = computed(() => student.value ?? props.initialStudent);

const effective = computed(() =>
  profileMemberships(displayStudent.value, history.value, historyReady.value),
);

const displayName = computed(
  () => displayStudent.value?.name || props.studentId || '学生快览',
);

const monogram = computed(() => {
  const raw = (displayStudent.value?.name ?? '').trim();
  if (!raw) return '学';
  if (/[\u4E00-\u9FA5]/.test(raw)) {
    return raw.length > 2 ? raw.slice(-2) : raw;
  }
  return raw.slice(0, 2).toUpperCase();
});

const statusLabel = computed(() => {
  const status = displayStudent.value?.status;
  if (!status) return undefined;
  return status === 'ACTIVE'
    ? $t('page.enrollment.common.statusActive')
    : $t('page.enrollment.common.statusLeft');
});

const statusTone = computed(() =>
  displayStudent.value?.status === 'ACTIVE' ? 'success' : 'neutral',
);

const primaryClazzText = computed(() => {
  if (effective.value.primary.length === 1) {
    const first = effective.value.primary[0];
    return first?.derivedDisplayName || first?.clazzName || null;
  }
  return displayStudent.value?.primaryClazzDisplayName ?? null;
});

const primaryClazzId = computed(() => {
  if (effective.value.primary.length === 1) {
    return effective.value.primary[0]?.clazzId ?? null;
  }
  return displayStudent.value?.primaryClazzId ?? null;
});

const subtitle = computed(() => {
  const id = displayStudent.value?.studentId ?? props.studentId;
  if (!id) return undefined;
  return `${id} · ${primaryClazzText.value ?? '未分班'}`;
});

const chargeCampusId = computed(
  () => effective.value.campusId ?? currentCampus.campusId ?? undefined,
);

const canCharge = computed(
  () =>
    !!displayStudent.value &&
    displayStudent.value.status === 'ACTIVE' &&
    hasChargeAccess(accessCodes.value) &&
    !!chargeCampusId.value &&
    (!effective.value.campusId ||
      effective.value.campusId === currentCampus.campusId),
);

const tabs = computed(() => [
  { key: 'profile' as const, label: '基础档案' },
  {
    count: historyReady.value ? history.value.length : undefined,
    key: 'memberships' as const,
    label: '班级归属',
  },
  {
    count:
      !guardiansLoading.value && !guardiansFailed.value
        ? guardians.value.length
        : undefined,
    key: 'guardians' as const,
    label: '监护人',
  },
  {
    count:
      !timelineLoading.value && !timelineFailed.value
        ? timelineItems.value.length
        : undefined,
    key: 'timeline' as const,
    label: '就读轨迹',
  },
]);

function genderFallback(raw?: null | string): string | undefined {
  const code = normalizeGenderCode(raw);
  if (code === 'MALE') return '男';
  if (code === 'FEMALE') return '女';
  if (code === 'UNKNOWN') return '未知';
  return code ?? undefined;
}

function maskPhone(phone: string): string {
  const trimmed = phone.trim();
  if (/^1[3-9]\d{9}$/.test(trimmed)) {
    return trimmed.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
  }
  if (trimmed.length >= 7) {
    return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
  }
  return trimmed || '—';
}

function resetData(): void {
  archiveRequest.invalidate();
  historyRequest.invalidate();
  guardianRequest.invalidate();
  timelineRequest.invalidate();
  student.value = null;
  asOfDate.value = '';
  archiveLoading.value = false;
  archiveFailed.value = false;
  archiveError.value = '';
  history.value = [];
  historyLoading.value = false;
  historyFailed.value = false;
  historyReady.value = false;
  guardians.value = [];
  guardiansLoading.value = false;
  guardiansFailed.value = false;
  timelineItems.value = [];
  timelineAsOfDate.value = '';
  timelineLoading.value = false;
  timelineFailed.value = false;
}

async function loadArchive(id: string): Promise<void> {
  archiveRequest.invalidate();
  if (!canReadStudent.value) return;
  archiveLoading.value = true;
  archiveFailed.value = false;
  archiveError.value = '';
  await archiveRequest.run(
    () => listStudentsApi({ page: 1, size: 1, studentId: id }),
    {
      onError: (error) => {
        archiveFailed.value = true;
        const response = pickApiResponse(error);
        archiveError.value = resolveErrorMessage(
          response?.code,
          response?.msg,
          $t('page.enrollment.detail.loadFailed'),
        );
      },
      onResult: (page) => {
        student.value =
          page.items.find((item) => item.studentId === id) ?? null;
        asOfDate.value = page.asOfDate ?? '';
      },
      onSettled: () => {
        archiveLoading.value = false;
      },
    },
  );
}

async function loadHistory(id: string): Promise<void> {
  historyRequest.invalidate();
  if (!canReadStudent.value) return;
  historyLoading.value = true;
  historyFailed.value = false;
  historyReady.value = false;
  await historyRequest.run(() => getStudentClazzHistoryApi(id), {
    onError: () => {
      historyFailed.value = true;
    },
    onResult: (view) => {
      if (view.studentId !== id) {
        historyFailed.value = true;
        return;
      }
      history.value = sortHistory(view.items);
      historyReady.value = true;
      if (!asOfDate.value && view.asOfDate) {
        asOfDate.value = view.asOfDate;
      }
    },
    onSettled: () => {
      historyLoading.value = false;
    },
  });
}

async function loadGuardians(id: string): Promise<void> {
  guardianRequest.invalidate();
  if (!canReadStudent.value) return;
  guardiansLoading.value = true;
  guardiansFailed.value = false;
  await guardianRequest.run(() => listGuardianContactsApi(id), {
    onError: () => {
      guardiansFailed.value = true;
    },
    onResult: (view) => {
      guardians.value = view.items;
    },
    onSettled: () => {
      guardiansLoading.value = false;
    },
  });
}

async function loadTimeline(id: string): Promise<void> {
  timelineRequest.invalidate();
  if (!canReadStudent.value) return;
  timelineLoading.value = true;
  timelineFailed.value = false;
  await timelineRequest.run(() => getStudentStudyTimelineApi(id), {
    onError: () => {
      timelineFailed.value = true;
    },
    onResult: (view) => {
      timelineItems.value = view.items;
      timelineAsOfDate.value = view.asOfDate ?? '';
    },
    onSettled: () => {
      timelineLoading.value = false;
    },
  });
}

function loadAll(): void {
  const id = props.studentId;
  if (!id || !canReadStudent.value) return;
  void loadArchive(id);
  void loadHistory(id);
  void loadGuardians(id);
  void loadTimeline(id);
}

watch(
  [() => props.open, () => props.studentId],
  ([isOpen, nextId], [, prevId]) => {
    if (!isOpen || !nextId) {
      if (!isOpen) resetData();
      return;
    }
    if (nextId !== prevId) {
      activeTab.value = 'profile';
    }
    resetData();
    loadAll();
  },
  { immediate: true },
);

function handleClose(): void {
  emit('update:open', false);
  emit('close');
}

function gotoFullDetail(): void {
  if (!props.studentId) return;
  const targetId = props.studentId;
  handleClose();
  void router.push(`/enrollment/student/${targetId}`);
}

function gotoCharge(): void {
  if (!props.studentId || !canCharge.value) return;
  const targetId = props.studentId;
  const campus = chargeCampusId.value;
  handleClose();
  void router.push({
    name: 'BillingCharge',
    query: {
      ...(campus ? { campus } : {}),
      student: targetId,
    },
  });
}

function gotoClazz(clazzId: string): void {
  handleClose();
  void router.push(`/clazz/list/${clazzId}`);
}
</script>

<template>
  <KmpInspectorDrawer
    :open="open"
    :status-label="statusLabel"
    :status-tone="statusTone"
    :subtitle="subtitle"
    :title="displayName"
    :width="540"
    @close="handleClose"
    @update:open="(val) => emit('update:open', val)"
  >
    <template #header-actions>
      <Button
        v-if="canCharge"
        size="small"
        type="primary"
        @click="gotoCharge"
      >
        去收费
      </Button>
      <Button size="small" @click="gotoFullDetail">完整档案</Button>
    </template>

    <div class="kmp-sqd" data-testid="student-quick-drawer">
      <!-- Identity Hero Strip -->
      <div class="kmp-sqd__hero">
        <div class="kmp-sqd__avatar" aria-hidden="true">
          {{ monogram }}
        </div>
        <div class="kmp-sqd__hero-main">
          <div class="kmp-sqd__hero-title">
            <span class="kmp-sqd__hero-name">{{ displayName }}</span>
            <KmpStatusPill
              v-if="statusLabel"
              :label="statusLabel"
              :tone="statusTone"
            />
          </div>
          <div class="kmp-sqd__hero-sub kmp-tabular">
            <span>{{ displayStudent?.studentId ?? studentId ?? '—' }}</span>
            <span class="kmp-sqd__dot">·</span>
            <button
              v-if="primaryClazzId && primaryClazzText"
              class="kmp-sqd__inline-link kmp-focus-ring"
              type="button"
              @click="gotoClazz(primaryClazzId)"
            >
              {{ primaryClazzText }}
            </button>
            <span v-else>{{ primaryClazzText ?? '未分班' }}</span>
          </div>
        </div>
      </div>

      <!-- Direction A Segmented Tabs -->
      <div class="kmp-sqd__tabs" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :aria-selected="activeTab === tab.key"
          class="kmp-sqd__tab kmp-focus-ring"
          :class="{ 'is-active': activeTab === tab.key }"
          role="tab"
          type="button"
          @click="activeTab = tab.key"
        >
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.count !== undefined"
            class="kmp-sqd__tab-count kmp-tabular"
          >
            {{ tab.count }}
          </span>
        </button>
      </div>

      <!-- Tab 1: 基础档案 -->
      <section v-show="activeTab === 'profile'" class="kmp-sqd__panel">
        <Alert
          v-if="archiveFailed"
          class="mb-3"
          show-icon
          type="warning"
          :message="archiveError || $t('page.enrollment.detail.loadFailed')"
        >
          <template #action>
            <Button
              size="small"
              @click="props.studentId && loadArchive(props.studentId)"
            >
              {{ $t('page.enrollment.access.retry') }}
            </Button>
          </template>
        </Alert>

        <Skeleton
          v-if="archiveLoading && !displayStudent"
          active
          :paragraph="{ rows: 4 }"
        />

        <dl v-else-if="displayStudent" class="kmp-sqd__kv-grid">
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">学籍号</dt>
            <dd class="kmp-sqd__kv-value kmp-tabular font-mono">
              {{ displayStudent.studentId }}
            </dd>
          </div>
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">性别</dt>
            <dd class="kmp-sqd__kv-value">
              <DictText
                dict-code="gender"
                :fallback="genderFallback(displayStudent.gender) ?? '未知'"
                :value="normalizeGenderCode(displayStudent.gender)"
              />
            </dd>
          </div>
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">出生日期</dt>
            <dd class="kmp-sqd__kv-value kmp-tabular">
              {{ displayStudent.birthDate ?? '—' }}
            </dd>
          </div>
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">统计时点</dt>
            <dd class="kmp-sqd__kv-value kmp-tabular">
              {{ asOfDate || '—' }}
            </dd>
          </div>
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">当前主班</dt>
            <dd class="kmp-sqd__kv-value">
              <button
                v-if="primaryClazzId && primaryClazzText"
                class="kmp-sqd__inline-link kmp-focus-ring"
                type="button"
                @click="gotoClazz(primaryClazzId)"
              >
                {{ primaryClazzText }}
              </button>
              <span v-else class="kmp-sqd__muted">—</span>
            </dd>
          </div>
          <div class="kmp-sqd__kv-item">
            <dt class="kmp-sqd__kv-label">当前辅助班</dt>
            <dd class="kmp-sqd__kv-value">
              <template v-if="effective.auxiliary.length > 0">
                <div class="kmp-sqd__aux-list">
                  <button
                    v-for="aux in effective.auxiliary"
                    :key="aux.membershipId"
                    class="kmp-sqd__inline-link kmp-focus-ring"
                    type="button"
                    @click="gotoClazz(aux.clazzId)"
                  >
                    {{ aux.derivedDisplayName || aux.clazzName }}
                  </button>
                </div>
              </template>
              <span v-else-if="historyLoading" class="kmp-sqd__muted">
                加载中…
              </span>
              <span v-else class="kmp-sqd__muted">—</span>
            </dd>
          </div>
        </dl>

        <KmpStatePlaceholder
          v-else
          description="未找到该学生的档案记录"
          mode="empty"
        />
      </section>

      <!-- Tab 2: 班级归属 -->
      <section v-show="activeTab === 'memberships'" class="kmp-sqd__panel">
        <Alert
          v-if="historyFailed"
          class="mb-3"
          show-icon
          type="warning"
          :message="$t('page.enrollment.detail.historyFailed')"
        >
          <template #action>
            <Button
              size="small"
              @click="props.studentId && loadHistory(props.studentId)"
            >
              {{ $t('page.enrollment.access.retry') }}
            </Button>
          </template>
        </Alert>

        <Skeleton
          v-if="historyLoading && history.length === 0"
          active
          :paragraph="{ rows: 3 }"
        />

        <ul v-else-if="history.length > 0" class="kmp-sqd__list">
          <li
            v-for="item in history"
            :key="item.membershipId"
            class="kmp-sqd__list-row"
          >
            <div class="kmp-sqd__list-main">
              <div class="kmp-sqd__list-title-row">
                <button
                  class="kmp-sqd__inline-link kmp-focus-ring font-medium"
                  type="button"
                  @click="gotoClazz(item.clazzId)"
                >
                  {{ item.derivedDisplayName || item.clazzName }}
                </button>
                <span class="kmp-sqd__chip">
                  {{ item.membershipType === 'PRIMARY' ? '主班' : '辅助班' }}
                </span>
              </div>
              <div class="kmp-sqd__list-meta kmp-tabular">
                {{ item.validFrom }} ~ {{ item.validTo ?? '至今' }}
              </div>
            </div>
            <KmpStatusPill
              :label="item.effectiveStatus === 'ACTIVE' ? '生效中' : '已结束'"
              :tone="item.effectiveStatus === 'ACTIVE' ? 'success' : 'neutral'"
            />
          </li>
        </ul>

        <KmpStatePlaceholder
          v-else-if="!historyFailed"
          description="暂无班级归属记录"
          mode="empty"
        />
      </section>

      <!-- Tab 3: 监护人 -->
      <section v-show="activeTab === 'guardians'" class="kmp-sqd__panel">
        <Alert
          v-if="guardiansFailed"
          class="mb-3"
          show-icon
          type="warning"
          message="家长联系人加载失败"
        >
          <template #action>
            <Button
              size="small"
              @click="props.studentId && loadGuardians(props.studentId)"
            >
              {{ $t('page.enrollment.access.retry') }}
            </Button>
          </template>
        </Alert>

        <Skeleton
          v-if="guardiansLoading && guardians.length === 0"
          active
          :paragraph="{ rows: 3 }"
        />

        <ul v-else-if="guardians.length > 0" class="kmp-sqd__list">
          <li
            v-for="contact in guardians"
            :key="contact.contactId"
            class="kmp-sqd__list-row"
          >
            <div class="kmp-sqd__list-main">
              <div class="kmp-sqd__list-title-row">
                <span class="kmp-sqd__contact-name">
                  {{ contact.name?.trim() || '未填姓名' }}
                </span>
                <span v-if="contact.relation?.trim()" class="kmp-sqd__chip">
                  {{ contact.relation.trim() }}
                </span>
              </div>
            </div>
            <span class="kmp-sqd__phone kmp-tabular font-mono">
              {{ maskPhone(contact.phone) }}
            </span>
          </li>
        </ul>

        <KmpStatePlaceholder
          v-else-if="!guardiansFailed"
          description="暂无监护人联系信息"
          mode="empty"
        />
      </section>

      <!-- Tab 4: 就读轨迹 -->
      <section v-show="activeTab === 'timeline'" class="kmp-sqd__panel">
        <Alert
          v-if="timelineFailed"
          class="mb-3"
          show-icon
          type="warning"
          :message="$t('page.enrollment.timeline.loadFailed')"
        >
          <template #action>
            <Button
              size="small"
              @click="props.studentId && loadTimeline(props.studentId)"
            >
              {{ $t('page.enrollment.access.retry') }}
            </Button>
          </template>
        </Alert>

        <Skeleton
          v-if="timelineLoading && timelineItems.length === 0"
          active
          :paragraph="{ rows: 4 }"
        />

        <div v-else-if="timelineItems.length > 0" class="kmp-sqd__timeline">
          <div v-if="timelineAsOfDate" class="kmp-sqd__timeline-note kmp-tabular">
            统计时点 {{ timelineAsOfDate }}
          </div>
          <ol class="kmp-sqd__tl-list">
            <li
              v-for="item in timelineItems"
              :key="studyTimelineRowKey(item)"
              class="kmp-sqd__tl-item"
            >
              <span
                class="kmp-sqd__tl-dot"
                :class="
                  item.effectiveStatus === 'ACTIVE' ? 'is-active' : 'is-ended'
                "
                aria-hidden="true"
              ></span>
              <div class="kmp-sqd__tl-content">
                <div class="kmp-sqd__tl-header">
                  <span class="kmp-sqd__tl-term">
                    {{
                      item.noTermCoverage
                        ? '学期轴外'
                        : item.termName ||
                          (item.year ? `${item.year} 学年` : '未分学期')
                    }}
                  </span>
                  <span class="kmp-sqd__tl-dates kmp-tabular">
                    {{ item.segmentFrom }} ~ {{ item.segmentTo }}
                  </span>
                </div>
                <div class="kmp-sqd__tl-body">
                  <button
                    class="kmp-sqd__inline-link kmp-focus-ring font-medium"
                    type="button"
                    @click="gotoClazz(item.clazzId)"
                  >
                    {{ studyTimelineDisplayName(item) }}
                  </button>
                  <span class="kmp-sqd__chip">
                    {{ item.membershipType === 'PRIMARY' ? '主班' : '辅助班' }}
                  </span>
                  <span
                    v-if="studyTimelineGradeText(item)"
                    class="kmp-sqd__tl-grade"
                  >
                    {{ studyTimelineGradeText(item) }}
                  </span>
                  <KmpStatusPill
                    v-if="item.graduationWarning"
                    label="需关注结班"
                    tone="warning"
                  />
                </div>
              </div>
            </li>
          </ol>
        </div>

        <KmpStatePlaceholder
          v-else-if="!timelineFailed"
          description="暂无就读轨迹记录"
          mode="empty"
        />
      </section>
    </div>
  </KmpInspectorDrawer>
</template>

<style scoped>
.kmp-sqd {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.kmp-sqd__hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-subtle);
}

.kmp-sqd__avatar {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 9999px;
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.kmp-sqd__hero-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.kmp-sqd__hero-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.kmp-sqd__hero-name {
  color: var(--kmp-text-primary);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
}

.kmp-sqd__hero-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--kmp-text-muted);
  font-size: 12.5px;
  line-height: 1.3;
}

.kmp-sqd__dot {
  color: var(--kmp-border-strong);
}

.kmp-sqd__tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--kmp-border);
}

.kmp-sqd__tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 10px 9px;
  border: none;
  background: transparent;
  color: var(--kmp-text-secondary);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: color 120ms ease;
}

.kmp-sqd__tab:hover {
  color: var(--kmp-text-primary);
}

.kmp-sqd__tab.is-active {
  color: var(--kmp-primary-text);
  font-weight: 600;
}

.kmp-sqd__tab.is-active::after {
  position: absolute;
  right: 8px;
  bottom: -1px;
  left: 8px;
  height: 2px;
  border-radius: 2px;
  background: var(--kmp-primary);
  content: '';
}

.kmp-sqd__tab-count {
  padding: 0 5px;
  border-radius: 9999px;
  background: var(--kmp-bg-subtle);
  color: var(--kmp-text-muted);
  font-size: 11px;
  line-height: 17px;
}

.kmp-sqd__tab.is-active .kmp-sqd__tab-count {
  background: var(--kmp-primary-soft);
  color: var(--kmp-primary-text);
}

.kmp-sqd__panel {
  min-height: 140px;
}

.kmp-sqd__kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
  margin: 0;
  padding: 14px;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
}

.kmp-sqd__kv-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.kmp-sqd__kv-label {
  color: var(--kmp-text-muted);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
}

.kmp-sqd__kv-value {
  margin: 0;
  color: var(--kmp-text-primary);
  font-size: 13.5px;
  line-height: 1.45;
  word-break: break-word;
}

.kmp-sqd__aux-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.kmp-sqd__muted {
  color: var(--kmp-text-muted);
}

.kmp-sqd__inline-link {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--kmp-primary-text);
  text-align: left;
  cursor: pointer;
}

.kmp-sqd__inline-link:hover {
  text-decoration: underline;
}

.kmp-sqd__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
  background: var(--kmp-bg-canvas);
  list-style: none;
}

.kmp-sqd__list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-bottom: 1px solid var(--kmp-border-subtle);
}

.kmp-sqd__list-row:last-child {
  border-bottom: none;
}

.kmp-sqd__list-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.kmp-sqd__list-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.kmp-sqd__list-meta {
  color: var(--kmp-text-muted);
  font-size: 12px;
}

.kmp-sqd__contact-name {
  color: var(--kmp-text-primary);
  font-size: 13.5px;
  font-weight: 500;
}

.kmp-sqd__phone {
  flex-shrink: 0;
  color: var(--kmp-text-secondary);
  font-size: 13px;
}

.kmp-sqd__chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  color: var(--kmp-text-secondary);
  font-size: 11.5px;
  line-height: 1.4;
}

.kmp-sqd__timeline-note {
  margin-bottom: 10px;
  color: var(--kmp-text-muted);
  font-size: 12px;
}

.kmp-sqd__tl-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0 0 0 18px;
  list-style: none;
}

.kmp-sqd__tl-list::before {
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: 5px;
  width: 1px;
  background: var(--kmp-border);
  content: '';
}

.kmp-sqd__tl-item {
  position: relative;
}

.kmp-sqd__tl-dot {
  position: absolute;
  top: 5px;
  left: -17px;
  width: 9px;
  height: 9px;
  border-radius: 9999px;
  border: 2px solid var(--kmp-bg-canvas);
}

.kmp-sqd__tl-dot.is-active {
  background: var(--kmp-primary);
}

.kmp-sqd__tl-dot.is-ended {
  background: var(--kmp-status-neutral-dot);
}

.kmp-sqd__tl-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 12px;
  border: 1px solid var(--kmp-border);
  border-radius: 7px;
  background: var(--kmp-bg-canvas);
}

.kmp-sqd__tl-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.kmp-sqd__tl-term {
  color: var(--kmp-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.kmp-sqd__tl-dates {
  color: var(--kmp-text-muted);
  font-size: 11.5px;
}

.kmp-sqd__tl-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.kmp-sqd__tl-grade {
  color: var(--kmp-text-muted);
  font-size: 12px;
}
</style>
