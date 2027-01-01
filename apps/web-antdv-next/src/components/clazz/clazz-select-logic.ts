import type { ClazzView } from '#/api/clazz';

import { isCalendarDate } from '#/api/clazz-utils';

export interface ClazzSelectOption {
  disabled?: boolean;
  label: string;
  value: string;
}

export interface ClazzSelectOptionGroup {
  label: string;
  options: ClazzSelectOption[];
}

export type ClazzSelectOptions = ClazzSelectOption[] | ClazzSelectOptionGroup[];

export interface ClosedClazzMonthGroup {
  /** `YYYY-MM`；缺失或非合法日历日时为 `null`（兜底归入「更早」组）。 */
  key: null | string;
  items: ClazzView[];
  month: null | string;
  year: null | string;
}

export interface ClazzSelectLabels {
  activeGroup: string;
  closedGroupMonth: (year: string, month: string) => string;
  closedGroupUnknown: string;
  closedTag: string;
}

/** 取 `YYYY-MM-DD` 的年月键 `YYYY-MM`；非法或空值返回 `null`。 */
export function closedYearMonthKey(
  closedDate: null | string | undefined,
): null | string {
  if (typeof closedDate !== 'string' || !isCalendarDate(closedDate)) {
    return null;
  }
  return closedDate.slice(0, 7);
}

/** 长整型字符串 ID 降序比较（避免 17 位 ID 转 `Number` 丢失精度）。 */
export function compareClazzIdDesc(left: string, right: string): number {
  const a = left.trim();
  const b = right.trim();
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const bigA = BigInt(a);
    const bigB = BigInt(b);
    if (bigA === bigB) return 0;
    return bigA > bigB ? -1 : 1;
  }
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

/** 格式化班级下拉文案：优先服务端派生 `displayName`，按需拼接校区名与已结班标识。 */
export function formatClazzOptionLabel(
  clazz: ClazzView,
  opts: { closedTag: string; showCampus: boolean },
): string {
  const baseName = clazz.displayName || clazz.name;
  const withCampus =
    opts.showCampus && clazz.campusName
      ? `${clazz.campusName} · ${baseName}`
      : baseName;
  if (clazz.status === 'CLOSED') {
    return clazz.closedDate
      ? `${withCampus}（${opts.closedTag} · ${clazz.closedDate}）`
      : `${withCampus}（${opts.closedTag}）`;
  }
  return withCampus;
}

/** 已结班班级按结班年月倒序分组；组内按 `closedDate` 倒序、同日按 `clazzId` 倒序。 */
export function groupClosedClazzesByMonth(
  clazzes: readonly ClazzView[],
): ClosedClazzMonthGroup[] {
  const buckets = new Map<null | string, ClazzView[]>();
  for (const clazz of clazzes) {
    const key = closedYearMonthKey(clazz.closedDate);
    const existing = buckets.get(key);
    if (existing) {
      existing.push(clazz);
    } else {
      buckets.set(key, [clazz]);
    }
  }

  return [...buckets.entries()]
    .toSorted(([leftKey], [rightKey]) => {
      if (leftKey === null) return rightKey === null ? 0 : 1;
      if (rightKey === null) return -1;
      if (leftKey === rightKey) return 0;
      return leftKey > rightKey ? -1 : 1;
    })
    .map(([key, items]) => ({
      items: [...items].toSorted((left, right) => {
        const leftDate =
          typeof left.closedDate === 'string' && isCalendarDate(left.closedDate)
            ? left.closedDate
            : null;
        const rightDate =
          typeof right.closedDate === 'string' &&
          isCalendarDate(right.closedDate)
            ? right.closedDate
            : null;
        if (leftDate !== rightDate) {
          if (leftDate === null) return 1;
          if (rightDate === null) return -1;
          return leftDate > rightDate ? -1 : 1;
        }
        return compareClazzIdDesc(left.clazzId, right.clazzId);
      }),
      key,
      month: key ? key.slice(5, 7) : null,
      year: key ? key.slice(0, 4) : null,
    }));
}

function visibleClazzes(
  items: readonly ClazzView[],
  excludeClazzId: string | undefined,
  allowedSet: null | ReadonlySet<string>,
): ClazzView[] {
  return items.filter((item) => {
    if (excludeClazzId && item.clazzId === excludeClazzId) return false;
    if (allowedSet && !allowedSet.has(item.clazzId)) return false;
    return true;
  });
}

function toOption(
  clazz: ClazzView,
  opts: { closedTag: string; showCampus: boolean },
): ClazzSelectOption {
  return {
    label: formatClazzOptionLabel(clazz, opts),
    value: clazz.clazzId,
  };
}

/** 构造 Select 选项：未展开已结班时输出扁平活跃列表；展开后按「活跃 + 结班年月倒序」分组。 */
export function buildClazzSelectOptions(params: {
  activeClazzes: readonly ClazzView[];
  allowedClazzIds?: readonly string[];
  closedClazzes: readonly ClazzView[];
  excludeClazzId?: string;
  fallbackClazz?: ClazzView | null;
  labels: ClazzSelectLabels;
  showCampus: boolean;
  showClosed: boolean;
}): ClazzSelectOptions {
  const allowedSet = params.allowedClazzIds
    ? new Set(params.allowedClazzIds)
    : null;
  const labelOpts = {
    closedTag: params.labels.closedTag,
    showCampus: params.showCampus,
  };

  const activeRows = visibleClazzes(
    params.activeClazzes,
    params.excludeClazzId,
    allowedSet,
  );
  const seen = new Set(activeRows.map((item) => item.clazzId));
  const fallback =
    params.fallbackClazz &&
    (!params.excludeClazzId ||
      params.fallbackClazz.clazzId !== params.excludeClazzId) &&
    (!allowedSet || allowedSet.has(params.fallbackClazz.clazzId))
      ? params.fallbackClazz
      : null;

  if (!params.showClosed) {
    const options = activeRows.map((item) => toOption(item, labelOpts));
    if (fallback && !seen.has(fallback.clazzId)) {
      options.push(toOption(fallback, labelOpts));
    }
    return options;
  }

  const closedRows = visibleClazzes(
    params.closedClazzes,
    params.excludeClazzId,
    allowedSet,
  ).filter((item) => {
    if (seen.has(item.clazzId)) return false;
    seen.add(item.clazzId);
    return true;
  });

  const groups: ClazzSelectOptionGroup[] = [];
  if (activeRows.length > 0) {
    groups.push({
      label: params.labels.activeGroup,
      options: activeRows.map((item) => toOption(item, labelOpts)),
    });
  }

  for (const monthGroup of groupClosedClazzesByMonth(closedRows)) {
    groups.push({
      label:
        monthGroup.year && monthGroup.month
          ? params.labels.closedGroupMonth(monthGroup.year, monthGroup.month)
          : params.labels.closedGroupUnknown,
      options: monthGroup.items.map((item) => toOption(item, labelOpts)),
    });
  }

  if (fallback && !seen.has(fallback.clazzId)) {
    const fallbackGroup =
      fallback.status === 'CLOSED'
        ? groupClosedClazzesByMonth([fallback])[0]
        : null;
    let fallbackLabel = params.labels.activeGroup;
    if (fallbackGroup?.year && fallbackGroup?.month) {
      fallbackLabel = params.labels.closedGroupMonth(
        fallbackGroup.year,
        fallbackGroup.month,
      );
    } else if (fallback.status === 'CLOSED') {
      fallbackLabel = params.labels.closedGroupUnknown;
    }
    groups.push({
      label: fallbackLabel,
      options: [toOption(fallback, labelOpts)],
    });
  }

  return groups;
}

/** 本地大小写不敏感子串过滤；仅匹配叶子选项（忽略分组头）。 */
export function filterClazzOption(
  input: string,
  option?: { label?: unknown; options?: unknown; value?: unknown },
): boolean {
  const keyword = input.trim().toLowerCase();
  if (!keyword) return true;
  if (Array.isArray(option?.options)) return false;
  const label = typeof option?.label === 'string' ? option.label : '';
  const value =
    typeof option?.value === 'string' || typeof option?.value === 'number'
      ? String(option.value)
      : '';
  return `${label} ${value}`.toLowerCase().includes(keyword);
}
