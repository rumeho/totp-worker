/**
 * 將剩餘毫秒格式化為倒計時字串。
 * 傳入的是相對剩餘量而非絕對到期時間，
 * 因此不受瀏覽器與伺服器時鐘偏移影響。
 */
export function formatCountdown(remainingMs: number): string {
  const remaining = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${remaining}s`;
}
