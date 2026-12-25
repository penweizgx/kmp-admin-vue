import { computed, ref, shallowRef, watch } from 'vue';

import { getClazzRosterApi } from '#/api/enrollment';

import { mergeStudentNames } from './model';

export interface DirectoryStudent {
  clazzId: string;
  clazzName: string;
  name: null | string;
  studentId: string;
}

interface DirectoryScope {
  campusId: string;
  clazzes: readonly { clazzId: string; displayName: string }[];
}

/**
 * 校区花名册（请假页用）。
 *
 * 请假接口只回 `studentId`，姓名要从学籍名册取。这里**只读取当前考勤范围内**的班级
 * （范围端点已按对象授权过滤），因此不会因为"看得到全校学生"而越权。
 * 缺 `enroll:roster:read` 或个别班级读取失败时只影响对应学生的姓名展示，
 * 列表与受理主流程继续可用（学号兜底）。
 */
export function useStudentDirectory(source: () => DirectoryScope | undefined) {
  const names = shallowRef<Record<string, string>>({});
  const students = shallowRef<DirectoryStudent[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  let token = 0;

  async function load() {
    const current = source();
    const clazzes = current?.clazzes ?? [];
    if (!current?.campusId || clazzes.length === 0) {
      names.value = {};
      students.value = [];
      loading.value = false;
      return;
    }
    const currentToken = ++token;
    loading.value = true;
    failed.value = false;
    const results = await Promise.allSettled(
      clazzes.map(async (clazz) => ({
        clazz,
        roster: await getClazzRosterApi(clazz.clazzId),
      })),
    );
    if (currentToken !== token) return;
    const nextStudents: DirectoryStudent[] = [];
    let errors = 0;
    for (const result of results) {
      if (result.status === 'rejected') {
        errors += 1;
        continue;
      }
      for (const item of result.value.roster.items) {
        nextStudents.push({
          clazzId: item.clazzId,
          clazzName:
            result.value.roster.clazzName || result.value.clazz.displayName,
          name: item.studentName,
          studentId: item.studentId,
        });
      }
    }
    students.value = nextStudents;
    names.value = mergeStudentNames({}, nextStudents);
    failed.value = errors > 0;
    loading.value = false;
  }

  const key = computed(() => {
    const current = source();
    return current?.campusId
      ? JSON.stringify([
          current.campusId,
          current.clazzes.map((clazz) => clazz.clazzId),
        ])
      : undefined;
  });
  watch(
    key,
    () => {
      token += 1;
      names.value = {};
      students.value = [];
      loading.value = false;
      failed.value = false;
      void load();
    },
    { flush: 'sync', immediate: true },
  );

  return { failed, loading, names, reload: load, students };
}
