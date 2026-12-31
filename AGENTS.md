# Agent 工作规则

跨工程任务及交互升级 V1 按[工作区规则](../AGENTS.md)协调。

本项目是 KMP Admin 前端：pnpm + Turborepo，主应用为 `apps/web-antdv-next`（Vue 3 / Vben Admin 5 / Ant Design Vue）。接口以相邻后端的 [API.md](../docs/backend/API.md) 为权威；本仓库摘要见 [docs/API-CONTRACT.md](../docs/frontend/API-CONTRACT.md)。

文档导航见 [docs/README.md](../docs/frontend/README.md)；归档只用于追溯，不作为当前任务指令。

## 按任务读取相关章节

- 修改页面、组件、API 或跨包代码前：查 [docs/ARCHITECTURE.md](../docs/frontend/ARCHITECTURE.md)。
- 新增页面，或变更页面信息层级、布局、主操作或关键交互流程前，按 [UI 设计与交接](../docs/frontend/UI-DESIGN-GUIDE.md) 读取对应设计。缺失的设计按清单补齐，契约缺口标明依赖并继续可实现部分。实现中涉及的布局、操作优先级或状态行为变更回写设计，再按同一版验收。
- 运行命令、本地启停、补测试或调整工程配置前：查 [docs/CONTRIBUTING.md](../docs/frontend/CONTRIBUTING.md)（连真实后端启停优先使用 `scripts/dev-server.sh start|status|logs|stop`，避免手工拼环境变量或踩本机 pnpm/corepack 架构差异）。
- 修改请求、错误处理、认证、租户或 Mock 契约前：从 [docs/API-CONTRACT.md](../docs/frontend/API-CONTRACT.md) 定位相关模块，并核对后端契约；不要求通读整份文档。旧设计和历史实测不能覆盖现行契约，发现实现不符时登记差异并明确决策。

## 必须遵守的核心规则

- 代码放置优先级：单应用业务放 `apps/<app>/src`；可复用业务无关能力放 `packages/effects`；框架机制放 `packages/@core`；跨应用状态放 `packages/stores`。
- `#/*` 只在 `apps/web-antdv-next` 内可用；`packages/**` 必须用 `@vben/<包名>` 或相对路径。第三方版本写 workspace catalog，不直接写版本号。
- 接口统一返回 `{ code, data, msg }`：`2xx` 取 `data`；`401` 仅表示无凭据/令牌非法或过期；`403` 表示无权限；`404` 表示路径无端点；`5xx` 表示系统故障；其余业务失败通常是 `400`，必须按业务 `code` 处理，不要解析 `msg`。
- 国际化覆盖 `zh-CN`、`en-US`、`ko-KR`（新增语言与维护清单见 [docs/I18N.md](../docs/frontend/I18N.md)）：新增或调整页面、组件、交互提示与网络兜底文案时必须同步维护三语语言包（`apps/web-antdv-next/src/locales/langs/{zh-CN,en-US,ko-KR}/`）；请求统一携带 `Accept-Language`，非中文环境下错误处理（`resolveErrorMessage`）优先展示后端返回的多语言 `msg`，禁止用硬编码中文覆盖后端国际化提示。
- 租户不在令牌里。租户级请求带 `X-Tenant-Id`；`/api/auth/**`、`/api/onboarding*`、`/api/tenants*` 是平台级端点，不能带租户头。登录/刷新返回的 `workspaces` 必须分别处理 0、1、多条分支。
- refresh token 会轮换：刷新成功后必须保存新的 access/refresh token。
- 新增错误码映射、分支判定、store 行为等纯逻辑要补用例；Vitest 用例标题不能以大写字母开头。
- 仓库存在与当前改动无关的 lint/test 既有失败。用变更前后基准、失败特征及依赖影响判断回归；未修改文件也可能受影响。原因未确认的失败必须报告，不顺手修复已确认无关的基线问题。
- Git commit 标题与正文用中文，格式为 `<类型>(<范围>): <中文摘要>`；类型保留英文关键字。

## 验证范围

- 当前阶段管理后台只要求桌面浏览器验收。除非用户明确要求，默认不做移动端兼容性测试，不跑手机视口、移动设备模拟或真机测试。旧设计、计划和验收脚本中的移动端用例暂不作为交付条件。桌面浏览器的窗口缩放、布局与交互仍按任务验证。

- 纯文档改动检查链接、锚点和差异。代码改动按影响范围执行相关单测、类型检查、Lint 和页面验证。
- 共享包、请求机制或工程配置改动，扩展到受影响的应用与包。对最终版本执行工程门禁，修复后复测受影响范围。
- 命令、测试限制和历史失败样本见 [docs/CONTRIBUTING.md](../docs/frontend/CONTRIBUTING.md)；只声明实际执行并通过的检查。
