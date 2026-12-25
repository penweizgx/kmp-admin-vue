export interface ClassReportTarget {
  campusId: string;
  clazzId: string;
  clazzName: string;
  month: string;
}

export interface ClassReportDays {
  expectedDays: number;
  leaveDays: number;
  presentDays: number;
  /** Published rate as a percentage from 0 to 100, or null when not applicable. */
  rate: null | number;
}

export interface ClassReportStudent extends ClassReportDays {
  id: string;
  name: string;
}

export interface ClassReportSnapshot {
  calendarBasis: string;
  generatedAt: string;
  generatedAtLabel: string;
  students: readonly ClassReportStudent[];
  totals: ClassReportDays;
  version: string;
}

export type ClassReportInput = ClassReportTarget &
  (
    | { result: ClassReportSnapshot; status: 'generated' | 'stale' }
    | { status: 'pending' }
  );

export type ClassReportGenerationAction =
  | { enabled: false; reason: string }
  | { enabled: true; submitting?: boolean };

export type ClassReportGenerationRequest = ClassReportTarget & {
  mode: 'generate' | 'regenerate';
};

export const CLASS_REPORT_STATUS = {
  generated: { color: 'green', label: '已生成' },
  pending: { color: 'default', label: '待生成' },
  stale: { color: 'orange', label: '待更新' },
} satisfies Record<
  ClassReportInput['status'],
  { color: string; label: string }
>;

const percent = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
  style: 'percent',
});

export function formatClassReportRate({ expectedDays, rate }: ClassReportDays) {
  if (expectedDays === 0 || rate === null) {
    return '不适用';
  }
  return percent.format(rate / 100);
}

export function classReportGenerationRequest(
  { campusId, clazzId, clazzName, month, status }: ClassReportInput,
  action?: ClassReportGenerationAction,
): ClassReportGenerationRequest | undefined {
  if (!action?.enabled || action.submitting) {
    return undefined;
  }

  return {
    campusId,
    clazzId,
    clazzName,
    mode: status === 'pending' ? 'generate' : 'regenerate',
    month,
  };
}
