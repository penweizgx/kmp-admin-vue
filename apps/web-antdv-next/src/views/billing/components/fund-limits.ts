export function withinFundLimit(
  amount: string | undefined,
  remaining: string,
  monthRemaining?: string,
) {
  if (!amount) return false;
  const cents = BigInt(amount);
  return (
    cents > 0n &&
    cents <= BigInt(remaining) &&
    (monthRemaining === undefined || cents <= BigInt(monthRemaining))
  );
}

export function monthDispositionAmount(suggested: string, processed: string) {
  const difference = BigInt(suggested) - BigInt(processed);
  return difference > 0n ? difference.toString() : undefined;
}

export function nextBusinessDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return undefined;
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}
