import type { BillingMonthRow } from '#/api/billing-types';

import { formatMoney } from '#/features/billing/money';

export function monthDifference(
  item: Pick<BillingMonthRow, 'deltaCents' | 'remainingDeltaCents' | 'status'>,
) {
  if (item.deltaCents === null || item.deltaCents === undefined)
    return '尚未核定';
  const delta = BigInt(item.deltaCents);
  if (delta === 0n) return '无差额';
  if (item.status === 'RECONCILE')
    return `待核差 ${formatMoney(item.remainingDeltaCents)}`;
  if (item.remainingDeltaCents === '0') return '差额已核清';
  return (
    (delta < 0n ? '超出核定 ' : '待补处理 ') +
    formatMoney(item.remainingDeltaCents)
  );
}

export function unchangedMonth(
  item: BillingMonthRow,
  current?: BillingMonthRow,
) {
  return (
    current?.student.id === item.student.id &&
    current.month === item.month &&
    current.subjectId === item.subjectId &&
    current.status === 'PENDING' &&
    current.version === item.version &&
    current.lineId === item.lineId &&
    current.suggestedCents === item.suggestedCents &&
    current.processedCents === item.processedCents &&
    current.remainingDeltaCents === item.remainingDeltaCents
  );
}
