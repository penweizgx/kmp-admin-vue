import type { BusinessMenuAccess } from '../../../router/business-menu-access';

import { availableBusinessPaths } from '../../../router/business-menu-access';

interface WorkspaceAccess extends BusinessMenuAccess {
  getMenuByPath: (path: string) =>
    | undefined
    | {
        disabled?: boolean;
        name: string;
        show?: boolean;
      };
}

export function getWorkspaceShortcuts(access: WorkspaceAccess) {
  return Object.entries(availableBusinessPaths(access)).flatMap(
    ([group, paths]) =>
      paths.flatMap((path) => {
        if (!path) return [];
        const menu = access.getMenuByPath(path);
        return menu && !menu.disabled && menu.show !== false
          ? [{ group, name: menu.name, path }]
          : [];
      }),
  );
}

const setupPaths = [
  '/org/campus',
  '/clazz/term',
  '/org/calendar',
  '/clazz/list',
  '/permission/roles',
  '/staffing/employee',
  '/billing/settings',
];
export function setupSteps(items: ReturnType<typeof getWorkspaceShortcuts>) {
  if (!items.some((item) => item.group === 'administration')) return [];
  const ordered = setupPaths.flatMap((path) =>
    items.filter((item) => item.path === path && item.group !== 'platform'),
  );
  return [
    ...ordered,
    ...items.filter(
      (item) => item.group === 'administration' && !ordered.includes(item),
    ),
  ];
}
