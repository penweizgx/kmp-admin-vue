import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import permissionRoutes from '../modules/permission';
import platformRoutes, {
  PLATFORM_RESOURCES_PATH,
  PLATFORM_ROLE_TEMPLATES_PATH,
  PLATFORM_TENANT_LIST_PATH,
} from '../modules/platform';

/**
 * 2026-11 菜单归并：权限资源从【权限管理】迁到【平台管理】、新增【基础角色】。
 *
 * 用例故意放在 `router/routes/__tests__/` 而不是 `modules/`：`router/routes/index.ts`
 * 用 `import.meta.glob` 以 eager 方式收集 `modules/` 下的全部 `.ts`（含测试文件），
 * 测试文件会被**当成路由模块执行**（2026-10-05 白屏事故的成因），绝不能再放进去。
 *
 * 这里钉三件事：
 * 1. 平台管理组的子路由顺序 / 名称 / meta.authority（非平台管理员靠它整组不可见）；
 * 2. 权限管理组已不再挂资源页（旧 URL `/permission/resources` 直接消失，不做 redirect）；
 * 3. 路由指向的页面文件真实存在（改名了但路由没改会等到运行期才 404 白屏）。
 */
function groupOf(routes: typeof platformRoutes, name: string) {
  return routes.find((route) => route.name === name);
}

describe('平台管理菜单', () => {
  it('租户、资源、角色模板与国家日历按序排列，所有平台页独立校验身份', () => {
    const group = groupOf(platformRoutes, 'Platform');
    expect(group?.path).toBe('/platform');
    expect(group?.meta?.authority).toEqual(['platform-admin']);

    const children = group?.children ?? [];
    expect(
      children.slice(0, 4).map((child) => [child.name, child.path]),
    ).toEqual([
      ['PlatformTenants', 'tenants'],
      ['PlatformResources', 'resources'],
      ['PlatformRoleTemplates', 'role-templates'],
      ['PlatformNationalCalendar', 'calendar'],
    ]);
    expect(children.map((child) => child.meta?.order)).toEqual(
      children.map((_, index) => index + 1),
    );
    expect(new Set(children.map((child) => child.path)).size).toBe(
      children.length,
    );

    for (const child of children) {
      expect(child.meta?.authority).toEqual(['platform-admin']);
      expect(typeof child.meta?.title).toBe('string');
      expect(child.meta?.title).toMatch(/\S/);
    }
  });

  it('导出的路径常量与路由一致', () => {
    expect(PLATFORM_TENANT_LIST_PATH).toBe('/platform/tenants');
    expect(PLATFORM_RESOURCES_PATH).toBe('/platform/resources');
    expect(PLATFORM_ROLE_TEMPLATES_PATH).toBe('/platform/role-templates');
  });
});

describe('权限管理菜单', () => {
  it('只剩角色管理，不再挂权限资源', () => {
    const group = groupOf(permissionRoutes, 'Permission');
    expect(group?.path).toBe('/permission');

    const children = group?.children ?? [];
    expect(children.map((child) => child.name)).toEqual([
      'PermissionRoles',
      'PermissionAccessLogs',
    ]);
    expect(children.map((child) => child.path)).toEqual([
      'roles',
      'access-logs',
    ]);

    // 旧 URL 直接消失：不做 redirect、也不留 hideInMenu 的兼容路由
    const fullPaths = children.map((child) => `${group?.path}/${child.path}`);
    expect(fullPaths).not.toContain('/permission/resources');
  });

  it('权限管理组整体不加 meta.authority（加了会被 accessMode: frontend 滤空）', () => {
    const group = groupOf(permissionRoutes, 'Permission');
    expect(group?.meta?.authority).toBeUndefined();
  });
});

/**
 * 定位 `src/views` 目录。
 *
 * 不用 `import.meta.url`：Vitest 里它被改写成非 file 协议的 URL（`fileURLToPath` 会抛
 * "The URL must be of scheme file"）。改为按工作目录探测——根目录跑 `pnpm test:unit`
 * 与在 `apps/web-antdv-next` 下跑都成立。
 */
function findViewsDir(): string {
  const candidates = [
    join(process.cwd(), 'apps/web-antdv-next/src/views'),
    join(process.cwd(), 'src/views'),
  ];
  const found = candidates.find((dir) => existsSync(dir));
  if (!found) {
    throw new Error(`找不到 src/views，cwd=${process.cwd()}`);
  }
  return found;
}

describe('路由指向的页面文件', () => {
  it('平台管理的三个页面与基础角色弹窗都存在', () => {
    const viewsDir = findViewsDir();
    expect(existsSync(join(viewsDir, 'platform/tenants/index.vue'))).toBe(true);
    expect(existsSync(join(viewsDir, 'platform/resources/index.vue'))).toBe(
      true,
    );
    expect(
      existsSync(join(viewsDir, 'platform/role-templates/index.vue')),
    ).toBe(true);
    expect(
      existsSync(
        join(
          viewsDir,
          'platform/role-templates/components/role-template-form-modal.vue',
        ),
      ),
    ).toBe(true);
  });

  it('权限资源页已从 views/permission 迁走', () => {
    const viewsDir = findViewsDir();
    expect(existsSync(join(viewsDir, 'permission/resources'))).toBe(false);
    expect(existsSync(join(viewsDir, 'permission/roles/index.vue'))).toBe(true);
  });
});
