import { DurableObject } from 'cloudflare:workers';
import type {
  AccountMeta,
  CodeItem,
  ServerMessage,
} from '../../../shared/types';
import { listAccounts } from '../d1/accounts';
import { parseOtpauthUri } from '../otpauth';
import { generateTotp } from '../totp';

interface StreamEnv {
  DB: D1Database;
}

interface CachedAccount extends AccountMeta {
  secret: string;
}

const CACHE_KEY = 'accounts';
const IDLE_ALARM_MS = 30_000;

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

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);

    const accounts = await this.loadAccounts();
    server.send(JSON.stringify(await this.buildSnapshot(accounts)));

    await this.scheduleNext(accounts);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
  ): Promise<void> {
    ws.close(code, reason);
  }

  override async alarm(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    const accounts = await this.loadAccounts();
    const items = await this.computeCodes(accounts);
    const message: ServerMessage = { type: 'codes', items };
    const payload = JSON.stringify(message);
    for (const socket of sockets) {
      socket.send(payload);
    }

    await this.scheduleNext(accounts);
  }

  /** 寫入 D1 後由 Worker 主動呼叫，令快取失效並即時廣播新列表 */
  async invalidate(): Promise<void> {
    await this.ctx.storage.delete(CACHE_KEY);
    const accounts = await this.loadAccounts();
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    const payload = JSON.stringify(await this.buildSnapshot(accounts));
    for (const socket of sockets) {
      socket.send(payload);
    }
    await this.scheduleNext(accounts);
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

  private async computeCodes(accounts: CachedAccount[]): Promise<CodeItem[]> {
    const now = Date.now();
    return Promise.all(
      accounts.map(async (account) => {
        const { code, expiresAt } = await generateTotp(
          account.secret,
          {
            algorithm: account.algorithm,
            digits: account.digits,
            period: account.period,
          },
          now,
        );
        return { id: account.id, code, expiresAt };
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

  /** 喚醒時間取所有賬戶中最早的下一次時間步邊界 */
  private async scheduleNext(accounts: CachedAccount[]): Promise<void> {
    if (this.ctx.getWebSockets().length === 0) return;

    const now = Date.now();
    let next = now + IDLE_ALARM_MS;
    for (const account of accounts) {
      const boundary =
        (Math.floor(now / 1000 / account.period) + 1) * account.period * 1000;
      if (boundary < next) next = boundary;
    }

    await this.ctx.storage.setAlarm(next);
  }
}
