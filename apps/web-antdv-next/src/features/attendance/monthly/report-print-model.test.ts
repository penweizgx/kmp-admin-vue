import { describe, expect, it } from 'vitest';

import {
  canPrintClassReport,
  cellStyleForReportDay,
  computePrintColumnWidths,
} from './report-print-model';

describe('class report print model', () => {
  it('blocks printing when report is stale or pending', () => {
    expect(canPrintClassReport(null)).toBe(false);
    expect(
      canPrintClassReport({
        payload: {
          attendanceDates: [],
          attendanceRate: null,
          calendarDays: [],
          studentCount: 0,
          students: [],
          totals: { leaveDays: 0, presentDays: 0, requiredDays: 0 },
        },
        printable: false,
        status: 'STALE',
      }),
    ).toBe(false);
    expect(
      canPrintClassReport({
        payload: null,
        printable: true,
        status: 'PENDING_GENERATION',
      }),
    ).toBe(false);
    expect(
      canPrintClassReport({
        payload: {
          attendanceDates: [],
          attendanceRate: null,
          calendarDays: [],
          studentCount: 0,
          students: [],
          totals: { leaveDays: 0, presentDays: 0, requiredDays: 0 },
        },
        printable: true,
        status: 'GENERATED',
      }),
    ).toBe(true);
  });

  it('keeps total column widths exactly within A4 landscape table budget', () => {
    const att = computePrintColumnWidths('attendance', 21, 1000);
    const attSum =
      att.nameWidth +
      att.dayWidth * 21 +
      att.requiredWidth +
      att.presentWidth +
      att.leaveWidth;
    expect(attSum).toBeCloseTo(1000, 4);
    expect(att.nameWidth).toBe(76);

    const full31 = computePrintColumnWidths('full', 31, 1000);
    const fullSum =
      full31.nameWidth +
      full31.dayWidth * 31 +
      full31.requiredWidth +
      full31.presentWidth +
      full31.leaveWidth;
    expect(fullSum).toBeCloseTo(1000, 4);
    expect(full31.nameWidth).toBe(68);
    expect(full31.dayWidth).toBeGreaterThan(25);
  });

  it('maps present, leave types, outside, and non-attendance cells clearly', () => {
    const labels = {
      other: '假',
      personal: '事',
      sick: '病',
      suspension: '休',
    };
    expect(
      cellStyleForReportDay(
        {
          attendanceDay: false,
          date: '2026-11-01',
          inClazz: true,
          status: 'NON_ATTENDANCE_DAY',
        },
        labels,
      ).symbol,
    ).toBe('·');
    expect(
      cellStyleForReportDay(
        {
          attendanceDay: true,
          date: '2026-11-02',
          inClazz: false,
          status: 'OUTSIDE_MEMBERSHIP',
        },
        labels,
      ).symbol,
    ).toBe('—');
    expect(
      cellStyleForReportDay(
        {
          attendanceDay: true,
          date: '2026-11-02',
          inClazz: true,
          status: 'PRESENT',
        },
        labels,
      ).symbol,
    ).toBe('✓');
    expect(
      cellStyleForReportDay(
        {
          attendanceDay: true,
          date: '2026-11-02',
          inClazz: true,
          leaveType: 'SICK_LEAVE',
          status: 'ON_LEAVE',
        },
        labels,
      ).symbol,
    ).toBe('病');
    expect(
      cellStyleForReportDay(
        {
          attendanceDay: true,
          date: '2026-11-02',
          inClazz: true,
          leaveType: 'SUSPENSION',
          status: 'ON_LEAVE',
        },
        labels,
      ).symbol,
    ).toBe('休');
  });
});
