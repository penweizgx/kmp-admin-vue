/**
 * `platform.ts` 里**平台角色模板**（P7~P11）的客户端用例。
 *
 * 这里只钉"客户端这一层该做的事"：路径（不带 `/api` 前缀、落在 `/identity/platform`
 * 前缀下）与请求体形状。**不连真实后端**——后端由另一 teammate 并行实现。
 *
 * 三条断言背后的契约：
 * 1. 路径不带租户头前缀判定之外的东西：`/identity/platform` 已登记在
 *    `PLATFORM_PATH_PREFIXES`，请求拦截器据此跳过 `X-Tenant-Id`（见 `./tenant.ts`）；
 * 2. `retire` / `revive` 只收 `{ templateCode }`，不夹带多余字段；
 * 3. `define` / `revise` 原样透传页面组装的请求体（裁剪 / 去重 / null 语义在
 *    `views/platform/role-templates/role-template-utils.ts` 里已单测）。
 *
 * ⚠️ 用例标题不得以大写字母开头（`vitest/prefer-lowercase-title`）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('#/api/request', () => ({ requestClient }));

import {
  definePlatformRoleTemplateApi,
  listPlatformRoleTemplatesApi,
  retirePlatformRoleTemplateApi,
  revisePlatformRoleTemplateApi,
  revivePlatformRoleTemplateApi,
} from './platform';

const DEFINE_PAYLOAD = {
  description: '平台内置租户管理员',
  isAssignable: true,
  name: '租户管理员',
  resourceCodes: ['identity:user:read'],
  retainedCodes: [],
  roleCode: 'tenant-admin',
  tenantCustomizable: true,
  tenantUsable: true,
  templateCode: 'tpl.tenant-admin',
  tier: 'TENANT' as const,
};

const REVISE_PAYLOAD = {
  description: null,
  isAssignable: false,
  name: '租户管理员（只读）',
  retainedCodes: null,
  resourceCodes: null,
  templateCode: 'tpl.tenant-admin',
  tenantCustomizable: false,
  tenantUsable: true,
};

describe('平台角色模板客户端（P7~P11）', () => {
  beforeEach(() => {
    requestClient.get.mockReset();
    requestClient.post.mockReset();
  });

  it('列表走 GET /identity/platform/role-templates', async () => {
    requestClient.get.mockResolvedValue([]);
    await listPlatformRoleTemplatesApi();

    expect(requestClient.get).toHaveBeenCalledTimes(1);
    expect(requestClient.get).toHaveBeenCalledWith(
      '/identity/platform/role-templates',
    );
  });

  it('定义把请求体原样 POST 到 /define', async () => {
    requestClient.post.mockResolvedValue(null);
    await definePlatformRoleTemplateApi(DEFINE_PAYLOAD);

    expect(requestClient.post).toHaveBeenCalledWith(
      '/identity/platform/role-templates/define',
      DEFINE_PAYLOAD,
    );
  });

  it('修订把请求体原样 POST 到 /revise', async () => {
    requestClient.post.mockResolvedValue(null);
    await revisePlatformRoleTemplateApi(REVISE_PAYLOAD);

    expect(requestClient.post).toHaveBeenCalledWith(
      '/identity/platform/role-templates/revise',
      REVISE_PAYLOAD,
    );
  });

  it('退役只传 templateCode', async () => {
    requestClient.post.mockResolvedValue(null);
    await retirePlatformRoleTemplateApi('tpl.tenant-admin');

    expect(requestClient.post).toHaveBeenCalledWith(
      '/identity/platform/role-templates/retire',
      { templateCode: 'tpl.tenant-admin' },
    );
  });

  it('重启只传 templateCode', async () => {
    requestClient.post.mockResolvedValue(null);
    await revivePlatformRoleTemplateApi('tpl.tenant-admin');

    expect(requestClient.post).toHaveBeenCalledWith(
      '/identity/platform/role-templates/revive',
      { templateCode: 'tpl.tenant-admin' },
    );
  });
});
