import { formatCountdown } from './format';

export interface Countdown {
  /** 以伺服器送出的剩餘毫秒設定本地的到期時刻 */
  set(remainingMs: number): void;
  /** 目前剩餘秒數字串 */
  text(): string;
}

/**
 * 以本地單調時鐘（performance.now）追蹤倒計時。
 * 伺服器只送相對剩餘量，故此處不受系統時鐘校正或時區影響。
 */
export function createCountdown(): Countdown {
  let deadline = 0;

  return {
    set(remainingMs: number): void {
      deadline = performance.now() + remainingMs;
    },
    text(): string {
      return formatCountdown(deadline - performance.now());
    },
  };
}
