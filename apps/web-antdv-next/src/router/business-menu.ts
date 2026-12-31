import type { MenuRecordRaw } from '@vben/types';

import { WORKSPACE_PATH } from './workspace-paths';

export const BUSINESS_MENU_GROUP_PREFIX = '/__kmp-menu/';

const menuOrder = [
  WORKSPACE_PATH,
  '/enrollment/admissions',
  {
    icon: 'lucide:contact-round',
    key: 'students',
    paths: ['/enrollment/student', '/enrollment/guardian'],
  },
  {
    icon: 'lucide:graduation-cap',
    key: 'academics',
    paths: ['/clazz/list', '/clazz/term', '/org/calendar'],
  },
  {
    icon: 'lucide:calendar-check',
    key: 'attendance',
    paths: ['/attendance/daily', '/attendance/leave', '/attendance/monthly'],
  },
  {
    icon: 'lucide:receipt-text',
    key: 'finance',
    paths: [
      '/billing/charge',
      '/billing/students',
      '/billing/deposits',
      '/billing/monthly',
      '/billing/records',
    ],
  },
  {
    icon: 'lucide:users',
    key: 'organization',
    paths: ['/org/campus', '/staffing/employee', '/permission/roles'],
  },
  {
    icon: 'lucide:settings',
    key: 'settings',
    paths: [
      '/billing/settings',
      '/system/dictionaries',
      '/permission/access-logs',
    ],
  },
  {
    icon: 'lucide:building',
    key: 'platform',
    paths: [
      '/platform/tenants',
      '/platform/resources',
      '/platform/role-templates',
      '/platform/calendar',
      '/platform/dictionaries',
      '/platform/access-logs',
      '/platform/issues',
    ],
  },
] as const;

const labels = new Map([
  ['/attendance/daily', 'page.businessMenu.todayAttendance'],
  ['/enrollment/student', 'page.businessMenu.studentArchive'],
]);

function collectAccessibleLeaves(
  menus: MenuRecordRaw[],
  allowedPaths: ReadonlySet<string>,
) {
  const leaves = new Map<string, MenuRecordRaw>();

  function collect(nodes: MenuRecordRaw[]) {
    for (const node of nodes) {
      if (node.show === false || node.disabled) continue;
      if (node.children?.length) collect(node.children);
      else if (allowedPaths.has(node.path)) {
        leaves.set(node.path, node);
      }
    }
  }

  collect(menus);
  return leaves;
}

export function buildBusinessMenus(
  menus: MenuRecordRaw[],
  allowedPaths: ReadonlySet<string>,
): MenuRecordRaw[] {
  const leaves = collectAccessibleLeaves(menus, allowedPaths);

  function leaf(path: string, parent?: string): MenuRecordRaw[] {
    const menu = leaves.get(path);
    if (!menu) return [];
    return [
      {
        ...menu,
        icon:
          path === '/enrollment/admissions'
            ? 'lucide:clipboard-list'
            : menu.icon,
        name: labels.get(path) ?? menu.name,
        parent,
        parents: parent ? [parent] : [],
      },
    ];
  }

  return menuOrder.flatMap((entry): MenuRecordRaw[] => {
    if (typeof entry === 'string') return leaf(entry);
    const path = BUSINESS_MENU_GROUP_PREFIX + entry.key;
    const children = entry.paths.flatMap((item) => leaf(item, path));
    return children.length > 0
      ? [
          {
            children,
            icon: entry.icon,
            name: `page.businessMenu.${entry.key}`,
            path,
          },
        ]
      : [];
  });
}

export function getLegacyMenuRedirect(
  root: string,
  menus: MenuRecordRaw[],
  allowedPaths: ReadonlySet<string>,
) {
  const children = menus.find(({ path }) => path === root)?.children ?? [];
  const leaves = collectAccessibleLeaves(children, allowedPaths);
  return leaves.keys().next().value ?? WORKSPACE_PATH;
}

export function getBusinessMenuTrail(menus: MenuRecordRaw[], path: string) {
  for (const menu of menus) {
    if (!menu.children?.length && menu.path === path) return [menu];
    const leaf = menu.children?.find((item) => item.path === path);
    if (leaf) return [menu, leaf];
  }
  return [];
}
