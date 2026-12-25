import { describe, expect, it } from 'vitest';

import enrollmentRoutes from '../modules/enrollment';

/**
 * 学生档案路由的形状用例。
 *
 * 这里**不测** `keepAlive`（本模块刻意没开，见 `../modules/enrollment.ts` 头注），
 * 测的是三条"改错了会静默出问题"的约定：
 *
 * 1. 整组路由**不得**出现 `meta.authority`——`accessMode` 是 `'frontend'`，
 *    它用空 `roles` 过滤 `meta.authority` ⇒ 加了会让整组菜单被滤空（不报错、只是菜单消失）；
 * 2. 详情必须 `hideInMenu` + `activePath` 指回列表：否则要么菜单里多出一条永远打不开的项，
 *    要么从详情返回时高亮落到别处；
 * 3. 路径必须是 `/enrollment/student` 与 `/enrollment/student/:studentId`——写进了书签与
 *    "把链接发出去排查问题"的口头约定，改名等于让这些链接 404。
 */
function collectMeta(value: unknown, found: Record<string, unknown>[] = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectMeta(item, found);
    return found;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.meta && typeof record.meta === 'object') {
      found.push(record.meta as Record<string, unknown>);
    }
    for (const child of Object.values(record)) collectMeta(child, found);
  }
  return found;
}

describe('学生档案路由的形状', () => {
  it('整组路由的 meta 里没有 authority（否则菜单会被滤空）', () => {
    const metas = collectMeta(enrollmentRoutes);
    expect(metas.length).toBeGreaterThanOrEqual(3);
    for (const meta of metas) {
      expect(meta).not.toHaveProperty('authority');
      expect(meta).not.toHaveProperty('roles');
    }
  });

  it('挂载在 /enrollment 下，分组带标题与图标', () => {
    expect(enrollmentRoutes).toHaveLength(1);
    const group = enrollmentRoutes[0];

    expect(group?.path).toBe('/enrollment');
    expect(group?.name).toBe('Enrollment');
    expect(group?.meta?.icon).toBeTruthy();
    expect(typeof group?.meta?.title).toBe('string');
    // 菜单只有一个子项，轮不到再排序：order 缺省即可
    expect(group?.meta?.order).toBe(12);
  });

  it('列表路由指向列表页，且不带 hideInMenu', () => {
    const list = enrollmentRoutes[0]?.children?.find(
      (child) => child.name === 'EnrollmentStudentList',
    );

    expect(list?.path).toBe('student');
    expect(list?.meta?.hideInMenu).toBeUndefined();
    expect(list?.meta?.keepAlive).toBeUndefined();
  });

  it('详情路由是独立页、隐藏于菜单且 activePath 指回列表', () => {
    const detail = enrollmentRoutes[0]?.children?.find(
      (child) => child.name === 'EnrollmentStudentDetail',
    );

    expect(detail?.path).toBe('student/:studentId');
    expect(detail?.meta).toMatchObject({
      activePath: '/enrollment/student',
      hideInMenu: true,
    });
    // 详情状态就是 URL 里的 :studentId，缓存只会先闪一下上一个人的数据
    expect(detail?.meta?.keepAlive).toBeUndefined();
  });
});
