export function commandOutcome(status?: number) {
  return status === undefined || status === 408 || status >= 500
    ? 'unknown'
    : 'rejected';
}
