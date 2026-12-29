import type { ServerMessage } from '../../shared/types';

const MAX_RETRY_DELAY_MS = 60_000;
const BASE_RETRY_DELAY_MS = 1_000;

export function connectStream(
  onMessage: (message: ServerMessage) => void,
): () => void {
  let socket: WebSocket | null = null;
  let retryCount = 0;
  let closed = false;
  let timer: number | undefined;

  const open = (): void => {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${location.host}/api/stream`);

    socket.addEventListener('open', () => {
      retryCount = 0;
    });

    socket.addEventListener('message', (event) => {
      try {
        onMessage(JSON.parse(String(event.data)) as ServerMessage);
      } catch {
        // 忽略無法解析的幀
      }
    });

    socket.addEventListener('close', () => {
      if (!closed) scheduleReconnect();
    });
  };

  const scheduleReconnect = (): void => {
    const base = Math.min(
      BASE_RETRY_DELAY_MS * 2 ** retryCount,
      MAX_RETRY_DELAY_MS,
    );
    // 加入 ±30% 抖動，避免多個客戶端同時重連形成風暴
    const delay = base * (0.7 + Math.random() * 0.6);
    retryCount += 1;
    timer = window.setTimeout(open, delay);
  };

  open();

  return () => {
    closed = true;
    if (timer !== undefined) window.clearTimeout(timer);
    socket?.close();
  };
}
