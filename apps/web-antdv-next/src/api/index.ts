/**
 * 应用 API barrel。
 *
 * `clazz.ts` 与本轮新增的 `campus.ts` 都声明了 `CommandAcceptedResponse`，但两者形状不同：
 * 班级 V4 是版本型回执，org 校区族是 `recordedEvents` 回执。这里显式重导出班级模块，
 * 避免 `export *` 同名导出歧义；`#/api` 的 `CommandAcceptedResponse` 归宿区族，
 * 班级旧形状保留为 `ClazzCommandAcceptedResponse`。
 */
export * from './campus';
export {
  closeClazzApi,
  createAcademicTermApi,
  createClazzApi,
  getAcademicTermApi,
  getClazzApi,
  listAcademicTermsApi,
  listClazzesApi,
  reopenClazzApi,
  reviseAcademicTermApi,
  reviseClazzApi,
} from './clazz';
export type {
  AcademicTermDetailView,
  AcademicTermListQuery,
  AcademicTermView,
  CampusView,
  ClazzCloseRequest,
  ClazzDetailQuery,
  ClazzDetailView,
  ClazzListQuery,
  ClazzReopenRequest,
  ClazzView,
  VersionConflictData,
} from './clazz';
export type { CommandAcceptedResponse as ClazzCommandAcceptedResponse } from './clazz';

export * from './clazz-utils';
export * from './constants/school-stage';
export * from './core';

// enrollment（学生档案与班级归属）用**显式列名**重导出：函数 + 类型/常量分开列。
// 与 clazz / campus 无同名冲突，但保持与 clazz 一致"显式列出"的写法，避免日后
// enrollment-utils 新增导出时经由 `export *` 静默与其它模块撞名。
export {
  assignStudentApi,
  buildAssignStudentRequest,
  buildLeaveSchoolRequest,
  buildRegisterStudentRequest,
  buildRemoveStudentRequest,
  buildReviseStudentRequest,
  buildTransferStudentRequest,
  clampStudentPage,
  describeEnrollmentError,
  effectiveEndDateText,
  ENROLLMENT_ERROR_KINDS,
  ENROLLMENT_LIST_PAGE_SIZE,
  ENROLLMENT_PAGE_SIZE_MAX,
  expireDueMembershipsApi,
  getClazzRosterApi,
  getStudentClazzHistoryApi,
  isMembershipOpen,
  leaveSchoolApi,
  listStudentsApi,
  MEMBERSHIP_EFFECTIVE_STATUS_LABELS,
  MEMBERSHIP_REASON_MAX_LENGTH,
  MEMBERSHIP_TYPE_LABELS,
  readClazzRosterShell,
  readStudentClazzHistoryShell,
  readStudentPageShell,
  registerStudentApi,
  removeStudentApi,
  reviseStudentApi,
  shouldReloadAfterError,
  STUDENT_GENDER_MAX_LENGTH,
  STUDENT_NAME_MAX_LENGTH,
  STUDENT_SORT_FIELDS,
  STUDENT_STATUS_LABELS,
  studentListQueryString,
  transferStudentApi,
} from './enrollment';
export type {
  AssignStudentRequest,
  AssignStudentResult,
  ClazzRosterItem,
  ClazzRosterQuery,
  ClazzRosterView,
  ClosedMembership,
  DuplicateLeftHint,
  EnrollmentErrorKind,
  ExpiredMembership,
  ExpireDueRequest,
  ExpireDueResult,
  LeaveSchoolRequest,
  LeaveSchoolResult,
  MembershipEffectiveStatus,
  MembershipType,
  RegisterStudentForm,
  RegisterStudentRequest,
  RegisterStudentResult,
  RemoveStudentRequest,
  RemoveStudentResult,
  ReviseStudentForm,
  ReviseStudentRequest,
  ReviseStudentResult,
  SkippedMembership,
  StudentClazzHistoryItem,
  StudentClazzHistoryQuery,
  StudentClazzHistoryView,
  StudentListQuery,
  StudentPageParams,
  StudentPageResult,
  StudentPageShell,
  StudentSortDirection,
  StudentSortInput,
  StudentSortItem,
  StudentStatus,
  StudentView,
  TransferStudentRequest,
  TransferStudentResult,
} from './enrollment';
