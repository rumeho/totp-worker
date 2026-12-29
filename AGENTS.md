# AGENTS.md

> totp-worker 規範來源。改動本專案前必讀；新增 `src/lib` 組件必須回填 §9 登記表。

## 1. 目標與範圍

Cloudflare Worker 上的 TOTP 賬戶管理器：同一 Worker 承載靜態前端與 JSON/WS API，賬戶明文存於 D1，
動態碼由後端生成並通過 WebSocket 推送。

實作：賬戶 CRUD、批量導入、otpauth 導出、WS 碼流、卡片式前端（點擊複製 + 倒計時）。
不實作：QR 碼掃碼、多用戶/多租戶、HOTP 計數器類型、雲端備份、密鑰加密。

## 2. 通訊規則

1. 不會的問題必須上網搜尋（優先官方文件與原始碼），禁止憑空猜測 API 行為。
2. 禁止胡編亂造：不確定的行為（狀態碼、D1 語義、WS 幀格式）先查證再寫。
3. 禁止浪費時間試錯：同一錯誤嘗試兩次仍失敗就停下搜尋或詢問使用者。

## 3. 編碼規則

- 註釋只解釋「為什麼」或不尋常之處；禁止逐行翻譯、廢話註釋、大段說明。
- 可複用組件必須抽出 `src/lib/`（前端 `src/client/lib/`，後端 `src/worker/lib/`）；
  `src/worker/index.ts` 只做「解析→分派→回應」，`src/routes/**` 只呼叫 lib。
- TypeScript `strict` + `noUncheckedIndexedAccess`；禁 `any`；套件管理只用 pnpm。
- 不引入 Web 框架與 UI 框架；後端不引入第三方 HTTP 框架。
- 5xx 記錄結構化日誌（method、path、status、duration），不得記錄 secret 或 URI 全文；錯誤回應一律 JSON，禁止 HTML。

## 4. 目錄與職責

```
src/shared/types.ts        # 前後端共用契約型別
src/worker/index.ts        # fetch→分派→回應；導出 Durable Object 類別
src/worker/routes/**       # accounts|stream 分派與薄 handler
src/worker/lib/**          # 可複用後端組件（見 §9）
src/client/main.ts         # 前端入口
src/client/lib/**          # 可複用前端組件（見 §9）
src/client/ui/**           # 卡片/列表/表單渲染
src/styles/tokens/**       # 設計令牌（色值唯一允許出現的位置）
migrations/*.sql           # D1 遷移
scripts/dev.mjs            # 開發行程管理：同時起 vite watch 與 wrangler，收到中斷時清掉整個行程群組
```

## 5. 存儲格式與數據模型

- 賬戶以**標準 otpauth URI** 明文存於 D1：
  `otpauth://totp/<issuer>:<account>?secret=<BASE32>&issuer=..&algorithm=..&digits=..&period=..`
  - 格式遵循 Google Key Uri Format；label 與 `issuer` 參數同時存在且相等；`secret` 無 padding。
  - `uri` 列是唯一真源；`issuer/account/algorithm/digits/period` 為冗餘列，供查詢與前端展示。
- **不提供導出接口**：密鑰只進不出，任何 API 回應都不含 secret 或 uri 全文。
- 密鑰**不得**出現在任何 API 回應、任何日誌、任何前端程式碼路徑中。

## 6. API 契約

| 方法   | 路徑                   | 說明                      |
| ------ | ---------------------- | ------------------------- |
| GET    | `/api/accounts`        | 賬戶元信息（不含 secret） |
| POST   | `/api/accounts`        | 新增                      |
| PATCH  | `/api/accounts/:id`    | 更新                      |
| DELETE | `/api/accounts/:id`    | 刪除                      |
| POST   | `/api/accounts/import` | 批量導入 `uris[]`         |
| GET    | `/api/stream`          | WebSocket 升級            |

- 校驗失敗 → 400 + JSON `{error:{code,message}}`；不存在 → 404；方法不匹配 → 405 + `Allow`。
- 請求體大小上限 64 KiB，超限 → 413。

## 7. WebSocket 協議

- 承載：Durable Object + Hibernation API（`ctx.acceptWebSocket`），非普通 Worker（isolate 回收會斷連）。
- 伺服器消息：`accounts`（元信息+初始碼）、`codes`（每個週期邊界一次）。
- 碼的有效期只以**相對剩餘毫秒** `expiresInMs` 傳輸，不傳絕對時間：
  前端據此本地遞減，故不受瀏覽器與伺服器時鐘偏移影響，傳輸層也不暴露伺服器時鐘。
- 客戶端消息：僅 `ping`（由 `setWebSocketAutoResponse` 自動回 `pong`，不喚醒 DO）。
- DO 用 `alarm` 排程到下一個週期邊界喚醒，生成新碼後廣播給所有 socket，再排下一次 alarm；
  邊界取所有賬戶中最早者，且必須涵蓋每個賬戶的切換點。
- 前端倒計時由 `expiresInMs` 本地計算（`performance.now()` 單調時鐘）；服務端**不**做每秒推送。
- `webSocketClose` 只回應合法 close code：1004/1005/1006/1015 屬 RFC 6455 保留碼，必須無參數關閉，
  否則 runtime 會擲 `InvalidAccessError`。
- DO `fetch()` 先載入賬戶再 `acceptWebSocket()`：載入失敗回 500 JSON，不留下已接受卻無資料的幽靈連線。
- 最後一個 socket 關閉時 `deleteAlarm()`，避免無連線時 DO 仍被喚醒。

## 8. 請求與 D1 操作數優化

| 場景       | Worker 調用            | D1 操作                       |
| ---------- | ---------------------- | ----------------------------- |
| 打開頁面   | 1（WS 建連）           | 0（DO 緩存命中）/ 1（冷啟動） |
| 每週期換碼 | 1 DO alarm             | 0                             |
| 新增賬戶   | 1 HTTP + 1 DO RPC 失效 | 1                             |
| 批量導入   | 1 HTTP + 1 DO RPC 失效 | 1（`db.batch`）               |

- DO 內緩存賬戶列表，寫操作後由 Worker 透過 DO RPC 主動失效；禁止每次廣播都讀 D1。
- 讀取一律單條 SQL（必要時 `IN (...)` 或 `db.batch`）批量取回，禁止 N+1 查詢。
- 靜態資源由 Cloudflare 邊緣直接返回，不經 Worker（含根路徑 `favicon.ico`，避免落到 SPA fallback 進 Worker）。
- WS 僅一條連線承載所有碼流，不得另開輪詢或心跳請求。

## 9. UI 規範

- 顏色只用語義令牌類（`text-gray-1000`、`bg-gray-100`、`border-gray-400`、`bg-blue-700`、`text-red-700`…）；
  `--color-*: initial` 已屏蔽 Tailwind 默認調色板，誤用不生成樣式。
- 字號只用 `text-heading-*` / `text-copy-*` / `text-label-*`；圓角只用 `rounded`；
  間距只用 Tailwind 刻度（4px 基準），禁止任意值寫法。
- 色值字面量只允許出現在 `src/styles/tokens/`；深淺色靠令牌雙份定義 + `prefers-color-scheme`。
- 必須宣告 `color-scheme`（淺色 `light`、深色 `dark`），讓 UA 控件與原生彈窗跟隨主題；禁止使用原生 `alert`/`confirm`，一律改用自繪面板。
- 遮罩層用黑色疊加（`bg-black/60`）；`gray-alpha` 系列在深色模式會翻成白色，只可用於疊在深色底上的白色元素。
- 卡片：點擊複製數字；卡片內顯示剩餘秒數倒計時；復用 `rounded` + `border-gray-400` + `bg-gray-100`。
- 禁止內聯 `style=""` 與手寫 `<svg>`（圖標若需要，走 Material Symbols 並在 `vite.config` 維護清單）。
- 不寫前端動畫。

## 10. 命令

`pnpm dev`（`scripts/dev.mjs` 同時起 vite build --watch 與 wrangler dev，直接執行套件的 JS 入口；
Ctrl+C 會連帶收掉兩者與其子行程（esbuild、workerd），不得留下殘留進程）、
`pnpm build`（vite build）、`pnpm typecheck`（前端+後端 tsconfig）、
`pnpm lint`、`pnpm format`、`pnpm deploy`、`pnpm db:migrate:local`、`pnpm db:migrate:remote`。

## 11. 部署

- GitHub Actions：push `main` → `pnpm install --frozen-lockfile` → `pnpm typecheck && pnpm lint` → `pnpm build` → `wrangler deploy`；
  工作流程檔為 `.github/workflows/deploy.yml`，用 `concurrency` 避免疊加部署。
- 倉庫 Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。
- D1 遷移不在 CI 自動執行（避免誤改生產庫），由 `pnpm db:migrate:remote` 手動執行。

## 12. src/lib 登記表（新增組件必回填）

| 元件                                                                                       | 路徑                      | 職責                                                    |
| ------------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------- |
| base32Decode                                                                               | worker/lib/totp.ts        | RFC 4648 base32 解碼（去 padding、忽略空白與連字符）    |
| generateTotp                                                                               | worker/lib/totp.ts        | RFC 6238：HMAC-SHA1/256/512 + 動態截斷 + 取模補零       |
| parseOtpauthUri                                                                            | worker/lib/otpauth.ts     | URI → 結構化賬戶（校驗 secret/algorithm/digits/period） |
| buildOtpauthUri                                                                            | worker/lib/otpauth.ts     | 結構化賬戶 → 標準 URI（label 前綴 + issuer 參數一致）   |
| normalizeSecret                                                                            | worker/lib/otpauth.ts     | secret 正規化為無 padding 的 base32                     |
| parseAccountInput / mergeAccountInput                                                      | worker/lib/otpauth.ts     | JSON 輸入校驗；合併更新字段（未提供則沿用原值）         |
| listAccounts / getAccount / insertAccount / updateAccount / deleteAccount / importAccounts | worker/lib/d1/accounts.ts | D1 讀寫；批量導入走 `db.batch`                          |
| toAccountMeta                                                                              | worker/lib/d1/accounts.ts | D1 行 → 前端元信息（不含 secret）                       |
| jsonResponse / errorResponse / methodNotAllowed / readJsonBody / toErrorResponse           | worker/lib/http.ts        | JSON 回應、錯誤封裝與請求體大小限制                     |
| HttpError                                                                                  | worker/lib/http.ts        | 帶狀態碼與錯誤碼的例外                                  |
| TOTPStreamDO                                                                               | worker/lib/do/stream.ts   | DO：WS 接受、alarm 排程、碼計算與廣播、賬戶緩存         |
| invalidateStream / STREAM_NAME                                                             | worker/lib/do/stream.ts   | 寫入後令 DO 快取失效並廣播；單例 DO 名稱                |
| apiFetch                                                                                   | client/lib/api.ts         | REST 調用封裝（含錯誤處理）                             |
| connectStream                                                                              | client/lib/stream.ts      | WS 客戶端：重連退避、消息分發                           |
| copyText                                                                                   | client/lib/clipboard.ts   | 剪貼板寫入（含 fallback）                               |
| formatCountdown                                                                            | client/lib/format.ts      | 由剩餘毫秒格式化剩餘秒數                                |
| createCountdown                                                                            | client/lib/countdown.ts   | 以 `performance.now()` 追蹤本地倒計時截止時刻           |
| renderAccountCard                                                                          | client/ui/card.ts         | 賬戶卡片 DOM（點擊複製 + 倒計時）                       |
| renderAccountGrid / renderEmptyState                                                       | client/ui/list.ts         | 網格列表與空態                                          |
| renderAccountForm                                                                          | client/ui/form.ts         | 新增/編輯表單                                           |
| renderPanel                                                                                | client/ui/panel.ts        | 遮罩式面板容器（開關、關閉鈕、Esc）                     |
| renderConfirm                                                                              | client/ui/confirm.ts      | 確認面板（取代原生 confirm）                            |
| renderImportPanel                                                                          | client/ui/import-panel.ts | 批量匯入面板                                            |
