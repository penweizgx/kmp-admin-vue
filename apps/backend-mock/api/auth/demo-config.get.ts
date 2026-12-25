import { defineEventHandler } from 'h3';
import { apiSuccess } from '~/utils/response';

/**
 * 演示环境公开配置（Mock）
 *
 * 与真实后端 `GET /api/auth/demo-config` 保持同一返回形状，
 * 供本地 `pnpm dev`（Nitro Mock 模式）调试登录页演示横幅与快捷登录。
 */
export default defineEventHandler(() => {
  return apiSuccess({
    accounts: [
      {
        code: 'tenant-admin',
        description: '租户全量管理权限（Mock 账号）',
        employeeName: '张三',
        password: 'Password123',
        phone: '13900002222',
        roleName: '租户管理员',
        scope: '多租户',
      },
      {
        code: 'campus-admin',
        description: '单租户演示账号（Mock 账号）',
        employeeName: '李四',
        password: 'Password123',
        phone: '13900003333',
        roleName: '校区管理员',
        scope: '演示校区',
      },
    ],
    badge: '演示环境',
    enabled: true,
    notice:
      '当前为本地 Mock 演示环境，数据仅用于前端联调，点击下方角色可直接登录。',
    tenantName: '本地演示租户',
    title: '当前为在线演示环境',
  });
});
