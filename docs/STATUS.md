# STATUS — 現況

最後更新:2026-12-25(Visy,播放器循環播放開關,PR #待補)

只記「現在的狀態」。為什麼這樣決定見 `DECISIONS.md`;過程見 git 歷史與 PR。
**更新方式是改寫,不是往下追加。** 已驗收的項目從 §2 移除,留在 §1 的一行摘要即可。

階段用詞固定:`已實作` → `已 commit` → `已 push` → `已合併` → `已部署` → `已驗收`

## 1. 元件狀態

| 元件 | 狀態 | 目前版本 | 一句話現況 |
|---|---|---|---|
| 協作文件、審查員、skill | 已合併 | `main` | D-0001 ~ D-0006 Visy 2026-12-01 確認採用(編輯後 lint hook 不做,R-025);負責人與 `main` 保護見 D-0019;ruleset 已建立,2026-12-01 依設定驗證 |
| M1 格式實測頁 | 已合併 | `main` | 選畫面、框選、錄一段(30 / 60 fps、1× / 2× 放大),同一段輸出 MP4 / WebM(VP9、AV1)/ 動態 WebP / GIF 並列大小;技術棧 D-0010。真實錄影已測整個視窗、框選、2× 三組(`docs/RESEARCH.md` §5):影片遠小於動圖,2× 錄製改善顏色與銳利度。據此定案 D-0011:套件影片用 H.264、預設 2×、60 fps |
| 錄製頁 | 已驗收 | `main` | 首頁 `index.html`(D-0013),編輯器版面:左欄設定、中央「錄製/修剪/匯出」頁籤、底部橫向步驟列(D-0021,真實錄影下的畫面待 Visy 看,`docs/PENDING.md` §1):選畫面、框選(可鎖定比例、套用常用解析度,D-0017;Visy 2026-12-01 真實螢幕實測通過)、一步錄一段(預設 2×、60 fps,超過 H.264 上限自動 1×),步驟可重錄、刪除、排序、插入、修剪頭尾,匯出匯入 zip 套件(版本 1)。Visy 2026-11-27 用 Chrome、Edge 真實錄影實測通過。未匯出的步驟自動暫存在 IndexedDB,開頁可復原或丟棄(D-0014;真實錄影後的復原待 Visy 實測,`docs/PENDING.md` §1) |
| 播放元件 | 已合併 | `main` | `<step-reel src=".../manifest.json">`(D-0015):單畫面循環播放、編號列、自動前進(屬性可覆寫)、依 `trim` 起訖播放;單獨打包成 `dist/step-reel.js`。試播頁 `player.html` 可選 zip 預覽並量測修剪精準度(量測收合,D-0021)。Chromium 已驗證沒有播過頭、跳回不閃;Edge、Safari 待實測(`docs/PENDING.md` §1) |
| 轉檔(單一 MP4、動圖) | 已合併 | `main` | 錄製頁「匯出單檔」:MP4、動態 WebP、GIF,依 trim 接成一支、可選燒編號徽章(D-0016)。Visy 的真實錄影 WebP 8.9 MB(一半尺寸 3.5 MB);和外部參考動圖比較後,Visy 2026-12-01 確認三種格式照目前做法,不加寬度上限(R-023);Edge、GIF 大小等未驗項目見 `docs/PENDING.md` §1 |
| 部署(GitHub Pages) | 已驗收 | `main` | `main` 更新時 GitHub Actions 跑 `npm run check` 並發布 `dist/`(D-0018)。正式網址 https://mogumyceliummind.github.io/stepreel/ 。2026-12-01 首次部署成功;各頁載入無錯誤、`step-reel.js` 允許跨網域;Visy 在正式網址真實錄影、匯出 zip 與單檔 WebP 都正常 |
| PWA(錄製頁可安裝) | 已合併 | `main` | 錄製頁有 manifest 與自寫的 Service Worker(D-0022):Chrome / Edge 可安裝到桌面、離線可用、新版上線後提示「重新載入」才換;`step-reel.js` 與其他頁不進快取;註冊 `.zip` 檔案關聯;幾何圖示。本機 `pages-preview` 已驗快取、離線、換版;安裝與用 App 開 zip 待 Visy 實測(`docs/PENDING.md` §1) |
| 影片播放器(雛形) | 已合併 | `main` | `watch/`:播放本機影片,可旋轉、逐格(x1 ~ x8)、存下或複製畫面、套索截圖;獨立的可安裝 App,註冊常見影片格式的檔案關聯(D-0023)。Visy 2026-12-04 實測安裝、播放平常看的影片、套索存圖與複製 OK。可標出片段匯出成教學套件(D-0024),合成影片與一段真實錄影已驗,其他影片與實際下載待 Visy 實測。離線可用(D-0025),顯示版本號、可檢查更新(D-0026),本機已驗,正式網址待 Visy 實測(`docs/PENDING.md` §1)。教學模式(D-0027)第 1 步已合併:右側設定欄、步驟卡片列、修剪時間軸、循環這一步;框選(PR 2)、放大與格率(PR 3)還沒做。控制列(D-0028):逐格格數與速度改步進器、按鈕改圖示加滑鼠停留說明、靜音鍵,速度與音量記住;可選依輸出裝置記音量(預設關閉,要麥克風權限)。觀看模式(D-0029):影片全幅、控制列疊在底部漸層上、沒有操作就收合,逐格與調速度只在角落提示,進度條滑過顯示時間;教學模式不變。循環播放開關(D-0030):播完從頭播,隨時可開關、會記住。版本 0.5.0,真實裝置待 Visy 實測。設為預設程式後檔案圖示顯示 Chrome 是 Chrome 的限制,改不了(`CONVENTIONS.md` §5) |
| 嵌入碼 | 已合併 | `main` | 錄製頁「嵌入碼」區塊(D-0020):填套件資料夾網址(記住上次填的)、可選自動前進次數,產生線上版 `step-reel.js` 加完整網址的兩行 HTML,附複製按鈕。跨 origin 載入已在本機驗證;複製按鈕與實際放在 Pages 的套件待 Visy 實測(`docs/PENDING.md` §1) |

## 2. 進行中

開始做之前先在這裡登記。別人登記的項目不動。已合併且沒有待辦的項目從這裡移除。

| 項目 | 負責人 | 分支 | 階段 | 已驗證 | 尚未驗證 | 等誰做什麼 |
|---|---|---|---|---|---|---|
| (無) | | | | | | |

### 已合併、仍在等人

在 `docs/PENDING.md` §1(不自動載入)。

## 3. 未決事項

待當面確認與未決問題在 `docs/PENDING.md` §2(不自動載入)。寫「`STATUS.md` §3」「`STATUS.md` Q-N」的引用都到那裡找。

## 4. 已知問題

| 問題 | 嚴重度 | 發現日 | 負責人 | 狀態 |
|---|---|---|---|---|

## 5. 下一步候選

1. 影片播放器教學模式 PR 2:框選(比例、自訂、解析度、套用到全部步驟)與轉檔時裁切;接著 PR 3:放大(預設 1×)與格率(D-0027 第 9 點)
2. 播放元件在 Edge、Safari 的修剪精準度實測(`docs/PENDING.md` §1);Visy 2026-12-01 決定先不處理。結果不夠準時在播放元件裡處理(`docs/SCHEMA.md` §6);套件可直接放在 Pages 上試播,順便驗證 HTTP 下的 seek
3. M1 補測(`docs/PENDING.md` §1);Visy 2026-11-27 決定先跳過
4. 回寫 Visy 另一個專案原始決策的第 7 點(那個 repo 的 PR,結論見 D-0011);Visy 2026-12-01 決定排到最後
5. 影片播放器:瀏覽器不支援的格式(D-0023);遇到不能播的影片再決定

## 6. 已定案速查

給新對話用,避免重問。只放最常被問到的十幾項;完整清單在 `DECISIONS.md`。

| 主題 | 已定案 | 決策 |
|---|---|---|
| 錄製端 | 純網頁,`getDisplayMedia` + 框選,桌機 Chrome、Edge | D-0008 |
| 影片裡的文字 | 不放;只有步驟編號 | D-0008 |
| 輸出 | 播放套件(主要)、單一 MP4、動態 WebP + GIF | D-0008 |
| 轉檔 | 全在瀏覽器,不用 ffmpeg、伺服器 | D-0008 |
| 部署 | GitHub Pages,`main` 更新時 GitHub Actions 發布 `dist/`;正式網址 https://mogumyceliummind.github.io/stepreel/ | D-0008、D-0018 |
| 技術棧 | Vite + TypeScript、不用框架;mediabunny、gifenc;動態 WebP 自己封裝 | D-0010 |
| 步驟編輯 | 重錄、刪除、排序、插入、修剪頭尾 | D-0009 |
| 保存 | 匯出的套件就是專案檔;未匯出的暫存 IndexedDB(匯出、清空、匯入後清掉,開頁問復原) | D-0009、D-0014 |
| 播放元件 | 單畫面 + 編號列,可設定自動前進 | D-0009 |
| 套件影片格式 | MP4 H.264,只存一份 | D-0011 |
| 單檔匯出 | MP4、動態 WebP、GIF,依 trim 接成一支、可選角落編號;WebP 有損 0.85 加區塊判斷 | D-0016 |
| 框選比例 | 自訂、16:9、9:16、1:1、3:2、2:3;可套用常用解析度;框內拖拉是移動 | D-0017 |
| 錄製預設 | 放大 2×(可改 1×)、格率上限 60 fps;動圖 ≤ 30 fps | D-0011 |
| 步驟清單格式 | 版本 1 已定版;網頁放解壓後的資料夾,播放元件不讀 zip | D-0012 |
| zip、錄製位元率 | zip 自己寫(寫出不壓縮、讀取支援 deflate);中間檔位元率依像素數 4 ~ 20 Mbps,套件影片用 mediabunny「高」畫質 | D-0013 |
| 頁面 | 錄製頁是首頁;M1 實測頁在 `m1.html`;試播頁在 `player.html` | D-0013、D-0015 |
| 播放元件 | `<step-reel src advance-after-loops>`;最後一步不繞回;單獨打包 `dist/step-reel.js` | D-0015 |
| 嵌入 | 錄製頁產生嵌入碼;`step-reel.js` 與套件用完整網址;不做 iframe;套件不進本 repo | D-0020 |
| 錄製頁版面 | 編輯器式:左欄跟著頁籤換的設定、中央「錄製/修剪/匯出」頁籤、底部橫向步驟列;錄製與修剪不並列 | D-0021 |
| PWA | 錄製頁與影片播放器可安裝,各有自己的 SW(D-0025);SW 自己寫(`vite.pwa.ts` 產生 `sw.js`)、離線可用、按了才換版;`step-reel.js` 不快取;`.zip` 檔案關聯 | D-0022、D-0025 |

## 7. 操作備忘

- **本機執行:** `npm install` 後 `npm run dev`,用 Chrome / Edge 開 `http://localhost:5173`(錄製頁)、`http://localhost:5173/m1.html`(M1 實測頁)、`http://localhost:5173/player.html`(試播頁);檢查用 `npm run check`
- **線上版:** https://mogumyceliummind.github.io/stepreel/ (`main` 更新後自動部署,進度看 repo 的 Actions 頁);本機模擬子路徑用 `.claude/launch.json` 的 `pages-preview`(先 `npm run build`;會註冊 Service Worker,測完要清,見 `CONVENTIONS.md` §3)
- **試播本機資料夾:** 把套件解壓到 `samples/<名稱>/`(不進 git),開 `http://localhost:5173/player.html?src=samples/<名稱>/manifest.json`。手機或 Mac 測 Safari 時用 `npm run dev -- --host`,開電腦的區網 IP
