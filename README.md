# ClassFlow｜個人教練排課與財務管理

為私人老師及教練打造的繁體中文雲端工作空間，V2 以場地、付款人、排課、收款與財務報表為主。這個 `classflow/` 子專案獨立於原有交易儀表板。

**V2 已升級既有 Supabase 專案並保留原網址與全部舊資料。正式網站：https://classflow-coach.a0978222655.chatgpt.site 。可直接使用 ClassFlow 帳號登入，不需要 GPT 帳號。**

## 安裝與啟動

使用 Node.js 22.9 以上（已在 Node.js 24 驗證）。在本專案目錄執行：

```powershell
cd C:\Users\admin\Desktop\Trading-Dashboard\market-pulse\classflow
npm.cmd ci
Copy-Item .env.example .env.local
```

填好 `.env.local`，完成資料庫設定，再啟動：

```powershell
npm.cmd run dev
```

開啟 <http://127.0.0.1:3100>。Windows 使用 `npm.cmd`，可避免 PowerShell 的 `npm.ps1` 執行原則限制。也可雙擊本目錄的 `啟動ClassFlow.cmd`，前提是已安裝套件。

## Supabase 設定

1. 在 [Supabase](https://supabase.com/dashboard) 建立自己的 PostgreSQL 專案，記下 Project URL 與 **publishable key**（舊專案亦可使用 anon 公開金鑰）。
2. 到 SQL Editor，新建查詢，依序執行 [V1 Migration](supabase/migrations/202611230001_classflow.sql) 及本目錄後續三份 V2 Migration。這是新資料庫的一次性遷移，內含 `BEGIN / COMMIT`；遇到錯誤應先回滾，不要跳過失敗語句繼續。
3. 到 Authentication 啟用 Email provider 與確認信箱。建議設定至少 10 字元的密碼限制，正式環境接上自己的 SMTP 寄信服務。
4. 在 Authentication 的 URL Configuration 設定 Site URL，並將本機與正式網址加入 Redirect URLs：

   ```text
   http://127.0.0.1:3100/
   http://127.0.0.1:3100/?reset=1
   https://你的正式網域/
   https://你的正式網域/?reset=1
   ```

5. 在 `.env.local` 設定以下兩個值：

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://你的專案.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=你的公開金鑰
   ```

6. 重啟開發服務；正式版須重新建置。註冊、驗證 Email、登入，填寫姓名後即可使用。第一次使用時沒有內建學生、課程或財務假資料。

`NEXT_PUBLIC_*` 會進入瀏覽器程式，僅能放公開 URL 與公開金鑰。**不得放入 service_role、secret key、資料庫密碼或使用者密碼。** `.env.local` 已被 Git 忽略。

V2 Migration 已將 21 個帳號隔離的資料表加入 Supabase Realtime publication；前端使用逐表、逐帳號訂閱。Realtime 中斷時，切回視窗、網路恢復、手動重新整理及每分鐘輪詢仍會重新讀取雲端資料。修改資料一律經由真實 Supabase API；localStorage 只由 Supabase SDK 儲存登入狀態。

## RLS 與私人檔案

V1 建立 18 個業務表，V2 增加三個自訂分類表與操作請求表；所有業務資料皆有帳號歸屬及 RLS。`profiles` 以帳號 ID 隔離，其餘資料以 `user_id = auth.uid()` 隔離。

- 關聯使用 `(id, user_id)` 複合外鍵，避免把自己的課程連到其他帳號的學生、付款人或場地。
- 一般聯絡資料允許本人新增與修改；金融資料只允許讀取，寫入需呼叫具身分檢查的 RPC。
- 私人 helper 位於 `private` schema，未授權瀏覽器呼叫。公開 RPC 僅授權 `authenticated`，並在伺服端重新驗證使用者。
- 無業務資料的永久刪除權限。學生、付款人、單位與場地使用封存；收款、帳單與支出使用作廢；退款另外保留紀錄。
- Migration 建立 `classflow-private` **私人** bucket，接受 PNG/JPEG/WebP，最大 5 MB。只允許本人在 `使用者UUID/qr/檔名` 或 `使用者UUID/proof/檔名` 路徑下存取圖片。
- 圖片採不可覆寫設計，替換時建立新路徑，以保留歷史帳單 QR。瀏覽透過 5 分鐘 signed URL，沒有公開網址或圖片刪除權限。管理者日後可針對未被引用的檔案安排保留政策；不要直接刪除被舊帳單引用的圖片。

上傳付款證明不會自動認定收款；登記收款前需要老師確認款項已實際入帳。下載並傳送帳單 PNG 後，持有圖片的人能看見該帳單與付款資訊，這是使用者主動分享的輸出。

## 財務口徑

所有金額以新台幣「分」的 `bigint` 儲存，例如 800 元為 `80000`；單筆金額上限為 10 億元。前端字串解析及乘除使用 BigInt，資料庫使用精確 numeric 運算後四捨五入到分。抽成以萬分比儲存（20% = 2000）。

| 指標           | 計算方式                                                         |
| -------------- | ---------------------------------------------------------------- |
| 對外總收費     | 單堂固定價、單價 × 人數，或鐘點費 × 分鐘 / 60                    |
| 老師應收       | 自收時為對外總額；工作室代收時為總額減抽成                       |
| 已完成課程應收 | 依課程完成日期，另包含取消當日產生的取消費                       |
| 實際收款       | 依付款日加總有效收款，每筆只計一次，再扣期間退款                 |
| 尚未收款       | 截至結束日期已產生的應收減已分配收款，包含以前期間未結清款項     |
| 預收款         | 已分配給未完成課程的款項，加上未分配付款餘額                     |
| 支出           | 依成本發生日加總有效支出；場租、抽成與其他課程成本完成後自動記錄 |
| 現金收支淨額   | 實際收款減期間支出                                               |

自收 2,000 元、抽成 20%：老師應收 2,000，現金成本 400，扣成本後 1,600。若工作室代收：老師應收 1,600，該筆 400 抽成不再重複列成支出。固定鐘點費不會因為學生人數增加而重複計算。

每堂課有一個主要付款人及應收項目，可有多名學生。團體課可以採手動人數，或按「實際出席且計費」名單計價；單位統一付款時使用單位鐘點費。學生頁的團體課統計顯示整堂課金額，不是把每位學生各自算一筆收入。

收款可分配多堂課，未分配部分保留為預收款，可稍後再分配而不新增收入。退款指定課程分配或未分配預收款，保留原始付款。輸入錯誤則作廢並重建正確紀錄；已有退款的付款須繼續採退款方式處理，不能再作廢。作廢視為更正原始錯誤，不代表當天發生退款。

金融及排課 RPC 以每帳號 advisory lock 保護跨表交易；重複排課、收款、帳單及退款使用固定請求 UUID 防止重試重複建立。課程版本欄位防止舊畫面覆蓋新修改。`get_workspace` 在同一個 PostgreSQL 查詢快照讀取所有帳目，避免跨表混合更新前後的狀態。

已開有效帳單的課程金額、付款人、名稱及日期受到保護，修改前需先作廢帳單。銀行資訊、老師／付款人名稱、課程內容及金額存成帳單快照；更新預設價格不影響歷史課程。帳單顯示目前分配的已收款，下載前可重新產生圖片。

## 日常操作

1. 在「場地與付款人」建立場地，設定分類、顏色、價格、付款人、合作單位及結算規則。不指定付款人時自動使用同名付款人，避免重複輸入。
2. 新增課程，選日期、時間、場地、墊上／器械、課程類型、計費與價格。場地會帶入預設值；付款人、逐堂顏色與舊名單在更多設定。
3. 已實際收到款項時選「已收款」，填實收日期並勾選確認。課程與收款在同一交易儲存，不需要再到收款頁重複登記。標記完成不會再次增加收入。
4. 預付、當日付款與月結會依規則帶入期限與站內提醒日期。月結按付款人及授課月份彙整，可看明細、建立帳單與一次登記整月收款。
5. 日曆保留月／週／日與手機課表。月視圖按該月實際週數顯示、每列等高、外框固定；超過空間的課程由「顯示更多」開啟。
6. 上完課再標記完成。取消或調低已收款課程時先處理退款，原始收款、退款、課程與帳單快照都保留。
7. 「設定」可管理銀行／私人 QR Code、課程類型、場地分類及支出類別。分類支援新增、改名、停用與排序，已使用的歷史分類保留。
8. 「財務報表」按週、月、上月、季、年或自訂區間，顯示已收款、期限內未收款及雜物支出；提供收支趨勢、收入分布、CSV 與 PNG 匯出。

課程尚未開始也能預收。從課程點「登記收款」，若未指定付款人，可直接選擇既有付款人或新增個人／家長／單位，再繼續登記；合作單位和付款人為不同欄位，必須確認實際付款對象。新付款人與課程關聯分步儲存，關聯失敗時不會寫入收款。

「款項來源」可選新增實收或使用既有未分配預收款。例：實際收 3,200 元，分配本堂 800 元，剩餘 2,400 元保留；也可按「全部保留為預收款，稍後分配」。既有預收款的分配只更新分配紀錄，不新增付款。未完成課程仍維持未完成；V2 主報表在實際收款日計入現金，原認列／預收欄位僅作相容計算。收款與分配均讀取雲端結果確認，結果不明時提供只讀的「重新確認」。

## 專案結構與技術

```text
src/app/                 Next.js App Router；登入頁及七個業務頁面
src/components/          共用 UI、驗證、各業務表單、行事曆與圖表
src/lib/                 型別、金額、日期、報表、Supabase、私人圖片、PNG
supabase/migrations/     資料表、索引、RLS、交易 RPC、Storage policies
tests/                   財務單元測試與真實 PostgreSQL Migration/RLS 測試
tests/browser/           隔離的瀏覽器測試資料及桌面／手機測試
.openai/hosting.json     獨立 Sites 專案識別及 out/ 靜態部署設定
```

採用 Next.js、React、TypeScript、Tailwind CSS、Supabase Auth/PostgreSQL/Storage、FullCalendar + Luxon、Recharts、date-fns、React Hook Form 與 Zod。UI 使用可重用元件及原生 dialog（焦點圈限、Escape 關閉），沒有引入 shadcn 產生器。網站以 Next.js 靜態匯出搭配 Supabase 伺服端 RPC，方便部署至 Sites 或一般靜態主機，雲端權限不依靠前端路由保護。

## 驗證

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:browser
```

單元與資料庫測試使用 PGlite（實際 PostgreSQL 引擎），執行同一份 Migration，並以不同 database role 及 JWT subject 測試 RLS、跨帳號複合外鍵、私人圖片 policy、交易回滾、部分付款、退款、抽成、帳單快照與重複排課。Auth/Storage 的平台表結構在測試中最小化模擬；這不等同真實 Supabase 服務已驗收。

瀏覽器測試透過已安裝的 Microsoft Edge 執行，包含桌面、390px 手機與 768／1024／1366px 平板、主要頁面、表單、課程與收款 API 請求、中文及 QR PNG 產生／下載。驗證課程完成前後視窗和按鈕不位移、重新載入後仍保留狀態、未結束課程說明、後端錯誤可見、版本衝突後重試、回應遺失與讀取失敗不重複送出。使用攔截的 Supabase 測試回應，**測試 fixture 不會匯入正式應用程式或正式建置**。其他電腦可先安裝 Playwright Chromium，並設定 `CLASSFLOW_BROWSER_CHANNEL=chromium`。截圖與下載樣本存於被忽略的 `.qa/`。

真實雲端測試另行執行，先在 `.env.local` 設定兩組**可拋棄且完成信箱驗證**的測試帳號：

```dotenv
CLASSFLOW_TEST_EMAIL_A=
CLASSFLOW_TEST_PASSWORD_A=
CLASSFLOW_TEST_EMAIL_B=
CLASSFLOW_TEST_PASSWORD_B=
```

```powershell
npm.cmd run test:cloud
```

尚未準備測試帳號時，可先執行以下真實雲端唯讀檢查，以及正式建置產物的登入畫面檢查：

```powershell
npm.cmd run cloud:preflight
npm.cmd run build
npm.cmd run test:cloud:browser
```

`cloud:preflight` 驗證公開金鑰、Email 註冊與確認設定、22 個資料表存在且拒絕匿名讀取，以及工作空間 RPC 拒絕匿名呼叫。`test:cloud:browser` 使用真實 Supabase Auth，檢查桌面登入及手機註冊畫面；僅送出一筆不存在的測試帳號登入，不建立帳號或發送驗證信。兩者都不能取代已登入 A／B 帳號的資料隔離、收款與私人圖片驗收。

未提供設定時，此測試明確標為 skipped。測試只使用公開金鑰登入，驗證不同 session 同步、A/B 資料隔離、越權操作及私人圖片 signed URL；產生的合成測試學生會封存，測試圖片留在私人 bucket，不使用真實個資。正式啟用前仍需實際確認註冊驗證信、忘記密碼信與兩台裝置操作。

## 正式部署

先完成資料庫 Migration、Auth redirect、SMTP 與環境變數，再執行全部檢查。

```powershell
npm.cmd ci
npm.cmd run build
```

產物位於 `out/`。可將整個 `out/` 放到支援目錄 `index.html` 的 HTTPS 靜態主機。Supabase 是獨立雲端服務；不需也不應將資料庫密鑰放在靜態主機。

使用 Vercel 時，以 `classflow` 為專案 Root Directory、Next.js framework，在建置環境填入兩個 `NEXT_PUBLIC_*` 變數並重新部署。使用 Sites 時保留本專案的 `.openai/hosting.json` 專案 ID，推送確切來源版本，從同版本建置並打包 `out/`，儲存版本後再部署。

**這兩個環境變數是建置時設定。修改它們之後必須重建，單純修改靜態網站的 runtime 變數不會生效。** 尚未設定 Supabase 的部署只能顯示設定提示。

生產資料請配合 Supabase 提供的備份與還原機制管理；CSV 方便人工核對，不能取代完整資料庫及私人圖片備份。離線時禁止寫入，不會在裝置建立待同步的業務資料。

## 第一版以外

預付堂數方案、交通時間與成本最佳化、離線業務資料寫入、SaaS 訂閱、多教練團隊、信用卡付款、銀行自動對帳及 LINE 自動發送尚未實作，符合本版需求的排除範圍。

## 手機 App（PWA）

正式網址為 <https://classflow-coach.a0978222655.chatgpt.site>。依使用者要求已改為公開入口，開啟網站無須 GPT 帳號；業務資料仍須使用 ClassFlow 的 Email 與密碼登入，由 Supabase RLS 保護。

平板 761–1366px 採固定導覽欄及每週課表，觸控操作至少 44–48px；手機保留底部導覽。課程視窗採固定外框，內容獨立捲動、操作固定底部，背景更新保留目前表單及課表位置。完成／取消會在重新讀取雲端並核對狀態後顯示成功；讀取失敗時使用「重新確認」只查詢結果，不會重複送出。尚未到預定結束時間的課程會顯示原因；已上完但時間填錯時，請先編輯修正實際日期時間。

行事曆使用固定高度外框（手機 480px、平板直向 680px／橫向 560px、桌面 740px），月曆固定六週並限制每格可見課程列數，其餘可展開查看。課程數量與空白週不會撐高或縮小外框。手機課表支援原生垂直滑動，捲至邊界後可接續頁面；開啟課程視窗會凍結背景並保留頁寬與原捲動位置，內容區獨立滑動，關閉後還原。觸控測試透過 Chromium 手機模式的原生 touchStart／touchMove／touchEnd，不能取代實體 iOS Safari 驗收。

- iPhone／iPad：以 Safari 開啟網址，選「分享 → 加入主畫面」。若出現「以網頁 App 開啟」選項，請啟用後加入。
- Android：以 Chrome 開啟網址，選「安裝應用程式」或「加入主畫面」；支援的瀏覽器也可直接點網站上的「安裝 ClassFlow」。
- 桌面版：Chrome／Edge 可使用網址列的安裝圖示。登入頁與個人設定均提供安裝入口，已進入獨立視窗時會收起安裝按鈕。

包含 `manifest.webmanifest`、192／512 PNG、maskable 圖示、Apple 180 PNG、獨立視窗、螢幕安全區與離線連線頁。圖示沿用既有 `public/icon.svg`，可執行 `npm.cmd run icons:generate` 重新產生。

Service Worker **只快取公開圖示與不含使用者資料的離線頁**。頁面文件、Supabase API、收款、學生資料、付款證明與私人 QR 不進入離線快取。網路中斷時不會排隊送出寫入，需恢復連線後重試；這不是可離線編輯業務資料的 App。

```powershell
npm.cmd run build
npm.cmd run test:cloud:browser
npm.cmd run test:public:browser
```

前者在本機正式產物檢查 manifest、圖示、安裝指引、安裝事件與離線策略；後者用全新瀏覽器環境驗證公開網址無 GPT 登入限制，以及正式主機的 PWA／離線行為。桌面瀏覽器模擬不等於實體 iPhone／Android 的系統安裝已驗收，手機加入主畫面仍需實機確認。此版本不需要 App Store／Google Play 上架。

## V2 交付與相容性紀錄（2026-12-09）

### 完成項目

- 六個主導覽：總覽、課程日曆、場地與付款人、收款與帳單、財務報表、設定；舊學生紀錄移到設定內。
- 平板直橫向固定導覽、較大表單、三項首頁指標；保留手機觸控捲動、dialog 固定外框與關閉後原捲動位置。
- 月曆五／六週依實際月份；格線、日期、今日及課程文字提高對比。場地預設色及逐堂覆寫，未覆寫課程隨場地改色。
- 場地自動補同名付款人、預設費用及結算規則。新課程僅按堂／人數／鐘點費；舊「單位鐘點費」保留原價與運算。
- 單堂／重複／未來系列排課與已收款同一交易；收款、既有預收分配皆有請求重試保護。
- 月結十堂 × 500 可彙整為一筆 5,000 收款、十筆分配與十項帳單；跨年、二月及 31 日期限自動取月底。
- 已收或免收不顯示催收。首頁提供即將到期、今日、逾期與月結站內提醒；這是開啟 App 時的提醒，沒有背景推播。
- 收款頁三項累積金額與五個頁籤。修正作廢付款保留舊分配時出現負預收餘額的根因。
- 報表已收款按付款日扣期間退款；未收款按到期日及期間結束日的分配狀態；支出按發生日，作廢與歷史時點皆有處理。
- 登入錯誤分類、連線檢查、重新連線。同步失敗保留最後資料；未同步時阻擋寫入。儲存結果確認會比對版本與實際欄位，不能把同名舊課程誤判成成功。

### Migration 與舊資料

只在原專案 `kspooydguwrwywtxkegx` 套用下列增量升級，沒有執行 V1 初始化、重設或重建帳號：

| 本地檔案                                                | 雲端 Migration 版本 | 內容                                                       |
| ------------------------------------------------------- | ------------------- | ---------------------------------------------------------- |
| `20261208162920_classflow_v2_compatible_settlement.sql` | `20261208165822`    | 分類、期限、顏色、操作紀錄、原子排課／收款、場地預設付款人 |
| `20261208170036_classflow_v2_realtime_sync.sql`         | `20261209090711`    | 21 表 Realtime publication 與前端逐帳號訂閱                |
| `20261209091005_classflow_v2_future_payment_guard.sql`  | `20261209091223`    | 依實際修改的系列課程檢查已收／未收狀態                     |

雲端管理工具以執行時間記錄 migration 版本，名稱與檔案對應如上。現有 V1 是先前 SQL Editor 手動建立，不能直接對此專案執行含 V1 的 `db push`；後續使用 CLI 前須先對齊既有 migration history，避免重跑初始化。

升級前後對 auth.users 及 18 個原資料表比對筆數與原欄位內容雜湊：**19 組全部一致**。保留 2 個帳號、8 堂課、4 筆收款、4 筆分配、1 張帳單、2 個帳單項目、103 筆歷史異動及其他資料。僅新增每位老師的預設分類；沒有回填或改寫舊價格、付款、帳單、學生關係。

舊課程新增的分類／顏色／結算／期限欄位保持 NULL。NULL 顏色沿用場地；沒有期限時，畫面以原應收認列日、否則授課日期顯示，不能推測歷史月結約定。老師可在編輯課程時補正期限。場地預設價格只影響後續排課；既有價格與帳單快照不被場地改價覆寫。

### 修改檔案

| 範圍       | 檔案                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 外觀與導覽 | `src/app/globals.css`、`src/app/layout.tsx`、`src/components/shell.tsx`                                                                       |
| 登入與同步 | `auth.tsx`、`provider.tsx`、`src/lib/supabase.ts`                                                                                             |
| 排課與課程 | `calendar.tsx`、`lesson-form.tsx`、`lesson-detail.tsx`                                                                                        |
| 場地與分類 | `entities.tsx`、新增 `place-editor.tsx`、`settlement-fields.tsx`、`catalog-settings.tsx`、`settings.tsx`                                      |
| 收款與帳單 | `payments.tsx`、`payment-form.tsx`、`invoices.tsx`、新增 `monthly-collection.tsx`                                                             |
| 首頁與報表 | `dashboard.tsx`、`reports.tsx`、`charts.tsx`、新增 `src/lib/report-image.ts`                                                                  |
| 共用計算   | `src/lib/types.ts`、`dates.ts`、`finance.ts`、新增 `settlement.ts`、`colors.ts`                                                               |
| 驗證與文件 | 新增 `tests/v2-database.test.ts`、`tests/v2-logic.test.ts`；更新 browser／public 測試、`scripts/cloud-preflight.mjs`、`.gitignore`、本 README |

未列目錄的元件位於 `src/components/`，共用檔案位於 `src/lib/`。測試截圖、下載的 CSV／PNG 及部署識別碼存於忽略的 `.qa/` 或父目錄 `.qa/classflow/`，不放入業務資料或公開網站。

### 驗證範圍與人工確認

- 本地 38 項財務／PostgreSQL 測試：包含預收 500（1/15 收款、1/20 授課）、完成不重複實收、十堂月結 5,000、鐘點 600 × 1.5＝900、人數 200 × 8＝1,600、退款取消、月底、系列改期、RLS 與重試。
- 真實 Supabase 以 authenticated 角色、兩個 JWT subject 在同一交易測試預收、重放、完成、退款取消、十堂帳單及單筆整月收款、跨帳號 RLS。**全部測試寫入已 ROLLBACK**，再次確認舊資料雜湊一致。這驗證伺服器權限與交易，不代表兩台已登入實體裝置的完整流程。
- 瀏覽器回歸涵蓋新版平板／手機版面、月曆固定尺寸、觸控捲動、預收、月結、分類管理、計費預覽、CSV／PNG、同步失敗與儲存錯誤。
- 實體 iPhone／iPad／Android 主畫面安裝、Safari 手勢、原使用者密碼登入、重設密碼信送達、兩台實體裝置的即時通知仍須使用者確認；沒有代設密碼或要求重新註冊。
- 原 Auth 帳號仍在、已驗證且未被封鎖，Supabase 專案健康運作。自動檢查曾回報不應公開的 `rls_auto_enable()` 已撤銷匿名及一般使用者執行權。交易 RPC 刻意只供登入者使用並檢查帳號；安全檢查列出的 authenticated SECURITY DEFINER 呼叫屬此設計。外洩密碼保護仍依 Supabase 帳號方案／後台設定，沒有變更原驗證方式。
- 正式資料庫三份升級已執行，使用者不需重跑 SQL。前端修改需要重新部署；本次使用原 Sites 專案發佈，保留既有公開網址、Auth redirect 及 PWA。

### Netlify 自動部署

部署來源為 GitHub `main` 分支，建置指令 `npm run build`，靜態發布目錄 `out`，Node.js 22。於 Netlify 設定 `NEXT_PUBLIC_SUPABASE_URL` 與 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`，變更環境變數後須重新建置。沿用原 Supabase 專案，並將新站的登入及密碼重設轉址加入 Auth Redirect URLs；原站設定先保留。部署完成後請驗證登入、歷史資料及課程收款操作。
