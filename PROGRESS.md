# ElderSafe Guardian 開發進度

> 本檔案追蹤畢業專題各階段完成情況。  
> 標記說明：`[x]` = 已完成　`[ ]` = 未開始／進行中

**目前進度：階段 1–5 已完成（含共用日誌與本機 fallback）；12 月 21 日真實使用改進與教授會議跟進已合入；階段 6 本地驗收＋`docs/VERCEL_DEPLOY.md` 部署指南已備，欠你在 Vercel 實際建立三個專案並 Deploy。資料庫需套用 migration `017`、`018`。**  
**2026-12-24 錄音轉換文字修復**：長者錄音完成後，伺服器會把錄音轉成粵語文字，填入可修改的文字框；送出時若仍未有文字稿，會再轉一次。義工列表／詳情可看到文字稿。第一次轉換會下載語音模型，需稍等。  
**2026-12-24 本機編譯修復**：長者網站 `localhost:3001` 不再因 Turbopack 找不到 `@huggingface/transformers` 而整頁 Build Error。套件改由 Node 在執行時載入；錄音仍會轉成粵語文字。  
**2026-12-24 ffmpeg 編譯修復**：`localhost:3001` 不再因 Turbopack 找不到 `ffmpeg-static` 而整頁 Build Error。ffmpeg 改由 Node 在執行時尋找；找不到套件內的執行檔時，改用系統的 `ffmpeg`。  
**2026-12-21 合入 main**：真實使用改進、階段 5 共用日誌／本機 fallback，以及教授會議跟進（家人緊急聯絡、錄音轉換文字、長者取消求助單）已一併保留。  
**2026-12-21 階段 5 收尾**：補上共用 `writeActivityLog`（三站寫入 `activity_logs` 改走同一工具）；共用 `hasSupabaseConfig`／`tryCreateSupabaseServiceClient`，長者端無金鑰時繼續用記憶體 fallback。migration `012` 重跑時會先 drop `emergencies_admin_select`。長者／管理員本機 `allowedDevOrigins` 加入 `127.0.0.1` 與 `localhost`。合入 main 的真實使用改進時，緊急事件模組同時保留共用 `hasSupabaseConfig` 與警方追蹤頁電話／緊急聯絡人欄位。  
**2026-12-21 教授會議跟進**：緊急求助可選「打俾家人」（平安鐘方式）或緊急電話，不必直接 999（migration `017` `contact_method`）；長者錄音加入錄音轉換文字，義工／狀態頁可睇文字稿；長者可在義工完成前取消求助單（含已接單），並有再次確認。全流程示範步驟見 `docs/PROFESSOR_WALKTHROUGH.md`。檢查時一併修好義工列表未顯示見面地點（migration `018` 還原 feed RPC）、錄音未載入時仍顯示文字稿，以及管理員配對詳情未能播放錄音。
**2026-11-24 第二階段（5–7、11）**：錄音畫面示範句；60 秒倒數並自動送出；取消求助即時位置，改選「約在屋企／指定地點」（個人資料／首次設定 `meeting_place`；未設定則用住址）；義工完成須上載相片＋文字說明（migration `015`）。  
**2026-11-10 全流程修復**：已併入義工求助列表／接單／地圖／完成／紀錄（migrations `008`–`011`）；修 PDF barrel 全站 500、`NEXT_PUBLIC_*` 登入、錄音 `audio_path` 桶前綴、長者語言切換 session gate、義工 login Suspense。E2E：建立求助 → 接單 → 完成 → 確認加分 → 管理員 OK。  
**2026-11-10 義工地圖**：修復接單／地圖頁 `Can't resolve 'leaflet'`（確認 `leaflet` 依賴、client-only 載入地圖、README 重裝說明）。  
**2026-11-10 Admin 排行榜**：修復「排行榜與證書」未能載入（`get_monthly_leaderboard` 被 service_role 叫時 FORBIDDEN；改用 admin session 讀取 + migration `013` 允許 service_role）。  
**2026-11-24 義工流程 8–10**：接單前可聽錄音／致電問清楚再決定；接單後仍可致電；列表改為最舊在上、最新在底（migration `014` 開放 pending 電話）。  
**2026-11-24 長者端首頁調整（項目 1–4）**：紅藍掣字級／字重一致（修 `font: inherit` 覆寫）；移除長者端英文切換（只保留 zh-HK）；緊急求助確認改為語音大聲讀出「你是否真的需要緊急求助？」再確認；藍掣及相關頁面標題文案改「搵人幫手」。  
**2026-11-24 管理員項目 12–14**：意見表單列表、活躍義工排行榜個案褒貶、義工背景標籤（首次／很久沒做／經常做）。  
**2026-11-24 整合檢查修復 H1–H3、M1–M9**（migration `016`；`014`/`015` 已在 main）：  
- **H1** 警方 track：`police_share_expires_at`（進行中 24h；resolved 後最多再 2h）  
- **H2** API 統一 `jsonSafeError`／`toSafeErrorCode`，不再洩漏 `detail`／原始 DB 訊息  
- **H3** 非 admin 登入管理後台會 `signOut`  
- **M1** Admin 逾時強制確認 UI＋RPC 同步發放積分  
- **M2** 停用長者：`volunteer_can_access`／help_requests RLS 對齊  
- **M3–M6** 義工列表錄音播放器、「我的積分」、積分文案、長者 `/profile` 入口  
- **M7–M9** BigButton 停用對比、UUID／body 上限、緊急桌面通知／標題閃爍  
**2026-11-24 答辯示範資料**：新增 `pnpm seed:defense-demo`（3 長者、8 義工、30 求助、2 緊急、一個月日誌）＋ `docs/DEFENSE_DEMO_SCRIPT.md` 五分鐘示範劇本（排行榜／活躍度／日誌）。  
**2026-12-21 真實使用改進**：網絡逾時不再清除長者裝置密鑰；緊急求助先撥號再定位；防止重複求助單；取消／結束緊急要再確認；警方追蹤頁可致電同開地圖；義工接單前確認、顯示等候時間；管理員手機選單與儀表板捷徑。還原說明見 `docs/USABILITY_UPDATE.md`。
**2026-12-21 PR #49 合併 main**：教授跟進（家人緊急聯絡、錄音轉換文字、長者取消求助單）已與真實使用改進合併：緊急流程保留先確認，再揀家人或緊急電話，倒數後立即撥所選號碼；取消與結束緊急都要再確認；狀態頁同時顯示文字稿同義工電話。取消後狀態頁唔再寫「義工接單後，狀態會更新」，亦避免舊的輪詢結果把已取消畫面蓋返做待接單。

---

## 階段 0：專案規格與文件起步

- [x] 建立 `PROJECT_SPEC.md`（完整產品規格：三獨立網站 monorepo）
- [x] 建立 `PROGRESS.md`（階段 0 至階段 6 進度清單）
- [x] 確認技術棧與環境需求（Node.js、pnpm、Supabase、Vercel）
- [x] 建立永遠套用的 Cursor 規則 `.cursor/rules/project.mdc`
- [x] 確認 Git 已初始化、根目錄 `.gitignore` 排除 `.env.local` 等密鑰檔
- [x] 準備各 app 的 `.env.local.example`（不含真實金鑰）

---

## 階段 1：Monorepo 骨架與共用套件

- [x] 初始化 pnpm workspace monorepo
- [x] 建立三個獨立 Next.js 專案：`apps/elder`、`apps/volunteer`、`apps/admin`（TypeScript、Tailwind CSS、App Router、ESLint、`src/`）
- [x] 建立 `packages/shared`（共用語言檔與 locale 設定）
- [x] 設定 next-intl（en / zh-HK，預設 zh-HK；頁面右上角語言切換）
- [x] 各 app 空白首頁顯示雙語標題；長者 app 採手機直向外觀
- [x] 三個 app 可分別／同時啟動（ports：3001 / 3002 / 3003；根目錄 `pnpm dev`）
- [x] 本階段不含資料庫或登入功能

---

## 階段 2：長者 Web App（`apps/elder`）

- [x] 長者專用設計系統（手機直向）：`BigButton`、`BigText`、`Page`、大按鈕語言切換、頂部大返回
- [x] 緊急紅／一般藍高對比色票（白字與深色字均達 WCAG AA）
- [x] `/design-test` 元件展示頁（無功能／無資料庫連接）
- [x] 首次分步資料輸入（一題一頁）+ 確認頁知情同意勾選
- [x] 伺服器 API 建立 `elders`、裝置密鑰雜湊、原始密鑰只存 localStorage
- [x] 有效密鑰直接進首頁；`/profile` 修改我的資料
- [x] 驗證錯誤用大字紅色語言說明；行為寫入 `activity_logs`（無 Supabase 時用記憶體 fallback）
- [x] 首頁兩大按鈕（緊急紅／陪伴藍）+「我的求助紀錄」；點擊暫導空白頁
- [x] 藍色按鈕全螢幕錄音（MediaRecorder、iOS/Android 格式偵測、最長 60 秒）
- [x] 錄音轉換文字：錄音時即時轉文字，送出前可核對／修改，寫入 `help_requests.transcript`
- [x] 2026-12-24：錄音完成後以伺服器粵語轉寫填入文字框；即時轉寫失敗時仍可轉文字，義工可睇文字稿
- [x] 2026-12-24：修正 localhost:3001 因找不到 `@huggingface/transformers` 而出現 Build Error
- [x] 2026-12-24：修正 localhost:3001 因找不到 `ffmpeg-static` 而出現 Build Error
- [x] 錄音畫面上示範句（項目 5）
- [x] 錄音 60 秒倒數；滿時自動結束並送出（項目 6）
- [x] 錄音上傳 `voice-recordings`、建立 `help_requests`（待接單）+ 見面地點 + `activity_logs`（裝置密鑰 API）
- [x] 送出後大字提示並導向求助狀態頁
- [x] 取消求助即時位置分享；改為「約在屋企／指定地點」（個人資料／首次設定；未設定用住址）（項目 7；緊急求助仍用即時位置）
- [x] `locations` 已在 Realtime publication（緊急事件仍用；義工／管理員接收端已接）
- [x] 紅色緊急按鈕：首頁按一下再確認（避免 iPhone 長按預覽）；可選打俾家人（平安鐘方式）或緊急電話；全紅 5 秒倒數（震動 + speechSynthesis）；取消；建立 `emergencies` + 警方 `/track/{token}`；`tel:` 撥號（緊急電話在 `TEST_MODE` 用測試號）；「請按通話鍵」+ 位置分享 +「我已安全／結束」
- [x] 我的求助紀錄：超大狀態卡（待接單／義工已接單／已完成／已取消）、未完成前可取消（再確認）、義工完成後「確認完成，多謝義工」、列表自動更新（輪詢 + Realtime）
- [x] 求助確認完成：1–5 星評分（可略過）+ 伺服器交易標記完成／加分／寫日誌（同一單不重複加分）
- [x] PWA（`manifest.webmanifest` + icons；可加主畫面）

---

## 階段 3：義工網站（`apps/volunteer`）

- [x] 註冊（Supabase Auth 電郵＋密碼；姓名／電話／電郵／密碼強度／年齡／可服務地區／簡介／同意條款）
- [x] 註冊後建立 `profiles`（role=volunteer）+ `volunteers`（approval_status=pending）並寫入 `activity_logs`
- [x] 登入、登出、忘記密碼／重設密碼；雙語表單驗證錯誤
- [x] 待審批義工登入後只見「等待管理員審批」頁，不能看求助列表
- [x] 審批狀態流程：pending／approved／rejected／disabled；伺服器 proxy + 頁面 guard + RLS（非 approved 不可讀求助資料）
- [x] Supabase Realtime：審批狀態變更後等待頁自動跳轉（無需手動重新整理）
- [x] 個人資料頁：顯示／修改姓名、電話、年齡、可服務地區、簡介；電郵只讀；更改密碼；寫入 activity_logs
- [x] 排行榜頁（本月／全部時間、金銀銅、底部自己名次、本月倒數、匿名姓氏、Realtime／每分鐘更新）
- [x] 我的證書頁（下載已結算 Top 3 PDF）
- [x] 求助列表、接單、地圖、標記完成、我的紀錄（Realtime／距離／錄音詳情頁）
- [x] 義工可先聽錄音／睇內容再決定接單（列表不再直接接單；詳情頁錄音＋提示）
- [x] 接單前後均可致電長者（migration `014`：pending 即顯示電話；`tel:` 按鈕）
- [x] 求助列表時間由舊至新（最近的在最底）
- [x] 義工完成須上載完成證明（相片＋文字說明；bucket `completion-proofs`；migration `015`）（項目 11）

---

## 階段 4：管理員網站（`apps/admin`）

- [x] 管理員登入（Supabase Auth；只限 `role=admin`；非管理員顯示沒有權限；不開放註冊）
- [x] 左側導覽骨架（儀表板、長者／義工管理、配對總覽、緊急事件、日誌、活躍度、排行榜與證書）
- [x] 儀表板統計（長者總數、已批准／待審批義工、今日新求助、待接單、進行中緊急、本月已完成）+ 近 7 天求助折線圖
- [x] 儀表板「有新緊急事件」Realtime 紅色提示
- [x] 用戶管理（長者、義工：列表搜尋篩選分頁、詳情頁、批准／拒絕／停用／重新啟用、編輯寫日誌、匯出 CSV）
- [x] 日誌（activity_logs 篩選／匯出 CSV；DB append-only 禁止改刪）
- [x] 配對總覽（求助單列表篩選、詳情含錄音／軌跡／時間線、取消／重新指派寫原因與日誌）
- [x] 活躍度列表（義工／長者指標、高中低分級、排序、近 30 天趨勢）
- [x] 緊急事件列表與即時地圖（進行中置頂、Realtime 位置、警方連結、標記已處理＋備註）
- [x] 排行榜管理（選月份、Top 10、結算鎖定、同分裁決）
- [x] Top 3 證書產生（PDF：`pdf-lib` + Noto Sans TC；預覽頁／重新產生／下載）
- [x] 本階段已加文案放入 en / zh-HK 語言檔（後續功能繼續沿用）
- [x] 4.9 驗收（腳本 `pnpm acceptance:admin-4.9` + `pnpm seed:admin-demo`）
  - [x] 非管理員／未登入無法打開 `/admin` 頁面；未登入 API 被擋（proxy → `/login`；API `requireAdminApi` → 401／403／503）
  - [x] 靜態確認：批准義工 API 寫入 `activity_logs`；RLS 僅 `approved` 可讀求助（需 Supabase 金鑰才跑 live）
  - [x] 所有管理 mutation API 均寫入 `activity_logs`；DB append-only migration 004
  - [x] 列表皆分頁（20–30／頁）；假資料腳本可種 ≥1000 筆 `help_requests`（`scripts/seed-admin-demo.mjs`）
  - [x] Live DB：已套用 `003`／`004`／`005`（`pnpm apply:supabase-migrations`）；`seed:admin-demo -- --clean`（200/80/1000）；`acceptance:admin-4.9` **33/33**
- [x] **項目 12–14（管理員進階）**
  - [x] 12. 意見表單（Feedback form）：`/feedback` 列出長者確認完成時的星級評分，可篩選正面／負面／需跟進
  - [x] 13. 活躍義工排行榜：活躍度頁可「打開個案」，查看每宗求助詳情與褒貶（正／負評價）；配對詳情／義工紀錄亦顯示評分
  - [x] 14. 義工標籤：首次做義工、很久沒做（>30 天）、經常做（近 30 天完成 ≥3）；顯示於義工列表／詳情／活躍度

---

## 階段 5：獎勵系統、共用後端與即時功能

- [x] 設計並建立共用 Supabase schema（`supabase/migrations/001_init.sql`）
- [x] 共用 Supabase 連線工具（browser / server / proxy / service）與 `/health`
- [x] 共用登入權限基礎（volunteer 需批准、admin 需角色；elder 不登入）
- [x] Backend facade／本機 fallback（共用 `hasSupabaseConfig`；長者端無 Supabase 時用記憶體 store）
- [x] 積分規則設定檔（`packages/shared/src/points/rules.ts`：基本 10、逾 30 分鐘 +5、評分 ≥4 +5）
- [x] 長者確認完成同一 DB 交易：標記完成 + `points` 寫入 + `activity_logs`（RPC `confirm_help_request_award_points`；`help_request_id` 唯一防重複）
- [x] SQL 視圖／函式：`volunteer_points_totals`、`volunteer_points_monthly`、`volunteer_total_points`、`volunteer_month_points`
- [x] 義工端每月／全部時間排行榜 UI（`get_volunteer_leaderboard` + Realtime／輪詢）
- [x] Top 3 義工 PDF 證書（admin 結算寫入 `certificates` + 私有 Storage；義工「我的證書」下載）
- [x] 積分／排行榜／證書驗收（腳本 `scripts/acceptance-points-certificates.mjs` + PDF 預覽）
  - [x] 重複確認完成只加一次分（RPC `HELP_REQUEST_NOT_CONFIRMABLE` + `points` 唯一）
  - [x] 5 位義工假資料：排序正確；同分（C/D）並列 rank=3 待管理員決定
  - [x] 證書 PDF 中文正常（Noto Sans TC TTF；無方塊字）
  - [x] 結算後該月不可再結算（`leaderboard_settlements` PK）
- [x] Realtime：義工求助列表自動刷新；admin 儀表板提示與緊急詳情即時地圖已接
- [x] Storage：錄音上傳（`voice-recordings` 私有；signed URL 經 service role）
- [x] 共用日誌工具（`packages/shared/src/activity/write.ts` 的 `writeActivityLog`；三站 mutation／登入登出寫入 `activity_logs`）
- [x] 各 app `.env.local.example` 與設定說明（見 `docs/AUTH_AND_ENV.md`）
- [x] 安全加固 migration `012`（C0 role 鎖死、C1/C3 資料範圍、C2 storage、H2 禁直接 UPDATE、H4 activity_logs 身份校驗）
- [x] 驗收腳本 `pnpm acceptance:security-012`
- [x] migration `016`：track 過期、停用長者權限、admin 強制確認加分（`014`/`015` 為會議項目：pending 電話／完成證明）

---

## 階段 6：測試、各自部署與畢業專題收尾

- [x] 長者介面規則檢查（大字、大掣、少文字、無英文縮寫；首頁兩大掣＋紀錄文字連結）
- [x] 確認無寫死文字（UI 文案走 en / zh-HK；health／map aria 已收進語言檔）
- [x] HTTPS／localhost 錄音與定位說明（見 `docs/MANUAL_TEST_GUIDE.md`）
- [x] 確認金鑰未進入 git（只追蹤 `.env*.example`）
- [ ] 三個網站各自部署到 Vercel（實際 Deploy 由你在 Vercel Dashboard 完成）
- [x] Vercel 三專案部署逐步指南（`docs/VERCEL_DEPLOY.md`：GitHub 連接、Root Directory、環境變數公開／私密、`TEST_MODE=true`、Supabase 允許網域、手機錄音／定位）
- [x] 撰寫／整理專題文件與示範流程（`docs/MANUAL_TEST_GUIDE.md`）
- [x] 答辯示範種子資料（`pnpm seed:defense-demo`）＋五分鐘劇本（`docs/DEFENSE_DEMO_SCRIPT.md`）
- [x] 最終驗收對照 `PROJECT_SPEC.md`（整合檢查後已修 C0→其餘；自動化 33/33 + 9/9）
- [x] 2026-11-24 整合檢查跟進：H1–H3、M1–M9（見上方進度註記）
- [x] 2026-12-21 教授意見：家人緊急聯絡、錄音轉換文字、長者取消求助單；示範流程見 `docs/PROFESSOR_WALKTHROUGH.md`
- [x] 2026-12-21 示範檢查修復：義工 feed 還原見面地點（`018`）、文字稿即時顯示、管理員錄音路徑

---

## 進度摘要

| 階段 | 名稱 | 狀態 |
|------|------|------|
| 0 | 專案規格與文件起步 | 已完成 |
| 1 | Monorepo 骨架與共用套件 | 已完成 |
| 2 | 長者 Web App | 已完成（含 PWA；部署前再驗實機） |
| 3 | 義工網站 | 已完成（接單／地圖／完成／紀錄／證書） |
| 4 | 管理員網站 | 已完成（含排行榜結算與 Top 3 證書） |
| 5 | 獎勵系統、共用後端與即時功能 | 已完成（共用日誌工具與本機 fallback 已補上） |
| 6 | 測試、各自部署與畢業專題收尾 | 進行中（部署指南已備；欠你在 Vercel 實際 Deploy） |
