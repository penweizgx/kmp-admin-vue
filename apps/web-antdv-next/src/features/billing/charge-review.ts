import type { BillingReceipt, ChargePreview } from '#/api/billing-types';

export function matchesChargeReceipt(
  receipt: BillingReceipt,
  commandId: string,
) {
  return (
    receipt.commandId === commandId &&
    receipt.action === 'RECORD_CHARGE' &&
    Boolean(receipt.entityId)
  );
}

// 预览令牌及未录入渠道时的实收会变，逐行服务内容和抵扣依据必须与核对时相同。
export function sameChargeTerms(before: ChargePreview, after: ChargePreview) {
  const terms = (quote: ChargePreview) =>
    JSON.stringify([
      quote.dueCents,
      quote.externalCents,
      quote.balanceCents,
      quote.depositCents,
      quote.lines.map((line) => [
        line.subjectId,
        line.subjectName,
        line.rateId,
        line.rateName,
        line.startDate,
        line.endDate,
        line.quantity,
        line.suggestedCents,
        line.amountCents,
        line.balanceCents,
        line.depositCents,
        line.externalCents,
      ]),
      quote.warnings.map((issue) => [issue.reason, issue.conflictIds]),
    ]);
  return terms(before) === terms(after);
}

export function servicePeriod(line: ChargePreview['lines'][number]) {
  return line.startDate
    ? `${line.startDate} 至 ${line.endDate ?? '—'}`
    : `数量 ${line.quantity ?? '—'}`;
}
