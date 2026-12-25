import type { MenuRecordRaw } from '@vben/types';

import { describe, expect, it } from 'vitest';

import {
  buildBusinessMenus,
  BUSINESS_MENU_GROUP_PREFIX,
  getBusinessMenuTrail,
  getLegacyMenuRedirect,
} from './business-menu';
import { WORKSPACE_PATH } from './workspace-paths';

function menu(path: string, meta: Partial<MenuRecordRaw> = {}): MenuRecordRaw {
  return { name: path, path, ...meta };
}

const admissions = '/enrollment/admissions';
const students = '/enrollment/student';
const guardian = '/enrollment/guardian';
const billingCharge = '/billing/charge';
const records = '/billing/records';
const settings = '/billing/settings';
const platform = '/platform/tenants';

const original = [
  menu('/platform', {
    children: [menu(platform)],
  }),
  menu('/enrollment', {
    children: [
      menu(admissions),
      menu(students),
      menu(guardian, { disabled: true }),
      menu('/enrollment/student/:studentId'),
    ],
  }),
  menu('/billing', {
    children: [menu(billingCharge), menu(records), menu(settings)],
  }),
  menu('/dashboard', {
    children: [
      menu(WORKSPACE_PATH),
      menu('/dashboard/analytics', { show: false }),
    ],
  }),
];

describe('业务菜单投影', () => {
  it('录入入口直达，学生档案只有一个新父级，收费设置归入系统设置', () => {
    const result = buildBusinessMenus(
      original,
      new Set([
        admissions,
        guardian,
        platform,
        records,
        settings,
        students,
        WORKSPACE_PATH,
      ]),
    );
    expect(result.map(({ path }) => path)).toEqual([
      WORKSPACE_PATH,
      admissions,
      ...['students', 'finance', 'settings', 'platform'].map(
        (key) => BUSINESS_MENU_GROUP_PREFIX + key,
      ),
    ]);
    expect(result[1]).toMatchObject({ icon: 'lucide:clipboard-list' });
    expect(result[1]?.children).toBeUndefined();
    expect(result[2]?.children).toMatchObject([
      {
        name: 'page.businessMenu.studentArchive',
        parent: `${BUSINESS_MENU_GROUP_PREFIX}students`,
        parents: [`${BUSINESS_MENU_GROUP_PREFIX}students`],
        path: students,
      },
    ]);
    expect(result[3]?.children?.map(({ path }) => path)).toEqual([records]);
    expect(result[4]?.children?.map(({ path }) => path)).toEqual([settings]);
    expect(original[1]?.children?.[1]?.parent).toBeUndefined();
  });

  it('过滤藏起来的叶项以及没有权限的分组', () => {
    expect(
      buildBusinessMenus(
        original,
        new Set(['/dashboard/analytics', guardian, WORKSPACE_PATH]),
      ),
    ).toEqual([expect.objectContaining({ path: WORKSPACE_PATH })]);
  });

  it('从合法的详情高亮路径找到新面包屑', () => {
    const result = buildBusinessMenus(original, new Set([students]));
    expect(
      getBusinessMenuTrail(result, students).map(({ name }) => name),
    ).toEqual([
      'page.businessMenu.students',
      'page.businessMenu.studentArchive',
    ]);
    expect(getBusinessMenuTrail(result, admissions)).toEqual([]);
  });
});

describe('旧模块根入口', () => {
  it('直接去首个获准的菜单，缺少可用页时回工作台', () => {
    expect(
      getLegacyMenuRedirect('/billing', original, new Set([records])),
    ).toBe(records);
    expect(
      getLegacyMenuRedirect('/enrollment', original, new Set([guardian])),
    ).toBe(WORKSPACE_PATH);
  });
});
