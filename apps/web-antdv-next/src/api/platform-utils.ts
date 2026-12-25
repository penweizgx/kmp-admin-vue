/**
 * 平台级页面（租户清单 / 入驻）的**纯逻辑**：状态文案键、标签颜色、入驻步骤状态。
 *
 * 单独成文件的原因与 `tenant.ts` 一样：根 `vitest.config.ts` 没有配 `#/` 别名，
 * 而 `platform.ts` 依赖 `#/api/request`。把**不依赖别名**的判定逻辑放在这里，
 * `platform.test.ts` 才能直接用例化（见 `docs/CONTRIBUTING.md` §测试指南）。
 *
 * 状态取值来源：`kmp3/docs/API.md` 平台管理员章节（本仓库摘要见 `docs/API-CONTRACT.md`）。
 */

/** 租户状态；`CLOSED` 不会出现在任何清单里，保留它只是因为后端枚举里有这一个取值。 */
export type TenantStatus = 'ACTIVE' | 'CLOSED' | 'ONBOARDING' | 'SUSPENDED';

/**
 * 状态 → i18n 键
 *
 * 返回**键**而不是翻译好的中文：同一个状态要在表格标签、冠标、筛选下拉里出现，
 * 文案必须与当前语言一致（`$t(resolveTenantStatusKey(status))`）。
 */
const TENANT_STATUS_KEYS: Record<TenantStatus, string> = {
  ACTIVE: 'page.platform.statusActive',
  CLOSED: 'page.platform.statusClosed',
  ONBOARDING: 'page.platform.statusOnboarding',
  SUSPENDED: 'page.platform.statusSuspended',
};

/**
 * 状态 → 标签颜色
 *
 * `ACTIVE` 绿、`ONBOARDING` 蓝（进行中）、`SUSPENDED` 橙（需要处理但不等于出错）、
 * `CLOSED` 灰（终态，普通路径看不到）。**不用红色**：这些是租户的业务状态，
 * 不是错误；红标签会让"停用"看起来像故障。
 */
const TENANT_STATUS_COLORS: Record<TenantStatus, string> = {
  ACTIVE: 'green',
  CLOSED: 'default',
  ONBOARDING: 'blue',
  SUSPENDED: 'orange',
};

/** 后端新增状态取值时的兜底文案键：宁可显示"未知状态"，也不要显示空白或错的状态。 */
export const UNKNOWN_TENANT_STATUS_KEY = 'page.platform.statusUnknown';

/** 该值是否是已知的租户状态（用于类型收窄）。 */
export function isTenantStatus(value: unknown): value is TenantStatus {
  return (
    value === 'ACTIVE' ||
    value === 'CLOSED' ||
    value === 'ONBOARDING' ||
    value === 'SUSPENDED'
  );
}

/** 租户状态 → i18n 键（未知取值回落到"未知状态"）。 */
export function resolveTenantStatusKey(
  status: null | string | undefined,
): string {
  return isTenantStatus(status)
    ? TENANT_STATUS_KEYS[status]
    : UNKNOWN_TENANT_STATUS_KEY;
}

/** 租户状态 → 标签颜色（未知取值回落到灰色，不冒充任何一种已知状态）。 */
export function resolveTenantStatusColor(
  status: null | string | undefined,
): string {
  return isTenantStatus(status) ? TENANT_STATUS_COLORS[status] : 'default';
}

// ── 入驻步骤：必备步骤 × 回报记录 → 每一步的状态 ─────────────────────────────

/** 单步状态：成功 / 待办 / 失败。 */
export type OnboardingStepState = 'failed' | 'pending' | 'succeeded';

/**
 * `requiredSteps` 一项的状态
 *
 * 以 `requiredSteps` 为准逐项判定，**不使用** `pendingSteps` / `failedSteps`：
 * 后两者是后端的派生集合，拿来当判据会在"同名步骤重复回报"时与 `reports` 不一致；
 * 前端只认"这一步有没有成功回报"。
 */
export interface OnboardingStepStatus {
  /** 该步最近一次回报的说明（失败原因/提示），无则为 null */
  message: null | string;
  /** 最近一次回报时间；从未回报时为 null */
  reportedAt: null | string;
  state: OnboardingStepState;
  step: string;
}

/**
 * 回报记录的**最小结构**
 *
 * 刻意不 import `platform.ts` 的 `OnboardingStepReport`：那会把 `#/api/request`
 * 拖进本模块，用例就跑不起来。两处结构上兼容，页面直接传后端的 `reports` 即可。
 */
export interface OnboardingStepReportLike {
  message?: null | string;
  ok: boolean;
  reportedAt?: null | string;
  step: string;
}

/** 单步状态 → i18n 键。 */
const STEP_STATE_KEYS: Record<OnboardingStepState, string> = {
  failed: 'page.platform.failed',
  pending: 'page.platform.pending',
  succeeded: 'page.platform.reported',
};

/** 单步状态 → 标签颜色（失败红、成功绿、待办灰）。 */
const STEP_STATE_COLORS: Record<OnboardingStepState, string> = {
  failed: 'red',
  pending: 'default',
  succeeded: 'green',
};

/**
 * 必备步骤 × 回报记录 → 每一步的状态（顺序与 `requiredSteps` 一致）
 *
 * **同一步回报多次时以最后一条为准**：后端允许重试，`reports` 是追加式记录，
 * 取第一条会把"重试成功后仍然是失败"这种正常流程显示成失败。
 * `reports` 里不在 `requiredSteps` 中的步骤会被忽略（不属于必备清单，不参与 `ready` 判定）。
 */
export function resolveOnboardingStepStates(input: {
  reports?: null | OnboardingStepReportLike[];
  requiredSteps?: null | string[];
}): OnboardingStepStatus[] {
  const reports = input.reports ?? [];
  const latestByStep = new Map<string, OnboardingStepReportLike>();
  for (const report of reports) {
    // 追加式记录 ⇒ 后面的覆盖前面的
    latestByStep.set(report.step, report);
  }

  return (input.requiredSteps ?? []).map((step) => {
    const report = latestByStep.get(step);
    if (!report) {
      return { message: null, reportedAt: null, state: 'pending', step };
    }
    return {
      message: report.message ?? null,
      reportedAt: report.reportedAt ?? null,
      state: report.ok ? 'succeeded' : 'failed',
      step,
    };
  });
}

/** 单步状态 → i18n 键。 */
export function resolveOnboardingStepStateKey(
  state: OnboardingStepState,
): string {
  return STEP_STATE_KEYS[state];
}

/** 单步状态 → 标签颜色。 */
export function resolveOnboardingStepStateColor(
  state: OnboardingStepState,
): string {
  return STEP_STATE_COLORS[state];
}

/** 步骤状态计数：进度概览（"成功 x / 待办 y / 失败 z"）与激活按钮的前置条件都用它。 */
export function countOnboardingSteps(states: OnboardingStepStatus[]): {
  failed: number;
  pending: number;
  succeeded: number;
} {
  let failed = 0;
  let pending = 0;
  let succeeded = 0;
  for (const item of states) {
    if (item.state === 'failed') failed += 1;
    else if (item.state === 'pending') pending += 1;
    else succeeded += 1;
  }
  return { failed, pending, succeeded };
}

/**
 * 能否激活：**每一步都成功回报**
 *
 * 与后端 `ready` 同义，但由前端按 `requiredSteps` 现算：`ready` 是后端在某次读取时
 * 的派生值，用户刚回报完一步时它可能还没刷新，按钮不该因此一直不可点。
 * `requiredSteps` 为空**不算就绪**：那说明清单没拿到，而不是"没有步骤要做"。
 */
export function isOnboardingReady(states: OnboardingStepStatus[]): boolean {
  return (
    states.length > 0 && states.every((item) => item.state === 'succeeded')
  );
}
