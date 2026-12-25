/**
 * 班级名册区块（端点 53）的纯逻辑。
 *
 * 三个判断必须能被用例钉住，因为它们的错法都是**静默的**：
 * 把"班级不存在"显示成"这个班没有学生"、把 `403` 显示成网络错误、把两个计数合并成一个"总数"。
 */

/** 名册区块的失败分类（只按 `code` 分支，**不解析 `msg`**）。 */
export type RosterErrorKind = 'denied' | 'notFound' | 'unknown';

/**
 * `403` ⇒ 权限不足（不下发 `msg` 的语义，一律按"权限不足"渲染）；
 * `20002` ⇒ 班级不存在（**响亮拒绝**，不是 `200 + []`）；
 * 其余（网络 / 5xx / 未识别码）⇒ 未知失败，只有这一类该给"重试"。
 */
export function classifyRosterError(code: number | undefined): RosterErrorKind {
  if (code === 403) return 'denied';
  if (code === 20_002) return 'notFound';
  return 'unknown';
}

/** 只有真·异常才给重试出口：权限不足和"班级不存在"重试多少次都一样。 */
export function shouldOfferRetry(kind: RosterErrorKind): boolean {
  return kind === 'unknown';
}

/**
 * 名册返回的 `asOfDate` **必须回显**（契约：未传时 = 业务今天，Asia/Shanghai）。
 *
 * 页面据此显示"本次统计的时点"，避免"这个人数到底是哪天的"歧义。
 * 服务端没回显时返回 `undefined`（页面显示占位），**不**用本地今天顶替——
 * 本地时区与后端业务时区可能不同，顶替出来的日期会是一个错误答案。
 */
export function echoedAsOfDate(
  value: null | string | undefined,
): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * 🔴 主班与辅助班**永不合并**（`query-readmodels.md` §7：两个计数分别给出）。
 *
 * 本函数存在的唯一目的是把这条纪律写进代码与用例：**不要**给这里加 `total`，
 * 也不要写 `primary + auxiliary` —— 名册的"人数"口径一旦被合成一个数，
 * "一个孩子同时在主班与辅助班"会被算成两个人。
 */
export function rosterCounts(view: {
  auxiliaryCount: number;
  primaryCount: number;
}): { auxiliary: number; primary: number } {
  return { auxiliary: view.auxiliaryCount, primary: view.primaryCount };
}

/** 有效结束日：`null` 原样显示为占位，**不填哨兵日期**（`9999-12-31` 之类一律禁止）。 */
export function effectiveEndDateText(value: null | string | undefined): string {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : '—';
}
