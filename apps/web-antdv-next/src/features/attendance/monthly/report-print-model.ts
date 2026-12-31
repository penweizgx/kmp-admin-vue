import type {
  ClassReportDetail,
  ClassReportStudentDay,
} from '#/api/attendance-types';

export type ReportPrintDateMode = 'attendance' | 'full';
export type ReportPrintColorMode = 'bw' | 'color';

export interface ReportPrintColumnWidths {
  dayWidth: number;
  leaveWidth: number;
  nameWidth: number;
  presentWidth: number;
  requiredWidth: number;
}

export interface ReportCellStyle {
  bg: string;
  cssClass: string;
  fg: string;
  symbol: string;
}

export function canPrintClassReport(
  report:
    | null
    | Pick<ClassReportDetail, 'payload' | 'printable' | 'status'>
    | undefined,
): boolean {
  return Boolean(
    report &&
    report.status === 'GENERATED' &&
    report.printable &&
    report.payload,
  );
}

/**
 * 计算严格不溢出 A4 横向可打印宽度的列宽（`tableWidth` 默认 `1012px` / Canvas 宽 `1060px`）。
 * 隐藏「序号」「姓名旁转入/转出标签」「出勤率」三项以留足日期列空间。
 */
export function computePrintColumnWidths(
  dateMode: ReportPrintDateMode,
  dayCount: number,
  tableWidth = 1012,
): ReportPrintColumnWidths {
  const isFull = dateMode === 'full';
  const nameWidth = isFull ? 68 : 76;
  const requiredWidth = isFull ? 44 : 48;
  const presentWidth = isFull ? 38 : 42;
  const leaveWidth = isFull ? 38 : 42;
  const remaining = Math.max(
    0,
    tableWidth - nameWidth - requiredWidth - presentWidth - leaveWidth,
  );
  const safeCount = Math.max(1, dayCount);
  return {
    dayWidth: remaining / safeCount,
    leaveWidth,
    nameWidth,
    presentWidth,
    requiredWidth,
  };
}

export function cellStyleForReportDay(
  day: ClassReportStudentDay | undefined,
  labels: {
    other: string;
    personal: string;
    sick: string;
    suspension: string;
  },
): ReportCellStyle {
  if (!day || !day.attendanceDay) {
    return {
      bg: '#f1f5f9',
      cssClass: 'rpt-cell-weekend',
      fg: '#94a3b8',
      symbol: '·',
    };
  }
  if (!day.inClazz || day.status === 'OUTSIDE_MEMBERSHIP') {
    return {
      bg: '#ffffff',
      cssClass: 'rpt-cell-outside',
      fg: '#94a3b8',
      symbol: '—',
    };
  }
  if (day.status === 'PRESENT') {
    return {
      bg: '#ecfdf5',
      cssClass: 'rpt-cell-present',
      fg: '#047857',
      symbol: '✓',
    };
  }
  if (day.status === 'ON_LEAVE') {
    switch (day.leaveType) {
      case 'PERSONAL_LEAVE': {
        return {
          bg: '#fff7ed',
          cssClass: 'rpt-cell-personal',
          fg: '#c2410c',
          symbol: labels.personal,
        };
      }
      case 'SICK_LEAVE': {
        return {
          bg: '#fffbeb',
          cssClass: 'rpt-cell-sick',
          fg: '#b45309',
          symbol: labels.sick,
        };
      }
      case 'SUSPENSION': {
        return {
          bg: '#f5f3ff',
          cssClass: 'rpt-cell-suspension',
          fg: '#6d28d9',
          symbol: labels.suspension,
        };
      }
      default: {
        return {
          bg: '#f0f9ff',
          cssClass: 'rpt-cell-other',
          fg: '#0369a1',
          symbol: labels.other,
        };
      }
    }
  }
  return {
    bg: '#ffffff',
    cssClass: 'rpt-cell-outside',
    fg: '#94a3b8',
    symbol: '—',
  };
}

export interface ReportPrintTextBundle {
  archiver: string;
  archiveDate: string;
  calendarScope: string;
  campus: string;
  clazzGrade: string;
  colLeave: string;
  colName: string;
  colPresent: string;
  colRequired: string;
  dailyLeave: string;
  dailyPresent: string;
  footerAudit: string;
  footerHint: string;
  legendText: string;
  monthLabel: string;
  noteLine: string;
  other: string;
  pageLabel: string;
  personal: string;
  reportTitle: string;
  restMark: string;
  sick: string;
  signAcademic: string;
  signDate: string;
  signPrincipal: string;
  signTeacher: string;
  statusBadge: string;
  subtitle: string;
  suspension: string;
  term: string;
  totalStudents: string;
  version: string;
  weekdays: string[];
}

export function exportClassReportPng(
  report: ClassReportDetail,
  options: {
    colorMode: ReportPrintColorMode;
    dateMode: ReportPrintDateMode;
    fileName: string;
    text: ReportPrintTextBundle;
  },
): boolean {
  if (!canPrintClassReport(report) || !report.payload) return false;
  const payload = report.payload;
  const isFull = options.dateMode === 'full';
  const isBw = options.colorMode === 'bw';
  const days = isFull
    ? payload.calendarDays
    : payload.calendarDays.filter((d) => d.attendanceDay);

  const FONT =
    '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
  const scale = 2;
  const padX = 24;
  const padY = 24;
  const canvasW = 1060;
  const tableW = canvasW - padX * 2;
  const widths = computePrintColumnWidths(
    options.dateMode,
    days.length,
    tableW,
  );

  const titleH = 52;
  const metaH = 54;
  const theadH = 38;
  const rowH = 28;
  const tfootH = 28 * 2;
  const legendH = 48;
  const signH = 72;
  const canvasH =
    padY +
    titleH +
    10 +
    metaH +
    12 +
    theadH +
    payload.students.length * rowH +
    tfootH +
    12 +
    legendH +
    14 +
    signH +
    padY;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW * scale;
  canvas.height = canvasH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.scale(scale, scale);

  const toGray = (hex: string) => {
    if (!isBw || !hex.startsWith('#') || hex.length !== 7) return hex;
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const h = Math.max(0, Math.min(255, y)).toString(16).padStart(2, '0');
    return `#${h}${h}${h}`;
  };
  const fillRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ) => {
    ctx.fillStyle = toGray(color);
    ctx.fillRect(x, y, w, h);
  };
  const strokeRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    color = '#cbd5e1',
    lw = 1,
  ) => {
    ctx.strokeStyle = toGray(color);
    ctx.lineWidth = lw;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  };
  const drawText = (
    content: string,
    x: number,
    y: number,
    opts?: {
      align?: CanvasTextAlign;
      color?: string;
      size?: number;
      weight?: string;
    },
  ) => {
    const o = opts ?? {};
    ctx.font = `${o.weight ?? '400'} ${o.size ?? 12}px ${FONT}`;
    ctx.fillStyle = toGray(o.color ?? '#1e293b');
    ctx.textAlign = o.align ?? 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(content, x, y);
  };

  fillRect(0, 0, canvasW, canvasH, '#ffffff');
  let y = padY;
  drawText(options.text.reportTitle, padX, y + 16, {
    color: '#0f172a',
    size: 19,
    weight: '700',
  });
  drawText(options.text.subtitle, padX, y + 38, { color: '#475569', size: 12 });

  const badgeW = 114;
  const badgeX = canvasW - padX - badgeW;
  fillRect(badgeX, y + 4, badgeW, 25, '#ecfdf5');
  strokeRect(badgeX, y + 4, badgeW, 25, '#047857', 1);
  drawText(options.text.statusBadge, badgeX + badgeW / 2, y + 16.5, {
    align: 'center',
    color: '#047857',
    size: 12,
    weight: '600',
  });
  drawText(options.text.pageLabel, canvasW - padX, y + 40, {
    align: 'right',
    color: '#64748b',
    size: 11,
  });

  ctx.strokeStyle = toGray('#0f172a');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y + titleH);
  ctx.lineTo(canvasW - padX, y + titleH);
  ctx.stroke();
  y += titleH + 10;

  const metaItems: [string, string][] = [
    [options.text.campus, report.campusName],
    [
      options.text.clazzGrade,
      report.gradeLevel
        ? `${report.clazzDisplayName}（${report.gradeLevel}）`
        : report.clazzDisplayName,
    ],
    [options.text.term, report.termName ?? '—'],
    [options.text.monthLabel, report.month],
    [options.text.version, `V${report.reportVersion ?? '-'}`],
    [
      options.text.archiveDate,
      report.generatedAt
        ? report.generatedAt.slice(0, 16).replace('T', ' ')
        : '—',
    ],
    [
      options.text.archiver,
      report.generatedByName ?? report.generatedBy ?? '—',
    ],
    [options.text.calendarScope, options.text.calendarScope],
  ];
  const metaCellW = tableW / 4;
  const metaCellH = metaH / 2;
  fillRect(padX, y, tableW, metaH, '#f8fafc');
  metaItems.forEach((pair, idx) => {
    const cx = padX + (idx % 4) * metaCellW;
    const cy = y + Math.floor(idx / 4) * metaCellH;
    strokeRect(cx, cy, metaCellW, metaCellH, '#cbd5e1', 1);
    if (idx === 7) {
      drawText(pair[1], cx + 8, cy + metaCellH / 2, {
        color: '#0f172a',
        size: 11,
        weight: '500',
      });
    } else {
      ctx.font = `400 11px ${FONT}`;
      const lw = ctx.measureText(pair[0]).width;
      drawText(pair[0], cx + 8, cy + metaCellH / 2, {
        color: '#64748b',
        size: 11,
      });
      drawText(pair[1], cx + 8 + lw, cy + metaCellH / 2, {
        color: '#0f172a',
        size: 11,
        weight: '500',
      });
    }
  });
  y += metaH + 12;

  let x = padX;
  const drawHeaderCell = (
    w: number,
    top: string,
    bottom: null | string,
    bg = '#f8fafc',
    fg = '#334155',
  ) => {
    fillRect(x, y, w, theadH, bg);
    strokeRect(x, y, w, theadH, '#cbd5e1', 1);
    if (bottom === null) {
      drawText(top, x + w / 2, y + theadH / 2, {
        align: 'center',
        color: fg,
        size: 12,
        weight: '600',
      });
    } else {
      drawText(top, x + w / 2, y + 12, {
        align: 'center',
        color: fg,
        size: 12,
        weight: '600',
      });
      drawText(bottom, x + w / 2, y + 27, {
        align: 'center',
        color: '#64748b',
        size: 11,
      });
    }
    x += w;
  };
  fillRect(x, y, widths.nameWidth, theadH, '#f8fafc');
  strokeRect(x, y, widths.nameWidth, theadH, '#cbd5e1', 1);
  drawText(options.text.colName, x + 6, y + theadH / 2, {
    color: '#334155',
    size: 12,
    weight: '600',
  });
  x += widths.nameWidth;

  days.forEach((d) => {
    const wd = new Date(`${d.date}T00:00:00Z`).getUTCDay();
    const label = d.date.slice(8, 10);
    const sub = d.attendanceDay
      ? (options.text.weekdays[wd] ?? '')
      : options.text.restMark;
    drawHeaderCell(
      widths.dayWidth,
      label,
      sub,
      d.attendanceDay ? '#f8fafc' : '#f1f5f9',
      d.attendanceDay ? '#334155' : '#64748b',
    );
  });
  drawHeaderCell(widths.requiredWidth, options.text.colRequired, null);
  drawHeaderCell(widths.presentWidth, options.text.colPresent, null);
  drawHeaderCell(widths.leaveWidth, options.text.colLeave, null);
  y += theadH;

  const symbols = {
    other: options.text.other,
    personal: options.text.personal,
    sick: options.text.sick,
    suspension: options.text.suspension,
  };

  const dailyPresent = new Map<string, number>();
  const dailyLeave = new Map<string, number>();
  days.forEach((d) => {
    dailyPresent.set(d.date, 0);
    dailyLeave.set(d.date, 0);
  });

  payload.students.forEach((student) => {
    const dayMap = new Map(student.days.map((d) => [d.date, d]));
    x = padX;
    fillRect(x, y, widths.nameWidth, rowH, '#ffffff');
    strokeRect(x, y, widths.nameWidth, rowH, '#cbd5e1', 1);
    drawText(student.studentName, x + 6, y + rowH / 2, {
      color: '#0f172a',
      size: 12,
      weight: '500',
    });
    x += widths.nameWidth;

    days.forEach((cal) => {
      const entry = dayMap.get(cal.date);
      const st = cellStyleForReportDay(entry, symbols);
      fillRect(x, y, widths.dayWidth, rowH, st.bg);
      strokeRect(x, y, widths.dayWidth, rowH, '#cbd5e1', 1);
      drawText(st.symbol, x + widths.dayWidth / 2, y + rowH / 2, {
        align: 'center',
        color: st.fg,
        size: 12,
        weight: st.symbol === '—' || st.symbol === '·' ? '400' : '600',
      });
      if (cal.attendanceDay && entry?.inClazz) {
        if (entry.status === 'PRESENT')
          dailyPresent.set(cal.date, (dailyPresent.get(cal.date) ?? 0) + 1);
        else if (entry.status === 'ON_LEAVE')
          dailyLeave.set(cal.date, (dailyLeave.get(cal.date) ?? 0) + 1);
      }
      x += widths.dayWidth;
    });

    (
      [
        [widths.requiredWidth, String(student.requiredDays)],
        [widths.presentWidth, String(student.presentDays)],
        [widths.leaveWidth, String(student.leaveDays)],
      ] as [number, string][]
    ).forEach(([w, val]) => {
      fillRect(x, y, w, rowH, '#f8fafc');
      strokeRect(x, y, w, rowH, '#cbd5e1', 1);
      drawText(val, x + w / 2, y + rowH / 2, {
        align: 'center',
        color: '#1e293b',
        size: 12,
        weight: '600',
      });
      x += w;
    });
    y += rowH;
  });

  const fh = 28;
  x = padX;
  fillRect(x, y, widths.nameWidth, fh, '#f8fafc');
  strokeRect(x, y, widths.nameWidth, fh, '#cbd5e1', 1);
  drawText(options.text.dailyPresent, x + 6, y + fh / 2, {
    color: '#334155',
    size: 11,
    weight: '600',
  });
  x += widths.nameWidth;
  days.forEach((d) => {
    fillRect(
      x,
      y,
      widths.dayWidth,
      fh,
      d.attendanceDay ? '#f8fafc' : '#f1f5f9',
    );
    strokeRect(x, y, widths.dayWidth, fh, '#cbd5e1', 1);
    drawText(
      d.attendanceDay ? String(dailyPresent.get(d.date) ?? 0) : '—',
      x + widths.dayWidth / 2,
      y + fh / 2,
      {
        align: 'center',
        color: d.attendanceDay ? '#047857' : '#94a3b8',
        size: 11,
        weight: '600',
      },
    );
    x += widths.dayWidth;
  });
  (
    [
      [widths.requiredWidth, String(payload.totals.requiredDays), '#334155'],
      [widths.presentWidth, String(payload.totals.presentDays), '#047857'],
      [widths.leaveWidth, String(payload.totals.leaveDays), '#c2410c'],
    ] as [number, string, string][]
  ).forEach(([w, val, color]) => {
    fillRect(x, y, w, fh, '#f8fafc');
    strokeRect(x, y, w, fh, '#cbd5e1', 1);
    drawText(val, x + w / 2, y + fh / 2, {
      align: 'center',
      color,
      size: 11,
      weight: '600',
    });
    x += w;
  });
  y += fh;

  x = padX;
  fillRect(x, y, widths.nameWidth, fh, '#f8fafc');
  strokeRect(x, y, widths.nameWidth, fh, '#cbd5e1', 1);
  drawText(options.text.dailyLeave, x + 6, y + fh / 2, {
    color: '#334155',
    size: 11,
    weight: '600',
  });
  x += widths.nameWidth;
  days.forEach((d) => {
    const val = dailyLeave.get(d.date) ?? 0;
    fillRect(
      x,
      y,
      widths.dayWidth,
      fh,
      d.attendanceDay ? '#f8fafc' : '#f1f5f9',
    );
    strokeRect(x, y, widths.dayWidth, fh, '#cbd5e1', 1);
    let footerColor = '#94a3b8';
    if (d.attendanceDay) {
      footerColor = val > 0 ? '#c2410c' : '#64748b';
    }
    drawText(
      d.attendanceDay ? String(val) : '—',
      x + widths.dayWidth / 2,
      y + fh / 2,
      {
        align: 'center',
        color: footerColor,
        size: 11,
        weight: '600',
      },
    );
    x += widths.dayWidth;
  });
  const spanW = widths.requiredWidth + widths.presentWidth + widths.leaveWidth;
  fillRect(x, y, spanW, fh, '#f8fafc');
  strokeRect(x, y, spanW, fh, '#cbd5e1', 1);
  drawText(options.text.totalStudents, x + spanW / 2, y + fh / 2, {
    align: 'center',
    color: '#64748b',
    size: 11,
  });
  y += fh + 12;

  fillRect(padX, y, tableW, legendH, '#f8fafc');
  strokeRect(padX, y, tableW, legendH, '#cbd5e1', 1);
  drawText(options.text.legendText, padX + 10, y + 16, {
    color: '#334155',
    size: 12,
    weight: '500',
  });
  drawText(options.text.noteLine, padX + 10, y + 34, {
    color: '#475569',
    size: 12,
  });
  y += legendH + 14;

  ctx.strokeStyle = toGray('#94a3b8');
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(canvasW - padX, y);
  ctx.stroke();

  const signCols = [
    { blank: true, label: options.text.signTeacher },
    { blank: true, label: options.text.signAcademic },
    { blank: true, label: options.text.signPrincipal },
    { blank: false, label: options.text.signDate },
  ];
  const signW = tableW / 4;
  signCols.forEach((sc, i) => {
    const sx = padX + i * signW;
    drawText(sc.label, sx, y + 24, {
      color: '#0f172a',
      size: 12,
      weight: '500',
    });
    if (sc.blank) {
      ctx.font = `500 12px ${FONT}`;
      const lw = ctx.measureText(sc.label).width;
      ctx.strokeStyle = toGray('#334155');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx + lw + 2, y + 32);
      ctx.lineTo(sx + signW - 18, y + 32);
      ctx.stroke();
    }
  });

  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = toGray('#cbd5e1');
  ctx.beginPath();
  ctx.moveTo(padX, y + 46);
  ctx.lineTo(canvasW - padX, y + 46);
  ctx.stroke();
  ctx.restore();

  drawText(options.text.footerAudit, padX, y + 61, {
    color: '#64748b',
    size: 11,
  });
  drawText(options.text.footerHint, canvasW - padX, y + 61, {
    align: 'right',
    color: '#64748b',
    size: 11,
  });

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = options.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  return true;
}
