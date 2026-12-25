import type { BillingPeriod } from '#/api/billing-types';

function date(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function iso(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function nextBillingDay(value: string) {
  const next = date(value);
  next.setUTCDate(next.getUTCDate() + 1);
  return iso(next);
}

export function naturalBillingMonth(
  value: string,
  preserveStart = false,
): BillingPeriod {
  const end = date(value);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return {
    startDate: preserveStart ? value : `${value.slice(0, 7)}-01`,
    endDate: iso(end),
  };
}

export function rollingBillingMonth(value: string): BillingPeriod {
  const start = date(value);
  const end = date(value);
  end.setUTCMonth(end.getUTCMonth() + 1, 1);
  const targetMonth = end.getUTCMonth();
  end.setUTCDate(start.getUTCDate());
  if (end.getUTCMonth() === targetMonth) {end.setUTCDate(end.getUTCDate() - 1);}
  else {end.setUTCDate(0);}
  return { startDate: value, endDate: iso(end) };
}
