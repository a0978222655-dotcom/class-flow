# ClassFlow｜個人教練排課與財務管理

為獨立老師及教練打造的繁體中文雲端工作空間，涵蓋排課、學生、場地、合作單位、付款人、收款、帳單圖片與財務報表。這個 `classflow/` 子專案獨立於原有交易儀表板。

**目前程式與資料庫遷移已建立。沒有填入真實 Supabase 設定時，畫面會停在設定提示，不會建立示範帳目，也不能註冊或操作業務資料。雲端驗收須在完成以下設定後執行。**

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
2. 到 SQL Editor，新建查詢，完整執行 [Migration](supabase/migrations/202611230001_classflow.sql)。這是新資料庫的一次性遷移，內含 `BEGIN / COMMIT`；遇到錯誤應先回滾，不要跳過失敗語句繼續。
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

可選：在 Supabase Realtime publication 啟用本專案資料表，以縮短另一台裝置的更新延遲。未啟用時，切回視窗、網路恢復、手動重新整理及每分鐘輪詢仍會重新讀取雲端資料。修改資料一律經由真實 Supabase API；localStorage 只由 Supabase SDK 儲存登入狀態。

## RLS 與私人檔案

Migration 建立 18 個業務表，所有業務資料皆有帳號歸屬及 RLS。`profiles` 以帳號 ID 隔離，其餘資料以 `user_id = auth.uid()` 隔離。

- 關聯使用 `(id, user_id)` 複合外鍵，避免把自己的課程連到其他帳號的學生、付款人或場地。
- 一般聯絡資料允許本人新增與修改；金融資料只允許讀取，寫入需呼叫具身分檢查的 RPC。
- 私人 helper 位於 `private` schema，未授權瀏覽器呼叫。公開 RPC 僅授權 `authenticated`，並在伺服端重新驗證使用者。
- 無業務資料的永久刪除權限。學生、付款人、單位與場地使用封存；收款、帳單與支出使用作廢；退款另外保留紀錄。
- Migration 建立 `classflow-private` **私人** bucket，接受 PNG/JPEG/WebP，最大 5 MB。只允許本人在 `使用者UUID/qr/檔名` 或 `使用者UUID/proof/檔名` 路徑下存取圖片。
- 圖片採不可覆寫設計，替換時建立新路徑，以保留歷史帳單 QR。瀏覽透過 5 分鐘 signed URL，沒有公開網址或圖片刪除權限。管理者日後可針對未被引用的檔案安排保留政策；不要直接刪除被舊帳單引用的圖片。

上傳付款證明不會自動認定收款；登記收款前需要老師確認款項已實際入帳。下載並傳送帳單 PNG 後，持有圖片的人能看見該帳單與付款資訊，這是使用者主動分享的輸出。

## 財務口徑

所有金額以新台幣「分」的 `bigint` 儲存，例如 800 元為 `80000`；單筆金額上限為 10 億元。前端字串解析及乘除使用 BigInt，資料庫使用精確 numeric 運算後四捨五入到分。抽成以萬分比儲存（20% = 2000）。

| 指標 | 計算方式 |
| --- | --- |
| 對外總收費 | 單堂固定價、單價 × 人數，或鐘點費 × 分鐘 / 60 |
| 老師應收 | 自收時為對外總額；工作室代收時為總額減抽成 |
| 已完成課程應收 | 依課程完成日期，另包含取消當日產生的取消費 |
| 實際收款 | 依付款日加總有效收款，每筆只計一次，再扣期間退款 |
| 尚未收款 | 截至結束日期已產生的應收減已分配收款，包含以前期間未結清款項 |
| 預收款 | 已分配給未完成課程的款項，加上未分配付款餘額 |
| 支出 | 依成本發生日加總有效支出；場租、抽成與其他課程成本完成後自動記錄 |
| 現金收支淨額 | 實際收款減期間支出 |

自收 2,000 元、抽成 20%：老師應收 2,000，現金成本 400，扣成本後 1,600。若工作室代收：老師應收 1,600，該筆 400 抽成不再重複列成支出。固定鐘點費不會因為學生人數增加而重複計算。

每堂課有一個主要付款人及應收項目，可有多名學生。團體課可以採手動人數，或按「實際出席且計費」名單計價；單位統一付款時使用單位鐘點費。學生頁的團體課統計顯示整堂課金額，不是把每位學生各自算一筆收入。

收款可分配多堂課，未分配部分保留為預收款，可稍後再分配而不新增收入。退款指定課程分配或未分配預收款，保留原始付款。輸入錯誤則作廢並重建正確紀錄；已有退款的付款須繼續採退款方式處理，不能再作廢。作廢視為更正原始錯誤，不代表當天發生退款。

金融及排課 RPC 以每帳號 advisory lock 保護跨表交易；重複排課、收款、帳單及退款使用固定請求 UUID 防止重試重複建立。課程版本欄位防止舊畫面覆蓋新修改。`get_workspace` 在同一個 PostgreSQL 查詢快照讀取所有帳目，避免跨表混合更新前後的狀態。

已開有效帳單的課程金額、付款人、名稱及日期受到保護，修改前需先作廢帳單。銀行資訊、老師／付款人名稱、課程內容及金額存成帳單快照；更新預設價格不影響歷史課程。帳單顯示目前分配的已收款，下載前可重新產生圖片。

## 日常操作

1. 在「學生與客戶 → 付款人」先建立家長或付款單位；可將學生關聯多位付款人。
2. 建立場地與合作單位，設定預設價格、場租、抽成及付款人。
3. 新增課程，選擇一位或多位學生，或只填合作單位／臨時對象。選場地會帶入預設值，仍可逐堂修改。
4. 固定排課勾選星期及結束日，最多一年。重疊時可調整，或明確勾選仍要安排。編輯與取消可選單堂或未來系列；已完成課程不會批次被改動。
5. 上完課再標記完成，財務報表計入該堂應收與自動成本。取消保留紀錄，也可先在編輯中填寫取消費。
6. 確認款項後登記收款，分配到各課程。若收到的錢尚無對應課程，先存成預收款。
7. 在個人設定新增銀行及上傳 QR Code。開立單堂、月結或自訂日期帳單，預覽並儲存，再下載 PNG。長帳單每 35 堂分成一張圖片，避免手機無法處理過大的 Canvas。
8. 財務報表可切換日期、場地、支出明細及 CSV 匯出。CSV 包含 UTF-8 BOM 與公式注入防護，可直接以 Excel 開啟。收款匯出保留單筆原始付款總額；退款單獨匯出以利核對。

課程尚未開始也能預收。從課程點「登記收款」，若未指定付款人，可直接選擇既有付款人或新增個人／家長／單位，再繼續登記；合作單位和付款人為不同欄位，必須確認實際付款對象。新付款人與課程關聯分步儲存，關聯失敗時不會寫入收款。

「款項來源」可選新增實收或使用既有未分配預收款。例：實際收 3,200 元，分配本堂 800 元，剩餘 2,400 元保留；也可按「全部保留為預收款，稍後分配」。既有預收款的分配只更新分配紀錄，不新增付款。未完成課程仍維持未完成，報表分別顯示實收與預收，不提前認列已完成課程收入。收款與分配均讀取雲端結果確認，結果不明時提供只讀的「重新確認」。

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

`cloud:preflight` 驗證公開金鑰、Email 註冊與確認設定、18 個業務資料表存在且拒絕匿名讀取，以及工作空間 RPC 拒絕匿名呼叫。`test:cloud:browser` 使用真實 Supabase Auth，檢查桌面登入及手機註冊畫面；僅送出一筆不存在的測試帳號登入，不建立帳號或發送驗證信。兩者都不能取代已登入 A／B 帳號的資料隔離、收款與私人圖片驗收。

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
