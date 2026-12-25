import type { GuardianSearchItem } from '#/api/enrollment-utils';

/**
 * 家长联系查询页（端点 61）的纯逻辑（可单测、无 Vue、无请求）。
 *
 * ⚠️ 本文件不得 `import '#/...'` 运行时依赖（根 vitest 配置没有 `#/` 别名），
 * 只用 `import type`（类型在编译期擦除）。手机号正则因此**在这里复述一遍**，
 * 与 `#/api/enrollment-utils` 的 `isMobilePhone`、后端 `GuardianPhone` 逐字一致
 * （口径漂移会被用例钉住：见 `page-logic.test.ts`）。
 */

/** 本地校验失败的原因码；由页面映射成 i18n 文案（本层不产出人话）。 */
export type GuardianSearchIssue = 'phoneInvalid' | 'phoneRequired';

/**
 * 结果区的状态。
 *
 * `idle`（还没查过）与 `empty`（查了、没有关联）**必须分开**：
 * 一进页面就显示"该号码没有关联任何学生"是在替用户下一个他还没提出的结论。
 */
export type GuardianSearchState =
  | 'empty'
  | 'failed'
  | 'idle'
  | 'loading'
  | 'ready';

/**
 * `phone` 的本地校验（严格 11 位，与后端 + 表上 `CHECK` 逐字一致）。
 *
 * 后端对"缺 `phone`"/"号码非法"都回 `400 + 90001`（**不是**"查无结果"），
 * 前端先拦一道只是省一次注定失败的请求——真正的裁决者仍是后端。
 */
export function guardianSearchIssue(phone: string): GuardianSearchIssue | null {
  const value = phone.trim();
  if (!value) return 'phoneRequired';
  if (!/^1[3-9]\d{9}$/.test(value)) return 'phoneInvalid';
  return null;
}

/**
 * 结果区状态机。
 *
 * 顺序即优先级：查询中 → 失败 → 有数据 → 空 → 未查询。
 * 缺 `submitted`（还没点过"查询"）时**一律 `idle`**，哪怕 `itemCount` 是 0。
 */
export function resolveGuardianSearchState(input: {
  failed: boolean;
  itemCount: number;
  loading: boolean;
  submitted: boolean;
}): GuardianSearchState {
  if (!input.submitted) return 'idle';
  if (input.loading) return 'loading';
  if (input.failed) return 'failed';
  return input.itemCount > 0 ? 'ready' : 'empty';
}

/**
 * 反查行的"主班"列文案。
 *
 * 与端点 47 的 `primaryClazzCell` 同一口径：`primaryClazzDisplayName` 是**服务端派生**的
 * 展示名，服务端明确"同一时点命中多条有效主班 ⇒ 回 `null` 并告警，不得任取一条"，
 * 且"未分班"与"主班不唯一"**在报文里都是 `null`**（后端没有多给一个区分字段）
 * ⇒ 这里**不做任何兜底猜测**：拿不到就什么都不给，页面显示 `—`。
 */
export function primaryClazzCell(row: {
  primaryClazzDisplayName: null | string;
  primaryClazzId: null | string;
}): { clazzId?: string; text?: string } {
  return {
    ...(row.primaryClazzId === null ? {} : { clazzId: row.primaryClazzId }),
    ...(row.primaryClazzDisplayName === null
      ? {}
      : { text: row.primaryClazzDisplayName }),
  };
}

/** 反查行的"家长/关系"列文案（两项都可选填，缺一项就只显示另一项）。 */
export function guardianContactText(row: {
  contactName: null | string;
  relation: null | string;
}): { name?: string; relation?: string } {
  return {
    ...(row.contactName === null || row.contactName === ''
      ? {}
      : { name: row.contactName }),
    ...(row.relation === null || row.relation === ''
      ? {}
      : { relation: row.relation }),
  };
}

/** 学籍状态 → `page.enrollment.common` 下的文案键后缀。 */
export function studentStatusKey(
  status: GuardianSearchItem['studentStatus'],
): string {
  return status === 'LEFT' ? 'statusLeft' : 'statusActive';
}
