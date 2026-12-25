import type { AttendanceHistoryPage } from '../../../api/attendance-types';
import type { AttendanceHistoryTarget } from './useAttendanceHistory';

import { effectScope, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useAttendanceHistory } from './useAttendanceHistory';

const empty: AttendanceHistoryPage = {
  items: [],
  page: 1,
  size: 20,
  total: '0',
  totalPages: 0,
};

describe('考勤日志请求范围', () => {
  it('切换学生立即失效旧页请求，分页保持服务端一基页码', async () => {
    let resolve!: (value: AttendanceHistoryPage) => void;
    const pending = new Promise<AttendanceHistoryPage>((yes) => {
      resolve = yes;
    });
    const load = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(empty);
    const source = ref<AttendanceHistoryTarget | undefined>({
      campusId: '1',
      date: '2026-11-25',
      name: '甲',
      studentId: '2',
    });
    const scope = effectScope();
    const host = scope.run(() => useAttendanceHistory(source, load));
    if (!host) throw new Error('未创建日志范围');
    source.value = {
      campusId: '1',
      date: '2026-11-25',
      name: '乙',
      studentId: '3',
    };
    await Promise.resolve();
    await Promise.resolve();
    resolve({ ...empty, page: 99 });
    await Promise.resolve();
    await Promise.resolve();
    expect(host.page.value).toBe(1);
    expect(load.mock.calls[1]?.[0].studentId).toBe('3');
    source.value = undefined;
    expect(host.data.value).toBeUndefined();
    scope.stop();
  });
});
