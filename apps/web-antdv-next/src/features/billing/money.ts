export function toMinorUnits(value: string): null | string {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match?.[1]) return null;
  return (
    BigInt(match[1]) * 100n +
    BigInt((match[2] ?? '').padEnd(2, '0'))
  ).toString();
}

export function formatMoney(value?: null | string) {
  if (typeof value !== 'string') return '—';
  const cents = BigInt(value);
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${(absolute / 100n).toString()}.${(absolute % 100n).toString().padStart(2, '0')}`;
}

export function sumMoney(values: readonly string[]) {
  return values.reduce((total, value) => total + BigInt(value), 0n);
}

export function checkSettlement(input: {
  due: readonly string[];
  external: readonly string[];
  internal: readonly string[];
  acceptExcess: boolean;
}) {
  const due = sumMoney(input.due);
  const internal = sumMoney(input.internal);
  const external = sumMoney(input.external);
  const remaining = due - internal;
  const difference = external - remaining;
  return {
    due,
    external,
    internal,
    remaining,
    difference,
    valid:
      remaining >= 0n &&
      difference >= 0n &&
      (difference === 0n || input.acceptExcess),
  };
}
