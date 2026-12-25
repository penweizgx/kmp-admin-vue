// 解析调班前考勤未完成（`60001`）的冻结载荷并生成日页定位链接；载荷只作提示，不授予权限。
// 任何形状不符或与学生/源班对不上都返回 undefined，调用方回落到普通错误提示。

const TRANSFER_INCOMPLETE_CODE = 60_001;
const MAX_BLOCKED_DATES = 62;
const LONG_ID = /^[1-9]\d*$/u;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const MAX_LONG_ID = '9223372036854775807';

export interface TransferBlockedDates {
  campusId: string;
  clazzId: string;
  dates: string[];
  months: string[];
  studentId: string;
}

export interface TransferBlockContext {
  clazzId: string;
  studentId: string;
}

function longId(value: unknown): string | undefined {
  if (
    typeof value === 'string' &&
    LONG_ID.test(value) &&
    (value.length < MAX_LONG_ID.length ||
      (value.length === MAX_LONG_ID.length && value <= MAX_LONG_ID))
  )
    return value;
  return undefined;
}

function isoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value))
    return undefined;
  // UTC 仅用于验证自然日，避免浏览器时区影响。
  const date = new Date(`${value}T00:00:00Z`);
  if (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  )
    return value;
  return undefined;
}

function isoMonth(value: unknown): string | undefined {
  return typeof value === 'string' &&
    MONTH.test(value) &&
    !value.startsWith('0000')
    ? value
    : undefined;
}

function uniqueSorted(values: readonly string[], limit: number): string[] {
  return [...new Set(values)].toSorted().slice(0, limit);
}

/** 只采信与学生/源班一致的载荷；截断超长列表，避免异常响应撑爆弹窗。 */
export function parseTransferBlock(
  response: undefined | { code?: number; data?: unknown },
  context: TransferBlockContext,
): TransferBlockedDates | undefined {
  if (!response || response.code !== TRANSFER_INCOMPLETE_CODE) return undefined;
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return undefined;
  const detail = data as Record<string, unknown>;
  const studentId = longId(detail.studentId);
  const campusId = longId(detail.campusId);
  const clazzId = longId(detail.clazzId);
  if (
    studentId !== context.studentId ||
    !campusId ||
    clazzId !== context.clazzId
  )
    return undefined;
  const dates = uniqueSorted(
    Array.isArray(detail.dates)
      ? detail.dates.flatMap((item) => {
          if (!item || typeof item !== 'object') return [];
          const date = isoDate((item as Record<string, unknown>).date);
          return date ? [date] : [];
        })
      : [],
    MAX_BLOCKED_DATES,
  );
  const months = uniqueSorted(
    Array.isArray(detail.months)
      ? detail.months
          .map((item) => isoMonth(item))
          .filter((item): item is string => item !== undefined)
      : [],
    24,
  );
  // 没有任何可定位日期或月份时，空壳只会误导用户，按普通错误处理。
  if (dates.length === 0 && months.length === 0) return undefined;
  return { campusId, clazzId, dates, months, studentId };
}

/** 日页定位查询串；只带已校验的 ID 与自然日，页面自行核对授权范围。 */
export function transferBlockLinkQuery(
  block: TransferBlockedDates,
  date: string,
): Record<string, string> {
  const query: Record<string, string> = {
    campusId: block.campusId,
    clazzId: block.clazzId,
    studentId: block.studentId,
  };
  const target = isoDate(date) ?? block.dates[0];
  if (target) query.date = target;
  return query;
}
