export function formatCountdown(expiresAt: number, now = Date.now()): string {
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return `${remaining}s`;
}
