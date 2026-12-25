<script setup lang="ts">
import type {
  AdmissionCampus,
  AdmissionCandidate,
  AdmissionDetail,
  AdmissionInitialStage,
  AdmissionNote,
  AdmissionProfile,
  AdmissionRow,
  AdmissionStage,
} from '#/api/admissions';
import type { GuardianContactView, StudentView } from '#/api/enrollment';
import type { RegistrationOutcome } from '#/features/admissions/model';
import type { AdmissionJourney } from '#/features/enrollment/admission-journey';
import type { KmpStatusTone } from '#/ui2/components';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';

import { useAccessStore, useTabbarStore } from '@vben/stores';
import { getLayoutScrollElement } from '@vben/utils';

import {
  Alert,
  Button,
  Drawer,
  Form,
  FormItem,
  Input,
  InputNumber,
  message,
  Modal,
  Pagination,
  Radio,
  RadioGroup,
  Select,
  Spin,
  Table,
} from 'antdv-next';

import { admissionApi } from '#/api/admissions';
import { billingApi } from '#/api/billing';
import { listGuardianContactsApi, listStudentsApi } from '#/api/enrollment';
import { pickApiResponse } from '#/api/types';
import {
  admissionAccessDenied,
  admissionCommandReused,
  admissionConflict,
  admissionError,
  admissionRejected,
  admissionStages,
  displayAge,
  displayCandidate,
  phoneKey,
  stageLabel,
} from '#/features/admissions/model';
import { formatMoney } from '#/features/billing/money';
import {
  ADMISSION_JOURNEY_STATE,
  findAdmissionJourney,
  forgetAdmissionJourney,
  rememberAdmissionJourney,
  STUDENT_DETAIL_ROUTE,
} from '#/features/enrollment/admission-journey';
import { useAdmissionJourneyScope } from '#/features/enrollment/useAdmissionJourneyScope';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { useDictStore } from '#/store/dict';
import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import { useEnrollmentAccess } from '../composables/useEnrollmentAccess';
import RegistrationReceipt from '../student/components/RegistrationReceipt.vue';
import StudentRegistrationForm from '../student/components/StudentRegistrationForm.vue';
import AdmissionProfileFields from './AdmissionProfileFields.vue';

defineOptions({ name: 'EnrollmentAdmissionsPage' });

const router = useRouter();
const route = useRoute();
const tabbar = useTabbarStore();
const journeyScope = useAdmissionJourneyScope();
const store = useAccessStore();
const currentCampus = useCampusStore();
const access = useEnrollmentAccess();
const campuses = shallowRef<AdmissionCampus[]>([]);
const campusId = ref<string>();
const campus = computed(() =>
  campuses.value.find((item) => item.id === campusId.value),
);
const canManage = computed(
  () =>
    !!campus.value?.permissions.includes('enroll:admission:manage') &&
    access.canManageAdmission.value,
);
const canReadMoney = computed(() =>
  access.accessCodes.value.includes('billing:campus:read'),
);
const loading = ref(false);
const listError = ref(false);
const denied = ref(false);
const campusLoading = ref(false);
const campusError = ref(false);
const rows = shallowRef<AdmissionRow[]>([]);
const total = ref(0);
const page = ref(0);
const keyword = ref('');
const stageFilter = ref<AdmissionStage>();
const ageFilter = ref<number>();
const applied = shallowRef({
  keyword: '',
  stage: undefined as AdmissionStage | undefined,
  ageYears: undefined as number | undefined,
});
let workspaceToken = 0;
let listToken = 0;
let detailToken = 0;
let matchToken = 0;
let candidateTimer: ReturnType<typeof setTimeout> | undefined;
let studentQueryToken = 0;
let guardianToken = 0;
const columns = computed(() => [
  { key: 'child', title: $t('admissions.child') },
  { key: 'currentAge', title: $t('admissions.currentAge') },
  { key: 'phone', title: $t('admissions.phone'), dataIndex: 'phone' },
  { key: 'stage', title: $t('admissions.currentStage') },
  { key: 'lastFollowedAt', title: $t('admissions.lastFollowed') },
  { key: 'actions', title: $t('admissions.actions') },
]);
const dictStore = useDictStore();
const stageOptions = computed(() =>
  admissionStages.map((value) => ({
    value,
    label: dictStore.getLabel('admission_stage', value, stageLabel(value)),
  })),
);

function admissionStageTone(stage: AdmissionStage): KmpStatusTone {
  switch (stage) {
    case 'ENROLLED': {
      return 'success';
    }
    case 'INTENT': {
      return 'warning';
    }
    case 'LOST': {
      return 'neutral';
    }
    case 'PHONE':
    case 'VISIT': {
      return 'info';
    }
  }
}

const panel = ref<
  'detail' | 'edit' | 'enroll' | 'new' | 'newStudent' | 'result'
>();
const outcome = shallowRef<RegistrationOutcome>();
const confirmingEnroll = ref(false);
const commandReused = ref(false);
const selectedId = ref<string>();
const detail = shallowRef<AdmissionDetail>();
const detailLoading = ref(false);
const detailError = ref(false);
const noteError = ref(false);
const notes = shallowRef<AdmissionNote[]>([]);
const notesPage = ref(0);
const notesPages = ref(0);
const notesLoading = ref(false);
const noteEditor = shallowRef<'new' | AdmissionNote>();
const noteBody = ref('');
const profile = ref<Partial<AdmissionProfile>>({});
const firstNote = ref('');
const initialStage = ref<AdmissionInitialStage>('PHONE');
const matches = shallowRef<AdmissionCandidate[]>([]);
const matchError = ref(false);
const samePhoneHidden = ref(false);
const pending = shallowRef<(commandId: string) => Promise<void>>();
const pendingId = ref<string>();
const saving = ref(false);
const money = ref<string>();
const studentKeyword = ref('');
const students = shallowRef<StudentView[]>([]);
const studentPage = ref(1);
const studentTotal = ref(0);
const studentLoading = ref(false);
const studentError = ref(false);
const studentId = ref<string>();
const guardians = shallowRef<GuardianContactView[]>();
const guardianError = ref(false);
let returnTo: HTMLElement | null;
const draftBeforeDetail = ref(false);
const registrationBusy = ref(false);
const listHeading = ref<HTMLElement>();
const listArea = ref<HTMLElement>();
const admissionSummary = ref<HTMLElement>();
const studentLinkArea = ref<HTMLElement>();
const restoreError = ref(false);
const restoreNotice = ref('');
const restoredOutsidePage = ref(false);
const restoring = ref(false);
let restoration = findAdmissionJourney(journeyScope.value);
let drawerPosition: AdmissionJourney | undefined;
let preparedTarget: string | undefined;
let confirmingLeave: Promise<boolean> | undefined;
let rowAction: AdmissionJourney['rowAction'] = 'child';

function localTime(value?: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: campus.value?.timeZone,
  }).format(new Date(value));
}

async function loadCampuses() {
  const token = ++workspaceToken;
  campusError.value = false;
  campusLoading.value = true;
  try {
    const allowed = await admissionApi.campuses();
    const result = allowed.filter((item) => item.id === currentCampus.campusId);
    if (token !== workspaceToken) return;
    campuses.value = result;
    if (
      restoration &&
      !result.some((item) => item.id === restoration?.campusId)
    ) {
      exitInvalidSource();
      return;
    }
    campusId.value = result.at(0)?.id;
    if (restoration) {
      campusLoading.value = false;
      await nextTick();
      await restoreJourney();
    }
  } catch (error) {
    if (token !== workspaceToken) return;
    campusError.value = true;
    denied.value = admissionAccessDenied(error);
    if (restoration && denied.value) exitInvalidSource();
    else if (restoration) restoreError.value = true;
  } finally {
    if (token === workspaceToken) campusLoading.value = false;
  }
}

async function loadList() {
  if (!campusId.value || !access.canReadAdmission.value) return false;
  const token = ++listToken;
  listError.value = false;
  loading.value = true;
  try {
    const result = await admissionApi.list({
      campusId: campusId.value,
      page: page.value,
      ...applied.value,
    });
    if (token !== listToken) return false;
    rows.value = result.items;
    total.value = Number(result.total);
    return true;
  } catch (error) {
    if (token !== listToken) return false;
    listError.value = true;
    if (admissionAccessDenied(error)) {
      denied.value = true;
      rows.value = [];
    }
    return false;
  } finally {
    if (token === listToken) loading.value = false;
  }
}

function search() {
  applied.value = {
    keyword: keyword.value.trim(),
    stage: stageFilter.value,
    ageYears: ageFilter.value ?? undefined,
  };
  page.value = 0;
  void loadList();
}

function resetFilters() {
  keyword.value = '';
  stageFilter.value = undefined;
  ageFilter.value = undefined;
  search();
}

function forceClose() {
  detailToken++;
  studentQueryToken++;
  guardianToken++;
  panel.value = undefined;
  outcome.value = undefined;
  confirmingEnroll.value = false;
  commandReused.value = false;
  selectedId.value = undefined;
  detail.value = undefined;
  notes.value = [];
  noteEditor.value = undefined;
  noteBody.value = '';
  money.value = undefined;
  pending.value = undefined;
  pendingId.value = undefined;
  saving.value = false;
  draftBeforeDetail.value = false;
  registrationBusy.value = false;
  restoredOutsidePage.value = false;
}

watch(
  [
    () => store.currentTenantId,
    () => journeyScope.value?.accountId,
    () => journeyScope.value?.employeeId,
    access.canReadAdmission,
  ],
  () => {
    workspaceToken++;
    listToken++;
    forceClose();
    campuses.value = [];
    rows.value = [];
    total.value = 0;
    denied.value = false;
    campusId.value = undefined;
    campusLoading.value = false;
    loading.value = false;
    if (restoration && !findAdmissionJourney(journeyScope.value))
      exitInvalidSource();
    else if (restoration && !access.canReadAdmission.value) exitInvalidSource();
    else if (access.canReadAdmission.value) void loadCampuses();
  },
  { immediate: true },
);

watch(campusId, () => {
  listToken++;
  forceClose();
  profile.value = {};
  firstNote.value = '';
  matches.value = [];
  rows.value = [];
  total.value = 0;
  denied.value = false;
  if (!restoration || campusId.value !== restoration.campusId) resetFilters();
});

onBeforeUnmount(() => {
  workspaceToken++;
  listToken++;
  matchToken++;
  clearTimeout(candidateTimer);
  forceClose();
  if (restoration) forgetAdmissionJourney(restoration.token);
});

async function loadNotes(next: number, token = detailToken) {
  if (!selectedId.value) return false;
  notesLoading.value = true;
  noteError.value = false;
  try {
    const result = await admissionApi.notes(selectedId.value, next);
    if (token !== detailToken) return false;
    notes.value = next ? [...notes.value, ...result.items] : result.items;
    notesPage.value = result.page;
    notesPages.value = Number(result.totalPages);
    return true;
  } catch {
    if (token === detailToken) noteError.value = true;
    return false;
  } finally {
    if (token === detailToken) notesLoading.value = false;
  }
}

async function loadMoney(id: string, token: number) {
  if (!campusId.value || !canReadMoney.value) return;
  try {
    const result = await billingApi(campusId.value).deposits({
      admissionId: id,
      size: 1,
    });
    if (token === detailToken) money.value = result.remainingTotalCents;
  } catch {
    if (token === detailToken) money.value = undefined;
  }
}

async function openDetail(id: string) {
  if (!panel.value) returnTo = document.activeElement as HTMLElement;
  const token = ++detailToken;
  selectedId.value = id;
  detail.value = undefined;
  money.value = undefined;
  notes.value = [];
  notesPage.value = 0;
  notesPages.value = 0;
  noteEditor.value = undefined;
  detailError.value = false;
  detailLoading.value = true;
  panel.value = 'detail';
  try {
    const result = await admissionApi.detail(id);
    if (token !== detailToken) return;
    if (result.campusId !== currentCampus.campusId) {
      detailError.value = true;
      return;
    }
    detail.value = result;
    await Promise.all([loadNotes(0, token), loadMoney(id, token)]);
  } catch {
    if (token === detailToken) detailError.value = true;
  } finally {
    if (token === detailToken) detailLoading.value = false;
  }
}

function confirm(title: string, content?: string, leave = false) {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      title,
      content,
      autoFocusButton: 'cancel',
      ...(leave && {
        autoFocusButton: 'cancel',
        cancelText: $t('admissionJourney.stay'),
        okText: $t('admissionJourney.discardAndLeave'),
      }),
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

function allowLeave() {
  if (
    saving.value ||
    pending.value ||
    registrationBusy.value ||
    confirmingEnroll.value
  ) {
    message.warning($t('admissionJourney.busy'));
    return Promise.resolve(false);
  }
  const dirty =
    ['edit', 'enroll', 'new', 'newStudent'].includes(panel.value ?? '') ||
    noteEditor.value ||
    draftBeforeDetail.value;
  if (!dirty) return Promise.resolve(true);
  confirmingLeave ??= confirm(
    $t('admissions.discard'),
    undefined,
    true,
  ).finally(() => {
    confirmingLeave = undefined;
  });
  return confirmingLeave;
}

onBeforeRouteLeave(async (to, from) => {
  if (
    preparedTarget &&
    String(to.params.studentId ?? '') === preparedTarget &&
    to.name === STUDENT_DETAIL_ROUTE
  )
    return true;
  if (!access.canReadAdmission.value || !panel.value || (await allowLeave()))
    return true;
  if (!access.canReadAdmission.value) return true;
  if (!tabbar.getTabs.some((tab) => tab.path === from.path))
    tabbar.addTab(from);
  return false;
});

async function closePanel() {
  if (panel.value === 'result') {
    await returnFromResult();
    return;
  }
  if (!(await allowLeave())) return;
  forceClose();
}

function restoreRowFocus() {
  (returnTo?.isConnected ? returnTo : listHeading.value)?.focus({
    preventScroll: true,
  });
}

function onDrawerTransition(open: boolean) {
  if (open) {
    applyDrawerPosition();
  } else {
    drawerPosition = undefined;
    restoreRowFocus();
  }
}

function drawerBody() {
  return admissionSummary.value?.closest<HTMLElement>('.ant-drawer-body');
}

function applyDrawerPosition() {
  const record = drawerPosition;
  if (!record || panel.value !== 'detail' || !admissionSummary.value) return;
  const link =
    studentLinkArea.value?.querySelector('button') ?? admissionSummary.value;
  link.focus({ preventScroll: true });
  drawerBody()?.scrollTo({ top: record.drawerScroll });
  getLayoutScrollElement()?.scrollTo({ top: record.listScroll });
}

watch(
  admissionSummary,
  (element) => {
    if (!element || !drawerPosition) return;
    // 首次打开会延迟挂载抽屉，不能只依赖进入动画回调。
    requestAnimationFrame(() => requestAnimationFrame(applyDrawerPosition));
  },
  { flush: 'post' },
);

function openRow(id: string, action: AdmissionJourney['rowAction']) {
  rowAction = action;
  drawerPosition = undefined;
  void openDetail(id);
}

async function viewStudent() {
  const row = detail.value;
  const scope = journeyScope.value;
  if (
    row?.stage !== 'ENROLLED' ||
    !row.studentId ||
    !scope ||
    !access.canReadStudent.value ||
    !(await allowLeave()) ||
    preparedTarget ||
    !access.canReadAdmission.value ||
    detail.value !== row ||
    row.campusId !== campusId.value
  )
    return;

  const token = crypto.randomUUID();
  rememberAdmissionJourney({
    admissionId: row.id,
    campusId: row.campusId,
    drawerScroll: drawerBody()?.scrollTop ?? 0,
    filters: { ...applied.value },
    listScroll: getLayoutScrollElement()?.scrollTop ?? 0,
    notesPage: notesPage.value,
    page: page.value,
    rowAction,
    scope,
    sourcePath: route.fullPath,
    studentId: row.studentId,
    token,
  });
  preparedTarget = row.studentId;
  try {
    const failure = await router.push({
      name: STUDENT_DETAIL_ROUTE,
      params: { studentId: row.studentId },
      state: { [ADMISSION_JOURNEY_STATE]: token },
    });
    if (failure) forgetAdmissionJourney(token);
    else if (panel.value === 'result') {
      outcome.value = undefined;
      panel.value = 'detail';
    }
  } catch {
    forgetAdmissionJourney(token);
    message.error($t('admissions.lookupFailed'));
  } finally {
    preparedTarget = undefined;
  }
}

function finishRestoration() {
  if (restoration) forgetAdmissionJourney(restoration.token);
  restoration = undefined;
  restoreError.value = false;
}

function exitInvalidSource() {
  finishRestoration();
  message.warning($t('admissionJourney.scopeChanged'));
  void router.replace(
    access.canReadStudent.value
      ? { name: 'EnrollmentStudentList' }
      : '/dashboard/workspace',
  );
}

async function abandonRestore() {
  if (restoring.value) return;
  finishRestoration();
  if (campusError.value) await loadCampuses();
  else if (rows.value.length === 0) await loadList();
  listHeading.value?.focus({ preventScroll: true });
}

function retryRestore() {
  if (campusError.value) void loadCampuses();
  else void restoreJourney();
}

async function restoreJourney() {
  const record = restoration;
  if (!record || restoring.value) return;
  if (
    findAdmissionJourney(journeyScope.value) !== record ||
    !access.canReadAdmission.value ||
    record.campusId !== campusId.value
  ) {
    exitInvalidSource();
    return;
  }

  const token = workspaceToken;
  const stillCurrent = () =>
    token === workspaceToken &&
    restoration === record &&
    campusId.value === record.campusId &&
    access.canReadAdmission.value &&
    findAdmissionJourney(journeyScope.value) === record;
  restoring.value = true;
  restoreError.value = false;
  restoreNotice.value = '';
  try {
    keyword.value = record.filters.keyword;
    stageFilter.value = record.filters.stage;
    ageFilter.value = record.filters.ageYears;
    applied.value = {
      keyword: keyword.value,
      stage: stageFilter.value,
      ageYears: ageFilter.value,
    };
    page.value = record.page;
    if (!(await loadList())) {
      if (stillCurrent()) {
        if (denied.value) exitInvalidSource();
        else restoreError.value = true;
      }
      return;
    }
    if (!stillCurrent()) return;
    const lastPage = Math.max(0, Math.ceil(total.value / 20) - 1);
    if (page.value > lastPage) {
      page.value = lastPage;
      restoreNotice.value = 'admissionJourney.pageChanged';
      if (!(await loadList())) {
        if (stillCurrent()) {
          if (denied.value) exitInvalidSource();
          else restoreError.value = true;
        }
        return;
      }
    }
    if (!stillCurrent()) return;
    const current = await admissionApi.detail(record.admissionId);
    if (!stillCurrent()) return;
    if (
      current.stage !== 'ENROLLED' ||
      current.studentId !== record.studentId ||
      current.campusId !== record.campusId
    ) {
      restoreNotice.value = 'admissionJourney.recordChanged';
      finishRestoration();
      await nextTick();
      listHeading.value?.focus({ preventScroll: true });
      return;
    }

    const detailRequest = ++detailToken;
    selectedId.value = record.admissionId;
    notes.value = [];
    notesPage.value = 0;
    notesPages.value = 0;
    for (let next = 0; next <= record.notesPage; next++) {
      if (!(await loadNotes(next, detailRequest))) {
        if (stillCurrent()) restoreError.value = true;
        return;
      }
      if (!stillCurrent() || next + 1 >= notesPages.value) break;
    }
    if (!stillCurrent()) return;
    restoring.value = false;
    await nextTick();
    if (!stillCurrent()) return;
    getLayoutScrollElement()?.scrollTo({ top: record.listScroll });
    returnTo =
      listArea.value?.querySelector<HTMLElement>(
        `[data-admission-${record.rowAction}="${CSS.escape(record.admissionId)}"]`,
      ) ??
      listHeading.value ??
      null;
    restoredOutsidePage.value = !rows.value.some(
      (row) => row.id === record.admissionId,
    );
    rowAction = record.rowAction;
    detail.value = current;
    detailError.value = false;
    detailLoading.value = false;
    drawerPosition = record;
    panel.value = 'detail';
    void loadMoney(record.admissionId, detailRequest);
    finishRestoration();
  } catch (error) {
    if (!stillCurrent()) return;
    if (admissionAccessDenied(error)) {
      exitInvalidSource();
    } else if (Number(pickApiResponse(error)?.code) === 51_002) {
      restoreNotice.value = 'admissionJourney.recordChanged';
      finishRestoration();
      await nextTick();
      listHeading.value?.focus({ preventScroll: true });
    } else restoreError.value = true;
  } finally {
    restoring.value = false;
  }
}

function startNew() {
  returnTo = document.activeElement as HTMLElement;
  profile.value = {};
  initialStage.value = 'PHONE';
  firstNote.value = '';
  samePhoneHidden.value = false;
  panel.value = 'new';
}

async function findSamePhone() {
  const token = ++matchToken;
  matchError.value = false;
  matches.value = [];
  const phone = phoneKey(profile.value.phone ?? '');
  if (panel.value !== 'new' || !campusId.value || !/^\+?\d{7,15}$/.test(phone))
    return;
  const params = new URLSearchParams({
    phone,
    purpose: 'REGISTER',
    campusId: campusId.value,
  });
  try {
    const result = await admissionApi.matches(params);
    if (token === matchToken) matches.value = result.items;
  } catch {
    if (token === matchToken) matchError.value = true;
  }
}

watch([() => profile.value.phone, panel, campusId], () => {
  matchToken++;
  clearTimeout(candidateTimer);
  matches.value = [];
  matchError.value = false;
  samePhoneHidden.value = false;
  if (panel.value === 'new')
    candidateTimer = setTimeout(() => void findSamePhone(), 300);
});

async function execute(operation?: (key: string) => Promise<void>) {
  if (saving.value || commandReused.value) return;
  if (operation && !pending.value) {
    pending.value = operation;
    pendingId.value = crypto.randomUUID();
  }
  if (!pending.value || !pendingId.value) return;
  saving.value = true;
  const token = workspaceToken;
  try {
    await pending.value(pendingId.value);
    if (token !== workspaceToken) return;
    pending.value = undefined;
    pendingId.value = undefined;
  } catch (error) {
    if (token !== workspaceToken) return;
    const code = Number(pickApiResponse(error)?.code);
    if (admissionCommandReused(error)) {
      pending.value = undefined;
      pendingId.value = undefined;
      commandReused.value = true;
      message.error(admissionError(error));
      return;
    }
    if (admissionRejected(error)) {
      pending.value = undefined;
      pendingId.value = undefined;
    }
    if (admissionAccessDenied(error)) {
      forceClose();
      denied.value = true;
      rows.value = [];
    }
    if (panel.value === 'enroll' && code === 51_002) {
      forceClose();
      void loadList();
    }
    if ((admissionConflict(error) || code === 51_007) && selectedId.value) {
      const id = selectedId.value;
      studentId.value = undefined;
      try {
        const latest = await admissionApi.detail(id);
        if (selectedId.value === id && token === workspaceToken) {
          detail.value = latest;
          if (latest.stage === 'ENROLLED' && panel.value === 'enroll') {
            panel.value = 'detail';
          }
        }
      } catch {
        if (selectedId.value === id) detailError.value = true;
      }
    }
    message.error(
      pending.value ? $t('admissions.unknownResult') : admissionError(error),
    );
  } finally {
    if (token === workspaceToken) saving.value = false;
  }
}

function submitProfile() {
  const draft = profile.value;
  const phone = draft.phone?.trim() ?? '';
  if (
    !campusId.value ||
    !/^\+?\d{7,15}$/.test(phoneKey(phone)) ||
    typeof draft.ageYears !== 'number' ||
    !Number.isInteger(draft.ageYears) ||
    draft.ageYears < 0 ||
    draft.ageYears > 120 ||
    (draft.ageMonths !== null &&
      draft.ageMonths !== undefined &&
      (!Number.isInteger(draft.ageMonths) ||
        draft.ageMonths < 0 ||
        draft.ageMonths > 11))
  ) {
    message.warning($t('admissions.requiredProfile'));
    return;
  }
  const targetCampus = campusId.value;
  const stage = initialStage.value;
  const note = firstNote.value.trim() || undefined;
  const payload = {
    ...draft,
    phone,
    ageYears: draft.ageYears,
    ageMonths: draft.ageMonths ?? undefined,
    birthMonth: draft.birthMonth || undefined,
  };
  const record = panel.value === 'edit' ? detail.value : undefined;
  void execute(async (commandId) => {
    const token = workspaceToken;
    const result = record
      ? await admissionApi.revise(record.id, {
          commandId,
          expectedVersion: record.version,
          profile: payload,
        })
      : await admissionApi.register({
          commandId,
          campusId: targetCampus,
          profile: payload,
          stage,
          firstNote: note,
        });
    if (token !== workspaceToken || targetCampus !== campusId.value) return;
    message.success($t('admissions.saved'));
    await Promise.all([openDetail(result.admissionId), loadList()]);
  });
}

const stageSelectKey = ref(0);

async function changeStage(value: AdmissionStage) {
  const record = detail.value;
  if (!record || value === 'ENROLLED' || value === record.stage) return;
  if (
    value === 'LOST' &&
    !(await confirm($t('admissions.confirmDrop'), $t('admissions.keepMoney')))
  ) {
    stageSelectKey.value++;
    return;
  }
  void execute(async (commandId) => {
    await admissionApi.stage(record.id, {
      commandId,
      expectedVersion: record.version,
      stage: value,
    });
    if (selectedId.value === record.id)
      await Promise.all([openDetail(record.id), loadList()]);
  });
}

function submitNote() {
  const record = detail.value;
  const note = noteEditor.value;
  const body = noteBody.value.trim();
  if (!record || !note || !body) return;
  void execute(async (commandId) => {
    await (note === 'new'
      ? admissionApi.addNote(record.id, { commandId, body })
      : admissionApi.reviseNote(record.id, note.id, {
          commandId,
          expectedVersion: note.version,
          body,
        }));
    if (selectedId.value !== record.id) return;
    noteEditor.value = undefined;
    await Promise.all([loadNotes(0), loadList()]);
  });
}

async function findStudents(next = 1) {
  if (!access.canReadStudent.value || pending.value || confirmingEnroll.value)
    return;
  const token = ++studentQueryToken;
  studentId.value = undefined;
  students.value = [];
  studentError.value = false;
  studentLoading.value = true;
  try {
    const query = studentKeyword.value.trim();
    const result = await listStudentsApi({
      keyword: query && !/^[0-9]+$/.test(query) ? query : undefined,
      studentId: /^[0-9]+$/.test(query) ? query : undefined,
      status: 'ACTIVE',
      page: next,
      size: 10,
    });
    if (token !== studentQueryToken) return;
    students.value = result.items;
    studentPage.value = result.page;
    studentTotal.value = Number(result.total);
  } catch {
    if (token === studentQueryToken) studentError.value = true;
  } finally {
    if (token === studentQueryToken) studentLoading.value = false;
  }
}

watch(studentId, async (id) => {
  const token = ++guardianToken;
  guardians.value = undefined;
  guardianError.value = false;
  if (!id || !access.canReadStudent.value) return;
  try {
    const result = await listGuardianContactsApi(id);
    if (token === guardianToken) guardians.value = result.items;
  } catch {
    if (token === guardianToken) guardianError.value = true;
  }
});

function showResult(result: RegistrationOutcome) {
  outcome.value = result;
  if (detail.value && result.admission) {
    detail.value = {
      ...detail.value,
      stage: 'ENROLLED',
      studentId: result.studentId,
    };
  }
  registrationBusy.value = false;
  panel.value = 'result';
  void loadList();
}

async function returnFromResult() {
  const id = outcome.value?.admission?.id;
  outcome.value = undefined;
  if (id) await openDetail(id);
}

function openResultStudent(id: string) {
  if (id === outcome.value?.studentId) void viewStudent();
  else if (access.canReadStudent.value)
    void router.push(`/enrollment/student/${id}`);
}

async function refreshBookingTarget() {
  const id = detail.value?.id;
  const token = detailToken;
  if (!id) return;
  detailError.value = true;
  try {
    const latest = await admissionApi.detail(id);
    if (token === detailToken) {
      detail.value = latest;
      detailError.value = false;
    }
  } catch (error) {
    if (token !== detailToken) return;
    if (
      Number(pickApiResponse(error)?.code) === 51_002 ||
      admissionAccessDenied(error)
    ) {
      forceClose();
      void loadList();
    } else {
      detailError.value = true;
    }
  }
}

async function backFromBooking() {
  if (!(await allowLeave())) return;
  if (commandReused.value && detail.value) {
    commandReused.value = false;
    await openDetail(detail.value.id);
    return;
  }
  panel.value = 'detail';
}

watch(access.canReadStudent, (allowed) => {
  if (allowed) return;
  studentQueryToken++;
  guardianToken++;
  students.value = [];
  studentId.value = undefined;
  guardians.value = undefined;
});
async function enrollExisting() {
  const record = detail.value;
  const id = studentId.value;
  const selected = students.value.find((student) => student.studentId === id);
  if (
    !record ||
    record.stage === 'ENROLLED' ||
    !id ||
    !guardians.value ||
    !selected ||
    detailError.value ||
    confirmingEnroll.value ||
    commandReused.value ||
    saving.value ||
    pending.value ||
    !canManage.value ||
    !access.canReadStudent.value
  )
    return;
  if (record.stage === 'LOST') {
    confirmingEnroll.value = true;
    const confirmed = await confirm(
      $t('admissions.confirmLost'),
      `${record.campusName} · ${displayCandidate(record)}`,
    );
    confirmingEnroll.value = false;
    if (
      !confirmed ||
      record !== detail.value ||
      studentId.value !== id ||
      !canManage.value ||
      !access.canReadStudent.value
    )
      return;
  }
  void execute(async (commandId) => {
    const receipt = await admissionApi.enroll(record.id, {
      commandId,
      expectedVersion: record.version,
      origin: 'ADMISSION',
      existingStudentId: id,
      confirmLost: record.stage === 'LOST',
    });
    if (selectedId.value === record.id && campusId.value === record.campusId) {
      showResult({
        admission: { ...record, id: receipt.admissionId },
        created: false,
        origin: 'ADMISSION',
        studentId: receipt.studentId ?? id,
        studentName: selected.name,
      });
    }
  });
}
</script>

<template>
  <div ref="listArea" class="kmp-admissions p-5">
    <div ref="listHeading" class="kmp-focus-ring" tabindex="-1">
      <KmpPageHeader :badge="campus?.name" :title="$t('admissions.title')">
        <template #actions>
          <Button v-if="canManage && !denied" type="primary" @click="startNew">
            {{ $t('admissions.new') }}
          </Button>
        </template>
      </KmpPageHeader>
    </div>

    <Alert
      v-if="restoreError"
      class="mb-3"
      type="error"
      :message="$t('admissionJourney.resumeFailed')"
    >
      <template #action>
        <Button size="small" @click="retryRestore">
          {{ $t('admissions.retry') }}
        </Button>
        <Button size="small" type="link" @click="abandonRestore">
          {{ $t('admissionJourney.abandon') }}
        </Button>
      </template>
    </Alert>
    <Alert
      v-if="restoreNotice"
      class="mb-3"
      type="info"
      :message="$t(restoreNotice)"
    />
    <Spin v-if="campusLoading || restoring" />
    <Alert
      v-else-if="
        denied || !access.canReadAdmission.value || (!campusError && !campus)
      "
      show-icon
      type="warning"
      :message="$t('admissions.noAccess')"
    />
    <template v-else-if="campusError && !restoreError">
      <Alert show-icon type="error" :message="$t('admissions.lookupFailed')" />
      <Button class="mt-2" @click="loadCampuses">
        {{ $t('admissions.retry') }}
      </Button>
    </template>
    <template v-else-if="!restoreError">
      <div class="kmp-toolbar mb-4" data-testid="kmp-admissions-filter-bar">
        <Input
          v-model:value="keyword"
          allow-clear
          class="w-full sm:w-64"
          :aria-label="$t('admissions.searchHint')"
          :placeholder="$t('admissions.searchHint')"
          @press-enter="search"
        />
        <Select
          v-model:value="stageFilter"
          allow-clear
          class="min-w-36"
          :aria-label="$t('admissions.currentStage')"
          :placeholder="$t('admissions.currentStage')"
          :options="stageOptions"
        />
        <InputNumber
          v-model:value="ageFilter"
          :aria-label="$t('admissions.currentAge')"
          :placeholder="$t('admissions.currentAge')"
          :min="0"
          :precision="0"
          class="w-32"
        />
        <Button @click="search">{{ $t('admissions.search') }}</Button>
        <Button type="text" @click="resetFilters">
          {{ $t('admissions.reset') }}
        </Button>
      </div>
      <Alert
        v-if="listError"
        class="mb-3"
        show-icon
        type="error"
        :message="$t('admissions.lookupFailed')"
      >
        <template #action>
          <Button size="small" @click="loadList">
            {{ $t('admissions.retry') }}
          </Button>
        </template>
      </Alert>
      <Table
        class="kmp-table"
        :data-source="rows"
        :columns="columns"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 760 }"
        row-key="id"
        size="small"
      >
        <template #emptyText>
          {{
            $t(
              applied.keyword || applied.stage || applied.ageYears != null
                ? 'admissions.noMatches'
                : 'admissions.empty',
            )
          }}
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'child'">
            <Button
              size="small"
              type="link"
              class="h-auto! px-0! py-0! text-left font-medium"
              :data-admission-child="record.id"
              @click="openRow(record.id, 'child')"
            >
              {{
                record.nickname?.trim() ||
                $t('admissions.unnamed', { id: record.id })
              }}
            </Button>
          </template>
          <template v-else-if="column.key === 'currentAge'">
            <span class="kmp-tabular">{{ displayAge(record.currentAge) }}</span>
          </template>
          <template v-else-if="column.key === 'phone'">
            <span class="kmp-tabular font-mono">{{ record.phone }}</span>
          </template>
          <template v-else-if="column.key === 'stage'">
            <KmpStatusPill
              :label="
                dictStore.getLabel(
                  'admission_stage',
                  record.stage,
                  stageLabel(record.stage),
                )
              "
              :tone="admissionStageTone(record.stage)"
            />
          </template>
          <template v-else-if="column.key === 'lastFollowedAt'">
            <span class="kmp-tabular text-muted-foreground">
              {{ localTime(record.lastFollowedAt) }}
            </span>
          </template>
          <template v-else-if="column.key === 'actions'">
            <Button
              class="px-0!"
              size="small"
              type="link"
              :data-admission-view="record.id"
              @click="openRow(record.id, 'view')"
            >
              {{ $t('admissions.view') }}
            </Button>
          </template>
        </template>
      </Table>
      <Pagination
        class="mt-3 flex justify-end"
        :current="page + 1"
        :total="total"
        :page-size="20"
        :show-size-changer="false"
        @change="
          (next: number) => {
            page = next - 1;
            loadList();
          }
        "
      />
    </template>

    <Drawer
      :open="!!panel"
      size="min(100vw, 560px)"
      :mask-closable="false"
      :keyboard="!pending && !registrationBusy && !confirmingEnroll"
      :focusable="{ focusTriggerAfterClose: false }"
      :title="
        panel === 'new'
          ? $t('admissions.new')
          : panel === 'edit'
            ? $t('admissions.edit')
            : panel === 'enroll'
              ? $t('admissions.enroll')
              : panel === 'newStudent'
                ? $t('page.enrollment.register.title')
                : panel === 'result'
                  ? $t('admissions.resultTitle')
                  : detail
                    ? displayCandidate(detail)
                    : $t('admissions.title')
      "
      :after-open-change="onDrawerTransition"
      @close="closePanel"
    >
      <Alert
        v-if="commandReused"
        class="mb-4"
        type="warning"
        show-icon
        :message="$t('admissions.commandReview')"
      />
      <Alert
        v-if="pending && !saving"
        class="mb-4"
        type="warning"
        :message="$t('admissions.unknownResult')"
      >
        <template #action>
          <Button @click="execute()">
            {{ $t('admissions.retry') }}
          </Button>
        </template>
      </Alert>
      <Form
        v-if="panel === 'new' || panel === 'edit'"
        layout="vertical"
        :disabled="saving || !!pending"
        @finish="submitProfile"
      >
        <p class="mb-3">{{ campus?.name }}</p>
        <AdmissionProfileFields
          v-model="profile"
          :max-month="
            (panel === 'edit' ? detail?.registeredOn : campus?.today)?.slice(
              0,
              7,
            ) ?? ''
          "
        >
          <template #matches>
            <div v-if="matchError" class="mt-2">
              <Alert type="warning" :message="$t('admissions.lookupFailed')" />
              <Button type="link" @click="findSamePhone">
                {{ $t('admissions.retry') }}
              </Button>
            </div>
            <div
              v-else-if="matches.length && !samePhoneHidden"
              class="mt-2 space-y-1"
            >
              <p>{{ $t('admissions.samePhone') }}</p>
              <Button
                v-for="item in matches"
                :key="item.id"
                type="link"
                class="block whitespace-normal text-left"
                @click="
                  draftBeforeDetail = true;
                  openDetail(item.id);
                "
              >
                {{ displayCandidate(item) }} ·
                {{ displayAge(item.currentAge) }} · {{ stageLabel(item.stage) }}
              </Button>
              <Button size="small" @click="samePhoneHidden = true">
                {{ $t('admissions.differentChild') }}
              </Button>
            </div>
          </template>
          <FormItem
            v-if="panel === 'new'"
            :label="$t('admissions.currentStage')"
          >
            <Select
              v-model:value="initialStage"
              :options="stageOptions.slice(0, 3)"
            />
          </FormItem>
        </AdmissionProfileFields>
        <FormItem v-if="panel === 'new'" :label="$t('admissions.firstNote')">
          <Input.TextArea v-model:value="firstNote" :maxlength="1000" />
        </FormItem>
      </Form>

      <template v-if="panel === 'detail'">
        <Spin v-if="detailLoading" />
        <Alert
          v-else-if="detailError"
          type="error"
          :message="$t('admissions.lookupFailed')"
        >
          <template #action>
            <Button v-if="selectedId" @click="openDetail(selectedId)">
              {{ $t('admissions.retry') }}
            </Button>
          </template>
        </Alert>
        <template v-else-if="detail">
          <Alert
            v-if="restoredOutsidePage"
            class="mb-3"
            type="info"
            :message="$t('admissionJourney.outsidePage')"
          />
          <div
            ref="admissionSummary"
            tabindex="-1"
            class="kmp-drawer-summary mb-4 flex flex-wrap items-center gap-2"
          >
            <strong class="text-sm">{{ detail.campusName }}</strong>
            <Select
              v-if="canManage && detail.stage !== 'ENROLLED'"
              :key="stageSelectKey"
              :value="detail.stage"
              :disabled="saving || !!pending"
              :aria-label="$t('admissions.changeStage')"
              :options="stageOptions.slice(0, 4)"
              size="small"
              @change="(value) => changeStage(value as AdmissionStage)"
            />
            <KmpStatusPill
              v-else
              :label="
                dictStore.getLabel(
                  'admission_stage',
                  detail.stage,
                  stageLabel(detail.stage),
                )
              "
              :tone="admissionStageTone(detail.stage)"
            />
            <span
              v-if="detail.studentId"
              class="kmp-tabular text-xs text-muted-foreground"
              >{{
                $t('admissions.studentNumber', { id: detail.studentId })
              }}</span>
            <span
              v-if="
                detail.stage === 'ENROLLED' &&
                detail.studentId &&
                access.canReadStudent.value
              "
              ref="studentLinkArea"
            >
              <Button
                class="px-0!"
                size="small"
                type="link"
                @click="viewStudent"
              >
                {{ $t('admissionJourney.viewStudent') }}
              </Button>
            </span>
          </div>
          <dl class="kmp-kv-list break-words">
            <dt>{{ $t('admissions.phone') }}</dt>
            <dd class="kmp-tabular font-mono">{{ detail.phone }}</dd>
            <dt>{{ $t('admissions.currentAge') }}</dt>
            <dd class="kmp-tabular">{{ displayAge(detail.currentAge) }}</dd>
            <dt>{{ $t('admissions.registeredAge') }}</dt>
            <dd class="kmp-tabular">
              {{ detail.profile.ageYears }} {{ $t('admissions.years') }}
              <template v-if="detail.profile.ageMonths != null">
                {{ detail.profile.ageMonths }}
                {{ $t('admissions.months') }}
              </template>
            </dd>
            <dt>{{ $t('admissions.registered') }}</dt>
            <dd class="kmp-tabular">
              {{ detail.registeredOn }} · {{ detail.registeredByName }}
            </dd>
            <dt>{{ $t('admissions.birthMonth') }}</dt>
            <dd class="kmp-tabular">{{ detail.profile.birthMonth || '—' }}</dd>
            <dt>{{ $t('admissions.relation') }}</dt>
            <dd>{{ detail.profile.relation || '—' }}</dd>
            <dt>{{ $t('admissions.area') }}</dt>
            <dd>{{ detail.profile.area || '—' }}</dd>
          </dl>
          <Button
            v-if="canManage"
            class="mt-2"
            :disabled="!!pending"
            @click="
              profile = { ...detail.profile };
              panel = 'edit';
            "
          >
            {{ $t('admissions.edit') }}
          </Button>
          <Alert
            v-if="money != null && canReadMoney"
            class="mt-4"
            type="info"
            :message="`${$t('admissions.deposit')} · ${formatMoney(money)}`"
          >
            <template #action>
              <Button
                type="link"
                @click="
                  router.push({
                    name: 'BillingDeposits',
                    query: { campus: campusId, admission: detail?.id },
                  })
                "
              >
                {{ $t('admissions.viewDeposit') }}
              </Button>
            </template>
          </Alert>
          <section class="mt-5 border-t pt-4">
            <div class="mb-2 flex items-center justify-between gap-2">
              <h2 class="font-semibold">{{ $t('admissions.notes') }}</h2>
              <Button
                v-if="canManage && !noteEditor"
                size="small"
                :disabled="!!pending"
                @click="
                  noteEditor = 'new';
                  noteBody = '';
                "
              >
                {{ $t('admissions.addNote') }}
              </Button>
            </div>
            <div v-if="noteEditor" class="mb-3 grid gap-2">
              <Input.TextArea
                v-model:value="noteBody"
                :aria-label="$t('admissions.notes')"
                :disabled="saving || !!pending"
                :maxlength="1000"
              />
              <div class="flex justify-end gap-2">
                <Button
                  size="small"
                  :disabled="saving || !!pending"
                  @click="noteEditor = undefined"
                >
                  {{ $t('admissions.cancel') }}
                </Button>
                <Button
                  size="small"
                  type="primary"
                  :loading="saving"
                  :disabled="!noteBody.trim() || !!pending"
                  @click="submitNote"
                >
                  {{ $t('admissions.save') }}
                </Button>
              </div>
            </div>
            <p v-if="!notes.length && !noteError">
              {{ $t('admissions.noNotes') }}
            </p>
            <article v-for="note in notes" :key="note.id" class="border-b py-3">
              <div class="flex flex-wrap items-center gap-2 text-sm">
                {{ note.createdByName }} · {{ localTime(note.createdAt) }}
                <small v-if="note.editedAt">
                  {{ $t('admissions.noteEdited') }} {{ note.editedByName }} ·
                  {{ localTime(note.editedAt) }}
                </small>
                <Button
                  v-if="canManage && !noteEditor"
                  class="ml-auto"
                  size="small"
                  type="link"
                  :disabled="!!pending"
                  @click="
                    noteEditor = note;
                    noteBody = note.body;
                  "
                >
                  {{ $t('admissions.editNote') }}
                </Button>
              </div>
              <p class="mt-2 whitespace-pre-wrap break-words">
                {{ note.body }}
              </p>
            </article>
            <Button
              v-if="noteError || notesPage + 1 < notesPages"
              class="mt-2"
              :loading="notesLoading"
              @click="loadNotes(notes.length ? notesPage + 1 : 0)"
            >
              {{ $t(noteError ? 'admissions.retry' : 'admissions.more') }}
            </Button>
          </section>
        </template>
      </template>

      <section v-if="panel === 'enroll' && detail" class="grid gap-3">
        <Alert
          type="info"
          :message="`${displayCandidate(detail)} · ${detail.campusName} · ${displayAge(detail.currentAge)} · ${detail.phone}`"
        />
        <template v-if="access.canReadStudent.value">
          <Input.Search
            v-model:value="studentKeyword"
            :aria-label="$t('admissions.studentSearch')"
            :placeholder="$t('admissions.studentSearch')"
            :loading="studentLoading"
            :disabled="!!pending || confirmingEnroll || saving"
            @search="findStudents()"
          />
          <Alert
            v-if="studentError"
            type="error"
            :message="$t('admissions.lookupFailed')"
          />
          <p v-else-if="!studentLoading && students.length === 0">
            {{ $t('admissions.noMatches') }}
          </p>
          <RadioGroup
            v-model:value="studentId"
            class="grid gap-2"
            :disabled="!!pending || confirmingEnroll || saving"
          >
            <Radio
              v-for="student in students"
              :key="student.studentId"
              :value="student.studentId"
            >
              {{ student.name }} · {{ student.studentId }}
            </Radio>
          </RadioGroup>
          <Pagination
            v-if="studentTotal > 10"
            size="small"
            :current="studentPage"
            :page-size="10"
            :total="studentTotal"
            :show-size-changer="false"
            @change="findStudents"
          />
          <template v-if="studentId">
            <p class="font-medium">
              {{
                students.find((student) => student.studentId === studentId)
                  ?.name
              }}
              · {{ $t('admissions.studentNumber', { id: studentId }) }}
            </p>
            <Alert
              v-if="guardianError"
              type="error"
              :message="$t('admissions.lookupFailed')"
            >
              <template #action>
                <Button
                  @click="
                    async () => {
                      const chosen = studentId;
                      studentId = undefined;
                      await nextTick();
                      studentId = chosen;
                    }
                  "
                >
                  {{ $t('admissions.retry') }}
                </Button>
              </template>
            </Alert>
            <Spin v-else-if="!guardians" size="small" />
            <p v-else>
              {{
                guardians
                  .map((item) =>
                    [item.name, item.relation, item.phone]
                      .filter(Boolean)
                      .join(' '),
                  )
                  .join(' · ') || $t('admissions.noGuardians')
              }}
            </p>
            <p>
              {{
                $t('admissions.confirmationSummary', {
                  id: detail.id,
                  studentId,
                })
              }}
            </p>
          </template>
        </template>
        <Button
          v-if="access.canManageStudent.value"
          :disabled="!!pending || confirmingEnroll || saving || commandReused"
          @click="panel = 'newStudent'"
        >
          {{ $t('page.enrollment.register.title') }}
        </Button>
      </section>

      <RegistrationReceipt
        v-if="panel === 'result' && outcome"
        :outcome="outcome"
        @done="returnFromResult"
        @charge="returnFromResult"
        @open-student="openResultStudent"
      />
      <StudentRegistrationForm
        v-if="panel === 'newStudent' && detail"
        :target="detail"
        :phone="detail.phone"
        :target-unavailable="detailError"
        @busy="(busy) => (registrationBusy = busy)"
        @cancel="
          async (reused) => {
            if (!(await allowLeave())) return;
            if (reused && detail) await openDetail(detail.id);
            else panel = 'enroll';
          }
        "
        @conflict="refreshBookingTarget"
        @refresh-target="refreshBookingTarget"
        @saved="showResult"
      />

      <template v-if="panel !== 'newStudent' && panel !== 'result'" #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <Button
            :disabled="saving || !!pending"
            @click="
              panel === 'edit' || panel === 'enroll'
                ? backFromBooking()
                : closePanel()
            "
          >
            {{ $t('admissions.cancel') }}
          </Button>
          <Button
            v-if="draftBeforeDetail && panel === 'detail'"
            @click="
              draftBeforeDetail = false;
              panel = 'new';
            "
          >
            {{ $t('admissions.returnDraft') }}
          </Button>
          <Button
            v-if="panel === 'new' || panel === 'edit'"
            type="primary"
            :loading="saving"
            :disabled="!!pending || commandReused"
            @click="submitProfile"
          >
            {{ $t('admissions.save') }}
          </Button>
          <Button
            v-if="
              panel === 'detail' &&
              canManage &&
              detail &&
              detail.stage !== 'ENROLLED' &&
              !noteEditor &&
              (access.canReadStudent.value || access.canManageStudent.value)
            "
            type="primary"
            :disabled="!!pending"
            @click="
              panel = 'enroll';
              studentKeyword = '';
              if (access.canReadStudent.value) findStudents();
            "
          >
            {{ $t('admissions.enroll') }}
          </Button>
          <Button
            v-if="panel === 'enroll' && access.canReadStudent.value"
            type="primary"
            :loading="saving"
            :disabled="
              !studentId ||
              !guardians ||
              !!pending ||
              confirmingEnroll ||
              commandReused ||
              !canManage
            "
            @click="enrollExisting"
          >
            {{ $t('admissions.confirmLink') }}
          </Button>
        </div>
      </template>
    </Drawer>
  </div>
</template>

<style scoped>
.kmp-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 10px 12px;
  background: var(--kmp-bg-canvas);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}

.kmp-drawer-summary {
  padding: 10px 12px;
  background: var(--kmp-bg-subtle);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}

.kmp-kv-list {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 16px;
  padding: 12px 14px;
  margin: 0;
  font-size: 13.5px;
  background: var(--kmp-bg-canvas);
  border: 1px solid var(--kmp-border);
  border-radius: 8px;
}

.kmp-kv-list dt {
  font-size: 12.5px;
  color: var(--kmp-text-muted);
}

.kmp-kv-list dd {
  margin: 0;
  color: var(--kmp-text-primary);
}
</style>
