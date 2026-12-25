/**
 * 班级任教名单（F4-A）读侧 HTTP 契约：`GET /api/staffing/clazzes/{clazzId}/teachings`（不分页，权限 `staff:teaching:read`）。
 * 写入路径沿用 `./employee.ts` 的员工维度端点；纯逻辑与类型定义在 `./clazz-teaching-utils`。
 * 详见 docs/frontend/design-notes.md#api-clazz-teaching
 */
import type { ClazzTeachingView } from './clazz-teaching-utils';

import { requestClient } from '#/api/request';

import { readClazzTeachingList } from './clazz-teaching-utils';

export type {
  ClazzTeachingBlockState,
  ClazzTeachingError,
  ClazzTeachingErrorKind,
  ClazzTeachingView,
  TeacherSearchState,
} from './clazz-teaching-utils';

export {
  classifyClazzTeachingError,
  countClazzTeachingsByType,
  createTeacherSearchState,
  findClazzTeaching,
  formatTeacherOptionLabel,
  mergeTeacherSearchPage,
  readClazzTeachingList,
  resolveClazzTeachingBlockState,
  TEACHER_SEARCH_PAGE_SIZE,
  teacherSearchQuery,
} from './clazz-teaching-utils';

/**
 * 班级任教名单（`staff:teaching:read`）。
 *
 * `clazzId` 走 `encodeURIComponent`（它在本平台里恒是数字串，编码是防御性的，不改变正常路径）；
 * 载荷用 `readClazzTeachingList` 归一，因此**调用方拿到的恒是数组**。
 *
 * ⚠️ **缺码时不发请求**（后端已接线 `@PreAuthorize`）：发了只会拿到一次 403 红 toast，
 * 而界面会把它渲染成"加载失败"，把权限不足误导成网络问题。判码在调用方
 * （`useEmployeeAccess().canReadClazzTeaching`），本函数不做权限判定。
 */
export async function listClazzTeachingsApi(
  clazzId: string,
): Promise<ClazzTeachingView[]> {
  const data = await requestClient.get<unknown>(
    `/staffing/clazzes/${encodeURIComponent(clazzId)}/teachings`,
  );
  return readClazzTeachingList(data);
}
