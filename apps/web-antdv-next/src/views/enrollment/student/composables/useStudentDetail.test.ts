import { createApp, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useStudentDetail } from './useStudentDetail';

const fake = vi.hoisted(() => ({
  archive: vi.fn(),
  history: vi.fn(),
  error: vi.fn(),
}));
vi.mock('#/api/enrollment', () => ({
  listStudentsApi: fake.archive,
  getStudentClazzHistoryApi: fake.history,
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('antdv-next', () => ({ message: { error: fake.error } }));
vi.mock('../../composables/useEnrollmentAccess', async () => {
  const { ref } = await import('vue');
  return { useEnrollmentAccess: () => ({ canReadStudent: ref(true) }) };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
let app: ReturnType<typeof createApp>;
let host: HTMLDivElement;
const studentId = ref('a');
function mount() {
  let detail!: ReturnType<typeof useStudentDetail>;
  app = createApp({
    setup() {
      detail = useStudentDetail(studentId);
      return () => null;
    },
  });
  app.mount(host);
  return detail;
}
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}
beforeEach(() => {
  fake.archive.mockReset();
  fake.history.mockReset();
  fake.error.mockReset();
  studentId.value = 'a';
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  app.unmount();
  host.remove();
});

describe('学生详情查询生命周期', () => {
  it('切换学生后档案和归属历史都丢弃旧响应', async () => {
    const oldArchive = deferred();
    const oldHistory = deferred();
    fake.archive.mockReturnValueOnce(oldArchive.promise).mockResolvedValueOnce({
      items: [{ studentId: 'b', name: 'student-b' }],
    });
    fake.history.mockReturnValueOnce(oldHistory.promise).mockResolvedValueOnce({
      items: [],
      studentId: 'b',
      studentName: 'student-b',
    });
    const detail = mount();
    studentId.value = 'b';
    await flush();
    oldArchive.resolve({ items: [{ studentId: 'a', name: 'student-a' }] });
    oldHistory.resolve({ items: [], studentId: 'a', studentName: 'student-a' });
    await flush();
    expect(detail.student.value?.studentId).toBe('b');
    expect(detail.studentName.value).toBe('student-b');
    expect(fake.archive).toHaveBeenCalledTimes(2);
    expect(detail.historyReady.value).toBe(true);
  });

  it('组件卸载后在途档案不能重新写入页面状态', async () => {
    const archive = deferred();
    fake.archive.mockReturnValue(archive.promise);
    fake.history.mockResolvedValue({ items: [] });
    const detail = mount();
    app.unmount();
    archive.resolve({ items: [{ studentId: 'a' }] });
    await flush();
    expect(detail.student.value).toBeNull();
  });

  it('两份读模型必须对应同一学号与观察日期', async () => {
    fake.archive.mockResolvedValue({
      asOfDate: '2026-12-18',
      items: [{ studentId: 'a', name: 'A' }],
    });
    fake.history
      .mockResolvedValueOnce({
        items: [],
        studentId: 'b',
        asOfDate: '2026-12-18',
      })
      .mockResolvedValueOnce({
        items: [],
        studentId: 'a',
        asOfDate: '2026-12-17',
      })
      .mockResolvedValueOnce({
        items: [],
        studentId: 'a',
        asOfDate: '2026-12-18',
      });
    const detail = mount();
    await flush();
    expect(detail.historyFailed.value).toBe(true);
    expect(detail.historyReady.value).toBe(false);
    await detail.loadHistory();
    expect(detail.historyReady.value).toBe(true);
    expect(detail.datesMatch.value).toBe(false);
    await detail.loadHistory();
    expect(detail.datesMatch.value).toBe(true);
  });
});
