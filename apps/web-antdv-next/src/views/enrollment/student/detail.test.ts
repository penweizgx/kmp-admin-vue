import type { App, SetupContext } from 'vue';

import { createApp, h, nextTick, reactive, ref, toRefs } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';

import { afterEach, describe, expect, it, vi } from 'vitest';

import StudentDetail from './detail.vue';

const permissions = reactive({
  canManageMembership: false,
  canManageStudent: false,
  canReadAdmission: false,
  canReadClazz: false,
  canReadStudent: true,
  canReadGuardian: false,
  accessCodes: [],
});

vi.mock('#/store/campus', () => ({
  useCampusStore: () => ({ campusId: '51' }),
}));
vi.mock(
  '#/composables/useLatestRequest',
  async () => import('../../../composables/useLatestRequest'),
);
vi.mock('#/api/billing', () => ({ getBillingCampuses: vi.fn() }));
vi.mock('#/features/admissions/model', () => ({
  hasChargeAccess: () => false,
}));
vi.mock(
  '#/features/enrollment/guardian-journey',
  async () => import('../../../features/enrollment/guardian-journey'),
);
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('@vben/stores', () => ({ useTabbarStore: () => ({ getTabs: [] }) }));
vi.mock(
  '#/features/enrollment/admission-journey',
  async () => import('../../../features/enrollment/admission-journey'),
);
vi.mock('#/features/enrollment/useAdmissionJourneyScope', () => ({
  useAdmissionJourneyScope: () => ref(undefined),
}));
vi.mock('#/features/clazz/useClazzAccess', () => ({
  useClazzAccess: () => toRefs(permissions),
}));
vi.mock('../composables/useEnrollmentAccess', () => ({
  useEnrollmentAccess: () => toRefs(permissions),
}));
vi.mock(
  '#/features/attendance/student-month/StudentAttendancePanel.vue',
  () => ({ default: {} }),
);
vi.mock('./components/guardian-contacts-card.vue', () => ({ default: {} }));
vi.mock('./components/study-timeline-card.vue', () => ({ default: {} }));
vi.mock('./components/StudentAssignModal.vue', () => ({ default: {} }));
vi.mock('./components/StudentLeaveModal.vue', () => ({ default: {} }));
vi.mock('./components/StudentRemoveModal.vue', () => ({ default: {} }));
vi.mock('./components/StudentReviseModal.vue', () => ({ default: {} }));
vi.mock('./components/StudentTransferModal.vue', () => ({ default: {} }));
vi.mock('./composables/useStudentDetail', () => ({
  useStudentDetail: () => ({
    history: ref([]),
    historyReady: ref(true),
    datesMatch: ref(true),
    loading: ref(false),
    loadFailed: ref(false),
    openMemberships: ref([]),
    student: ref({ status: 'ACTIVE' }),
    studentName: '小禾',
    summary: { auxiliaryCount: 0, openCount: 0, primaryCount: 0 },
  }),
}));
vi.mock('antdv-next', () => {
  const block = {
    setup(_: unknown, { slots }: SetupContext) {
      return () =>
        h('div', null, [slots.title?.(), slots.extra?.(), slots.default?.()]);
    },
  };
  return {
    Alert: {
      props: ['message'],
      setup(props: { message: string }) {
        return () => h('div', props.message);
      },
    },
    Button: {
      setup(_: unknown, { slots }: SetupContext) {
        return () => h('button', null, slots.default?.());
      },
    },
    Card: block,
    Descriptions: block,
    DescriptionsItem: block,
    Space: block,
    Spin: block,
    Table: {},
    Tag: block,
    Tooltip: block,
  };
});

let app: App | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  app?.unmount();
  host?.remove();
  permissions.canReadStudent = true;
  permissions.canManageMembership = false;
  permissions.canReadClazz = false;
});

describe('学生详情权限', () => {
  it('正确响应读权限撤销及分班操作权限变更', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          component: StudentDetail,
          name: 'EnrollmentStudentDetail',
          path: '/enrollment/student/:studentId',
        },
      ],
    });
    await router.push('/enrollment/student/101');
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(RouterView);
    app.use(router);
    app.mount(host);
    await nextTick();
    const findButton = (key: string) =>
      [...(host?.querySelectorAll('button') ?? [])].find((button) =>
        button.textContent?.includes(key),
      );

    expect(host.textContent).toContain('小禾');
    expect(findButton('page.enrollment.revise.entry')?.disabled).toBe(true);
    expect(
      findButton('page.enrollment.membership.assignEntry'),
    ).toBeUndefined();
    permissions.canManageMembership = true;
    await nextTick();
    expect(
      findButton('page.enrollment.membership.assignEntry'),
    ).toBeUndefined();
    permissions.canReadClazz = true;
    await nextTick();
    expect(findButton('page.enrollment.membership.assignEntry')?.disabled).toBe(
      false,
    );

    permissions.canReadStudent = false;
    await nextTick();
    expect(host.textContent).toContain('page.enrollment.access.detailDenied');
    expect(host.textContent).not.toContain('小禾');
    expect(findButton('admissionJourney.returnWorkspace')).toBeDefined();
    expect(findButton('admissionJourney.returnStudentList')).toBeUndefined();
  });
});
