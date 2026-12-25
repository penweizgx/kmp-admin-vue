export interface UserInfo {
  id: number;
  password: string;
  realName: string;
  roles: string[];
  username: string;
  homePath?: string;
}

export interface TimezoneOption {
  offset: number;
  timezone: string;
}

export const MOCK_USERS: UserInfo[] = [
  {
    id: 0,
    password: '123456',
    realName: 'Vben',
    roles: ['super'],
    username: 'vben',
    homePath: '/dashboard/workspace',
  },
  {
    id: 1,
    password: '123456',
    realName: 'Admin',
    roles: ['admin'],
    username: 'admin',
    homePath: '/dashboard/workspace',
  },
  {
    id: 2,
    password: '123456',
    realName: 'Jack',
    roles: ['user'],
    username: 'jack',
    homePath: '/dashboard/analytics',
  },
];

export const MOCK_CODES = [
  // super
  {
    codes: ['AC_100100', 'AC_100110', 'AC_100120', 'AC_100010'],
    username: 'vben',
  },
  {
    // admin
    codes: ['AC_100010', 'AC_100020', 'AC_100030'],
    username: 'admin',
  },
  {
    // user
    codes: ['AC_1000001', 'AC_1000002'],
    username: 'jack',
  },
];

const dashboardMenus = [
  {
    meta: {
      order: -1,
      title: 'page.dashboard.title',
    },
    name: 'Dashboard',
    path: '/dashboard',
    redirect: '/dashboard/analytics',
    children: [
      {
        name: 'Analytics',
        path: 'analytics',
        component: '/dashboard/analytics/index',
        meta: {
          affixTab: true,
          title: 'page.dashboard.analytics',
        },
      },
      {
        name: 'Workspace',
        path: 'workspace',
        component: '/dashboard/workspace/index',
        meta: {
          title: 'page.dashboard.workspace',
        },
      },
    ],
  },
];

const createDemosMenus = (role: 'admin' | 'super' | 'user') => {
  const roleWithMenus = {
    admin: {
      component: '/demos/access/admin-visible',
      meta: {
        icon: 'mdi:button-cursor',
        title: 'demos.access.adminVisible',
      },
      name: 'AccessAdminVisibleDemo',
      path: 'admin-visible',
    },
    super: {
      component: '/demos/access/super-visible',
      meta: {
        icon: 'mdi:button-cursor',
        title: 'demos.access.superVisible',
      },
      name: 'AccessSuperVisibleDemo',
      path: 'super-visible',
    },
    user: {
      component: '/demos/access/user-visible',
      meta: {
        icon: 'mdi:button-cursor',
        title: 'demos.access.userVisible',
      },
      name: 'AccessUserVisibleDemo',
      path: 'user-visible',
    },
  };

  return [
    {
      meta: {
        icon: 'ic:baseline-view-in-ar',
        keepAlive: true,
        order: 1000,
        title: 'demos.title',
      },
      name: 'Demos',
      path: '/demos',
      redirect: '/demos/access',
      children: [
        {
          name: 'AccessDemos',
          path: 'access',
          meta: {
            icon: 'mdi:cloud-key-outline',
            title: 'demos.access.backendPermissions',
          },
          redirect: '/demos/access/page-control',
          children: [
            {
              name: 'AccessPageControlDemo',
              path: 'page-control',
              component: '/demos/access/index',
              meta: {
                icon: 'mdi:page-previous-outline',
                title: 'demos.access.pageAccess',
              },
            },
            {
              name: 'AccessButtonControlDemo',
              path: 'button-control',
              component: '/demos/access/button-control',
              meta: {
                icon: 'mdi:button-cursor',
                title: 'demos.access.buttonControl',
              },
            },
            {
              name: 'AccessMenuVisible403Demo',
              path: 'menu-visible-403',
              component: '/demos/access/menu-visible-403',
              meta: {
                authority: ['no-body'],
                icon: 'mdi:button-cursor',
                menuVisibleWithForbidden: true,
                title: 'demos.access.menuVisible403',
              },
            },
            roleWithMenus[role],
          ],
        },
      ],
    },
  ];
};

export const MOCK_MENUS = [
  {
    menus: [...dashboardMenus, ...createDemosMenus('super')],
    username: 'vben',
  },
  {
    menus: [...dashboardMenus, ...createDemosMenus('admin')],
    username: 'admin',
  },
  {
    menus: [...dashboardMenus, ...createDemosMenus('user')],
    username: 'jack',
  },
];

export const MOCK_MENU_LIST = [
  {
    id: 1,
    name: 'Dashboard',
    status: 1,
    type: 'catalog',
    icon: 'lucide:layout-dashboard',
    path: '/dashboard',
    meta: {
      icon: 'lucide:layout-dashboard',
      order: -1,
      title: 'page.dashboard.title',
    },
    children: [
      {
        id: 101,
        pid: 1,
        status: 1,
        type: 'menu',
        name: 'Analytics',
        path: 'analytics',
        component: '/dashboard/analytics/index',
        meta: {
          affixTab: true,
          icon: 'lucide:area-chart',
          title: 'page.dashboard.analytics',
          keepAlive: true,
        },
      },
      {
        id: 102,
        pid: 1,
        status: 1,
        type: 'menu',
        name: 'Workspace',
        path: 'workspace',
        component: '/views/dashboard/workspace/index',
        meta: {
          icon: 'carbon:workspace',
          title: 'page.dashboard.workspace',
        },
      },
    ],
  },
  {
    id: 2,
    meta: {
      icon: 'carbon:settings',
      order: 9997,
      title: 'system.title',
      badge: 'new',
      badgeType: 'normal',
      badgeVariants: 'primary',
    },
    status: 1,
    type: 'catalog',
    name: 'System',
    path: '/system',
    children: [
      {
        id: 201,
        pid: 2,
        path: '/system/menu',
        name: 'SystemMenu',
        authCode: 'System:Menu:List',
        status: 1,
        type: 'menu',
        meta: {
          icon: 'carbon:menu',
          title: 'system.menu.title',
        },
        component: '/system/menu/list',
        children: [
          {
            id: 20_101,
            pid: 201,
            name: 'SystemMenuCreate',
            status: 1,
            type: 'button',
            authCode: 'System:Menu:Create',
            meta: { title: 'common.create' },
          },
          {
            id: 20_102,
            pid: 201,
            name: 'SystemMenuEdit',
            status: 1,
            type: 'button',
            authCode: 'System:Menu:Edit',
            meta: { title: 'common.edit' },
          },
          {
            id: 20_103,
            pid: 201,
            name: 'SystemMenuDelete',
            status: 1,
            type: 'button',
            authCode: 'System:Menu:Delete',
            meta: { title: 'common.delete' },
          },
        ],
      },
      {
        id: 202,
        pid: 2,
        path: '/system/dept',
        name: 'SystemDept',
        status: 1,
        type: 'menu',
        authCode: 'System:Dept:List',
        meta: {
          icon: 'carbon:container-services',
          title: 'system.dept.title',
        },
        component: '/system/dept/list',
        children: [
          {
            id: 20_401,
            pid: 202,
            name: 'SystemDeptCreate',
            status: 1,
            type: 'button',
            authCode: 'System:Dept:Create',
            meta: { title: 'common.create' },
          },
          {
            id: 20_402,
            pid: 202,
            name: 'SystemDeptEdit',
            status: 1,
            type: 'button',
            authCode: 'System:Dept:Edit',
            meta: { title: 'common.edit' },
          },
          {
            id: 20_403,
            pid: 202,
            name: 'SystemDeptDelete',
            status: 1,
            type: 'button',
            authCode: 'System:Dept:Delete',
            meta: { title: 'common.delete' },
          },
        ],
      },
    ],
  },
  {
    id: 9,
    meta: {
      badgeType: 'dot',
      order: 9998,
      title: 'demos.vben.title',
      icon: 'carbon:data-center',
    },
    name: 'Project',
    path: '/vben-admin',
    type: 'catalog',
    status: 1,
    children: [
      {
        id: 901,
        pid: 9,
        name: 'VbenDocument',
        path: '/vben-admin/document',
        component: 'IFrameView',
        type: 'embedded',
        status: 1,
        meta: {
          icon: 'carbon:book',
          iframeSrc: 'https://doc.vben.pro',
          title: 'demos.vben.document',
        },
      },
      {
        id: 902,
        pid: 9,
        name: 'VbenGithub',
        path: '/vben-admin/github',
        component: 'IFrameView',
        type: 'link',
        status: 1,
        meta: {
          icon: 'carbon:logo-github',
          link: 'https://github.com/vbenjs/vue-vben-admin',
          title: 'Github',
        },
      },
      {
        id: 903,
        pid: 9,
        name: 'VbenAntdv',
        path: '/vben-admin/antdv',
        component: 'IFrameView',
        type: 'link',
        status: 0,
        meta: {
          icon: 'carbon:hexagon-vertical-solid',
          badgeType: 'dot',
          link: 'https://ant.vben.pro',
          title: 'demos.vben.antdv',
        },
      },
    ],
  },
  {
    id: 10,
    component: '_core/about/index',
    type: 'menu',
    status: 1,
    meta: {
      icon: 'lucide:copyright',
      order: 9999,
      title: 'demos.vben.about',
    },
    name: 'About',
    path: '/about',
  },
];

export function getMenuIds(menus: any[]) {
  const ids: number[] = [];
  menus.forEach((item) => {
    ids.push(item.id);
    if (item.children && item.children.length > 0) {
      ids.push(...getMenuIds(item.children));
    }
  });
  return ids;
}

/**
 * 时区选项
 */
export const TIME_ZONE_OPTIONS: TimezoneOption[] = [
  {
    offset: -5,
    timezone: 'America/New_York',
  },
  {
    offset: 0,
    timezone: 'Europe/London',
  },
  {
    offset: 8,
    timezone: 'Asia/Shanghai',
  },
  {
    offset: 9,
    timezone: 'Asia/Tokyo',
  },
  {
    offset: 9,
    timezone: 'Asia/Seoul',
  },
];

/**
 * ============================================================================
 * kmp3 后端契约的 Mock 数据
 * ============================================================================
 *
 * 上面的 `MOCK_USERS` / `MOCK_CODES` 是 Vben 原版的演示账号（用户名 + 角色 + `AC_*` 权限码），
 * 服务于 `api/system/*`、`api/table/*` 等演示端点。
 *
 * 下面这一组**按 kmp3 后端的真实契约**建模，服务于登录流程
 * （`api/auth/login`、`api/auth/refresh`、`api/auth/logout`、`api/identity/me`）：
 *
 *  - 账号只解决**登录认证**，是平台级的（手机号 + 口令）；
 *  - 租户里的"人"是**员工**，账号与员工是**关联**关系（一个账号在同一租户只能有一条有效关联）；
 *  - 登录响应里的 `workspaces` 决定"能进哪些租户"：**0 条进不了、1 条直接进、多条让用户选**；
 *  - 权限码（`authorities`）来自员工持有的角色，**每请求现算**，所以撤角色/离职立刻生效。
 *
 * 四个演示账号覆盖了全部三种分支（口令均为 `kmp3-demo-pass`）：
 */

/** 权限码目录（与后端 `p_resource` 的登记内容一致） */
export const KMP_AUTHORITIES = {
  /** 租户内置 `tenant-admin` 角色：含权限目录全集 */
  tenantAdmin: [
    'attend:sch:manage',
    'identity:account:manage',
    'identity:account:read',
    'identity:role:manage',
    'identity:role:read',
    'org:sch:manage',
    'staff:employee:manage',
    'staff:employee:read',
  ],
  /** 普通教师：只能看员工、维护学校信息 */
  teacher: ['org:sch:manage', 'staff:employee:read'],
} as const;

/** 工作空间（租户 + 该租户内的员工身份） */
export interface KmpWorkspace {
  employeeId: string;
  employeeName: string;
  tenantId: string;
  tenantName: string;
  unitName: string;
}

/** kmp3 账号 */
export interface KmpAccount {
  accountId: string;
  /** 是否禁用（禁用后登录与刷新都返回 400 + 10003，与口令错共用同一个码） */
  disabled: boolean;
  email: null | string;
  /** 口令：后端策略是 6~16 字符、不含空白 */
  password: string;
  phone: string;
  phoneVerified: boolean;
  registeredAt: string;
  /** 该账号在每个租户里的权限码（键为 tenantId） */
  authoritiesByTenant: Record<string, string[]>;
  /** 该账号全部**有效**员工关系；空数组表示还进不了任何租户 */
  workspaces: KmpWorkspace[];
}

export const KMP_ACCOUNTS: KmpAccount[] = [
  {
    accountId: '888299004390019072',
    authoritiesByTenant: { '1000001': [...KMP_AUTHORITIES.tenantAdmin] },
    disabled: false,
    email: null,
    password: 'kmp3-demo-pass',
    phone: '13900002222',
    phoneVerified: true,
    registeredAt: '2026-09-17T05:43:06Z',
    // 一条工作空间：登录后**自动进入**，不会看到选择页
    workspaces: [
      {
        employeeId: '100000100001',
        employeeName: 'admin',
        tenantId: '1000001',
        tenantName: '演示学校',
        unitName: '演示学校',
      },
    ],
  },
  {
    accountId: '888314506789261312',
    authoritiesByTenant: { '1000001': [...KMP_AUTHORITIES.teacher] },
    disabled: false,
    email: null,
    password: 'kmp3-demo-pass',
    phone: '13900003333',
    phoneVerified: true,
    registeredAt: '2026-09-17T06:10:22Z',
    // 一条工作空间 + 只有部分权限码：用来验证按钮/菜单的权限码显隐
    workspaces: [
      {
        employeeId: '100000100003',
        employeeName: '李老师',
        tenantId: '1000001',
        tenantName: '演示学校',
        unitName: '城东校区',
      },
    ],
  },
  {
    accountId: '888347978551529472',
    authoritiesByTenant: {},
    disabled: false,
    email: null,
    password: 'kmp3-demo-pass',
    phone: '13900004444',
    phoneVerified: true,
    registeredAt: '2026-09-18T02:11:07Z',
    // 零条工作空间：登录成功但**进不了任何租户**，
    // 前端应提示"请联系管理员把你加入组织"，而不是报错
    workspaces: [],
  },
  {
    accountId: '888355500000000001',
    authoritiesByTenant: {
      '1000001': [...KMP_AUTHORITIES.tenantAdmin],
      '1000002': [...KMP_AUTHORITIES.tenantAdmin],
    },
    disabled: false,
    email: null,
    password: 'kmp3-demo-pass',
    phone: '13900005555',
    phoneVerified: true,
    registeredAt: '2026-09-18T03:00:00Z',
    // 两条工作空间：登录后进入**租户选择页**，进入后可在头部切换
    workspaces: [
      {
        employeeId: '100000100002',
        employeeName: '王校长',
        tenantId: '1000001',
        tenantName: '演示学校',
        unitName: '演示学校',
      },
      {
        employeeId: '100000200001',
        employeeName: '王校长',
        tenantId: '1000002',
        tenantName: '城北分校',
        unitName: '城北分校',
      },
    ],
  },
];

export function findKmpAccountByPhone(phone: string) {
  return KMP_ACCOUNTS.find((item) => item.phone === phone);
}

export function findKmpAccountById(accountId: string) {
  return KMP_ACCOUNTS.find((item) => item.accountId === accountId);
}
