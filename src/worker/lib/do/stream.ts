import { DurableObject } from 'cloudflare:workers';
import type {
  AccountMeta,
  CodeItem,
  ServerMessage,
} from '../../../shared/types';
import { listAccounts } from '../d1/accounts';
import { errorResponse } from '../http';
import { parseOtpauthUri } from '../otpauth';
import { generateTotp } from '../totp';

interface StreamEnv {
  DB: D1Database;
}

interface CachedAccount extends AccountMeta {
  secret: string;
}

const CACHE_KEY = 'accounts';

/** RFC 6455 保留碼，不可傳入 close()，否則 runtime 會擲 InvalidAccessError */
const RESERVED_CLOSE_CODES = new Set([1004, 1005, 1006, 1015]);

/** 單例 DO 名稱：所有客戶端共享一份賬戶快取與一份廣播 */
export const STREAM_NAME = 'default';

export async function invalidateStream(env: {
  TOTP_STREAM: DurableObjectNamespace<TOTPStreamDO>;
}): Promise<void> {
  await env.TOTP_STREAM.getByName(STREAM_NAME).invalidate();
}

export class TOTPStreamDO extends DurableObject<StreamEnv> {
  constructor(ctx: DurableObjectState, env: StreamEnv) {
    super(ctx, env);
    // 由 runtime 自動回 pong，避免心跳喚醒 DO 產生計費
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong'),
    );
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }

    // 先取賬戶再接受 socket：若 D1 失敗則不留下已接受卻無資料的幽靈連線
    let accounts: CachedAccount[];
    try {
      accounts = await this.loadAccounts();
    } catch (error) {
      console.error('stream_load_failed', error);
      return errorResponse(500, 'internal_error', '無法載入賬戶');
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);

    server.send(JSON.stringify(await this.buildSnapshot(accounts)));

    await this.scheduleNext(accounts);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
  ): Promise<void> {
    // 只回應合法的 close code；1004/1005/1006/1015 屬保留碼，必須無參數關閉
    if (code >= 1000 && code < 5000 && !RESERVED_CLOSE_CODES.has(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }

    // 最後一個連線離開後取消排程，避免無連線時 DO 仍被 alarm 喚醒
    const alive = this.ctx
      .getWebSockets()
      .filter(
        (socket) => socket !== ws && socket.readyState !== WebSocket.CLOSED,
      );
    if (alive.length === 0) {
      await this.ctx.storage.deleteAlarm();
    }
  }

  override async alarm(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    const accounts = await this.loadAccounts();
    const items = await this.computeCodes(accounts);
    const message: ServerMessage = { type: 'codes', items };
    this.broadcast(JSON.stringify(message));

    await this.scheduleNext(accounts);
  }

  /** 寫入 D1 後由 Worker 主動呼叫，令快取失效並即時廣播新列表 */
  async invalidate(): Promise<void> {
    await this.ctx.storage.delete(CACHE_KEY);
    const accounts = await this.loadAccounts();
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    const payload = JSON.stringify(await this.buildSnapshot(accounts));
    this.broadcast(payload);
    await this.scheduleNext(accounts);
  }

  /** 逐個 socket 送出，單一連線失敗不影響其餘連線 */
  private broadcast(payload: string): void {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(payload);
      } catch (error) {
        console.error('stream_send_failed', error);
      }
    }
  }

  private async loadAccounts(): Promise<CachedAccount[]> {
    const cached = await this.ctx.storage.get<CachedAccount[]>(CACHE_KEY);
    if (cached) return cached;

    const rows = await listAccounts(this.env.DB);
    const accounts: CachedAccount[] = [];
    for (const row of rows) {
      try {
        const parsed = parseOtpauthUri(row.uri);
        accounts.push({
          id: row.id,
          issuer: parsed.issuer,
          account: parsed.account,
          algorithm: parsed.algorithm,
          digits: parsed.digits,
          period: parsed.period,
          sortOrder: row.sortOrder,
          secret: parsed.secret,
        });
      } catch (error) {
        console.error('invalid_account_row', row.id, error);
      }
    }

    await this.ctx.storage.put(CACHE_KEY, accounts);
    return accounts;
  }

  /**
   * 產生各賬戶當前碼。剩餘量以相對毫秒送出：
   * 前端只需本地遞減，不受客戶端與伺服器時鐘偏移影響。
   */
  private async computeCodes(accounts: CachedAccount[]): Promise<CodeItem[]> {
    return Promise.all(
      accounts.map(async (account) => {
        // 碼與剩餘量取自同一時點，兩者必然一致
        const at = Date.now();
        const { code, expiresAt } = await generateTotp(
          account.secret,
          {
            algorithm: account.algorithm,
            digits: account.digits,
            period: account.period,
          },
          at,
        );
        return { id: account.id, code, expiresInMs: expiresAt - at };
      }),
    );
  }

  private async buildSnapshot(
    accounts: CachedAccount[],
  ): Promise<ServerMessage> {
    const metas: AccountMeta[] = accounts.map((account) => ({
      id: account.id,
      issuer: account.issuer,
      account: account.account,
      algorithm: account.algorithm,
      digits: account.digits,
      period: account.period,
      sortOrder: account.sortOrder,
    }));

    return {
      type: 'accounts',
      accounts: metas,
      items: await this.computeCodes(accounts),
    };
  }

  /**
   * 喚醒時間取所有賬戶中最早的下一次時間步邊界。
   * 每個賬戶的下一次邊界都必須被拜訪到，因此取各賬戶邊界的最小值，
   * 喚醒後重新計算即可涵蓋不同 period 的所有切換點。
   */
  private async scheduleNext(accounts: CachedAccount[]): Promise<void> {
    if (this.ctx.getWebSockets().length === 0) return;
    if (accounts.length === 0) return;

    const now = Date.now();
    let next = Number.POSITIVE_INFINITY;
    for (const account of accounts) {
      const boundary =
        (Math.floor(now / 1000 / account.period) + 1) * account.period * 1000;
      if (boundary < next) next = boundary;
    }

    await this.ctx.storage.setAlarm(next);
  }
}
