import type { Ref } from 'vue';

import type { StudentClazzHistoryItem, StudentView } from '#/api/enrollment';

import { computed, ref, watch } from 'vue';

import { message } from 'antdv-next';

import { getStudentClazzHistoryApi, listStudentsApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import { membershipSummary, sortHistory } from '../page-logic';

export function useStudentDetail(studentId: Ref<string>, scope?: Ref<unknown>) {
  const access = useEnrollmentAccess();
  const archiveRequest = useLatestRequest();
  const historyRequest = useLatestRequest();
  const loading = ref(false);
  const loadFailed = ref(false);
  const historyLoading = ref(false);
  const historyFailed = ref(false);
  const historyReady = ref(false);
  const student = ref<null | StudentView>(null);
  const history = ref<StudentClazzHistoryItem[]>([]);
  /** 端点 54 的根级 `studentName`：档案还没取到时用它兜底显示（行级没有学生姓名）。 */
  const historyStudentName = ref('');
  const asOfDate = ref('');
  const archiveDate = ref('');
  const historyDate = ref('');
  const datesMatch = computed(
    () => !!archiveDate.value && archiveDate.value === historyDate.value,
  );

  const openMemberships = computed(() =>
    history.value.filter((item) => item.validTo === null),
  );
  const summary = computed(() => membershipSummary(history.value));
  const studentName = computed(
    () => student.value?.name ?? historyStudentName.value,
  );
  const statusText = computed(() =>
    student.value?.status === 'LEFT'
      ? $t('page.enrollment.common.statusLeft')
      : $t('page.enrollment.common.statusActive'),
  );

  async function loadArchive(): Promise<void> {
    archiveRequest.invalidate();
    if (!access.canReadStudent.value) return;
    loading.value = true;
    loadFailed.value = false;
    const id = studentId.value;
    await archiveRequest.run(
      () => listStudentsApi({ page: 1, size: 1, studentId: id }),
      {
        onResult: (page) => {
          if (page.items.some((item) => item.studentId !== id)) {
            loadFailed.value = true;
            student.value = null;
            return;
          }
          student.value =
            page.items.find((item) => item.studentId === id) ?? null;
          archiveDate.value = page.asOfDate ?? '';
          asOfDate.value = archiveDate.value;
        },
        onError: (error) => {
          loadFailed.value = true;
          student.value = null;
          const response = pickApiResponse(error);
          message.error(
            resolveErrorMessage(
              response?.code,
              response?.msg,
              $t('page.enrollment.detail.loadFailed'),
            ),
          );
        },
        onSettled: () => {
          loading.value = false;
        },
      },
    );
  }

  async function loadHistory(): Promise<void> {
    historyRequest.invalidate();
    if (!access.canReadStudent.value) return;
    const id = studentId.value;
    historyLoading.value = true;
    historyFailed.value = false;
    historyReady.value = false;
    historyDate.value = '';
    history.value = [];
    await historyRequest.run(() => getStudentClazzHistoryApi(id), {
      onResult: (view) => {
        if (view.studentId !== id) {
          historyFailed.value = true;
          return;
        }
        history.value = sortHistory(view.items);
        historyReady.value = true;
        historyStudentName.value = view.studentName ?? '';
        historyDate.value = view.asOfDate ?? '';
      },
      onError: (error) => {
        historyFailed.value = true;
        const response = pickApiResponse(error);
        message.error(
          resolveErrorMessage(
            response?.code,
            response?.msg,
            $t('page.enrollment.detail.historyFailed'),
          ),
        );
      },
      onSettled: () => {
        historyLoading.value = false;
      },
    });
  }

  /**
   * 写成功 / 手动刷新后的统一重取。
   *
   * 归属一有变动（49 / 50 / 51 / 52）就会改到轨迹的行，而「就读轨迹」卡自己取数、
   * 不在这条链上 ⇒ 用一个自增的信号让它跟着重取（首屏不 bump，见该组件 `refreshToken`）。
   */
  const timelineToken = ref(0);

  function reload(): void {
    void loadArchive();
    void loadHistory();
    timelineToken.value += 1;
  }

  watch(
    [studentId, access.canReadStudent, () => scope?.value],
    () => {
      archiveRequest.invalidate();
      historyRequest.invalidate();
      student.value = null;
      history.value = [];
      historyStudentName.value = '';
      asOfDate.value = '';
      archiveDate.value = '';
      historyDate.value = '';
      loading.value = false;
      loadFailed.value = false;
      historyReady.value = false;
      historyLoading.value = false;
      historyFailed.value = false;
      if (studentId.value && access.canReadStudent.value) {
        void loadArchive();
        void loadHistory();
      }
    },
    { immediate: true, flush: 'sync' },
  );
  return {
    loading,
    loadFailed,
    student,
    history,
    historyReady,
    datesMatch,
    historyLoading,
    historyFailed,
    loadHistory,
    asOfDate,
    openMemberships,
    summary,
    studentName,
    statusText,
    timelineToken,
    reload,
    loadArchive,
  };
}
