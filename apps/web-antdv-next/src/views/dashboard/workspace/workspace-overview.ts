import type { AttendanceTodayOverview } from '../../../api/attendance';

import { ErrorCode, pickApiResponse } from '../../../api/types';

// 无考勤对象权限时清空上次概况，保留其他业务区。网络错误仍由读取组件提供重试。
export async function readAttendanceOverview(
  fetchOverview: () => Promise<AttendanceTodayOverview>,
  campusId: string,
) {
  try {
    const overview = await fetchOverview();
    return overview.campusId === campusId ? overview : null;
  } catch (error) {
    if (pickApiResponse(error)?.code === ErrorCode.ACCESS_DENIED) return null;
    throw error;
  }
}

export function summarizeOverview(overview: AttendanceTodayOverview) {
  let students = 0;
  let present = 0;
  let expected = 0;
  let pending = 0;
  let unfinished = 0;
  for (const row of overview.clazzes) {
    students += row.studentCount;
    present += row.summary.presentCount;
    expected += row.summary.expectedCount;
    pending += row.summary.pendingCount;
    if (row.summary.pendingCount > 0) unfinished += 1;
  }
  return {
    students,
    present,
    expected,
    pending,
    unfinished,
    rate: expected ? ((100 * present) / expected).toFixed(1) : undefined,
    classes: overview.clazzes.toSorted(
      (a, b) => b.summary.pendingCount - a.summary.pendingCount,
    ),
  };
}

export function upcomingRange(today: string) {
  const shift = (days: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return { from: shift(1), to: shift(3) };
}

export function billingRecordQuery(campus: { id: string; today: string }) {
  return {
    campus: campus.id,
    from: campus.today,
    to: campus.today,
    status: 'VALID' as const,
  };
}
