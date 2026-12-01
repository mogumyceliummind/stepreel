# D-0018 GitHub Pages 用 GitHub Actions 部署 `dist/`

| | |
|---|---|
| 狀態 | 有效 |
| 日期 | 2026-12-01 |
| 決定者 | Visy(要用 Actions 在 `main` 更新時建置並發布 `dist/`,含 `step-reel.js`);細節 Claude 擬定,有異議可改 |
| 範圍 | 部署 |
| 相關 | 實作 D-0008 第 6 點;D-0013 第 4 點(頁面)、D-0015 第 6 點(`step-reel.js`) |

## 決定

1. **`main` 每次更新就部署。** `.github/workflows/pages.yml`:`npm ci` → `npm run check`(型別檢查加兩段建置)→ 確認 `dist/index.html`、`dist/step-reel.js` 存在 → 發布整個 `dist/`。也可以在 Actions 頁手動執行。
2. **Pages 的來源用「GitHub Actions」**,不用 `gh-pages` 分支;建置產物不進 git(`.gitignore` 已排除 `dist/`)。
3. **正式網址** `https://mogumyceliummind.github.io/stepreel/`:首頁是錄製頁,另有 `m1.html`、`player.html`、`step-reel.js`。`vite.config.ts` 的 `base: './'` 讓子路徑能載入,不必為部署改設定。
4. **官方 action 釘在 commit SHA**(註解寫對應版本),權限只給 `contents: read`、`pages: write`、`id-token: write`;checkout 不保留憑證。部署同時只跑一個,不取消進行中的。
5. **CI 的 Node 用 26**(目前的 LTS「Lithium」,與本機開發相同;2026-12-01 查 nodejs.org 版本清單確認)。
6. **`step-reel.js` 在 Pages 上沒有版本號,隨 `main` 更新。** 放播放元件的網站建議複製一份到自己的網站;直接引用 Pages 上的檔案會跟著改版。

## 理由

- **Actions 而不是 `gh-pages` 分支:** 不必把建置產物 commit 進 repo,也不必給 workflow 寫入 repo 的權限;這是 GitHub 目前建議的做法。
- **跑 `check` 而不只是 `build`:** `build` 不做型別檢查(Vite 只轉譯);部署前擋住型別錯誤,成本只多幾秒。
- **檢查兩個檔案:** 播放元件是第二段建置(`vite.player.config.ts`,不清空 `dist/`),若哪天建置指令被改掉,部署出去會少掉 `step-reel.js` 而不會報錯。
- **釘 SHA:** repo 是公開的,tag 可以被移動;釘 SHA 部署內容才確定。代價是升級要手動改 SHA。
- **不版本化 `step-reel.js`:** 目前只有一個使用者,版本化(例如 `step-reel@1.js` 或 GitHub Release)先不做;複製一份就不受改版影響。

## 誰決定了哪一部分

- **Visy 決定:** 第 1 點(`main` 更新時建置並發布 `dist/`,含 `step-reel.js`)
- **Claude 擬定、尚未有人逐項確認(有異議可改):** 第 2 ~ 6 點,以及第 1 點的手動執行與檔案檢查

## 否決的方案

| # | 方案 | 否決原因 | 重啟條件 |
|---|---|---|---|
| R-024 | 建置產物推到 `gh-pages` 分支部署 | 產物進 git 歷史;workflow 要有寫入 repo 的權限 | 需要保留每一版建置產物、或要用 Actions 以外的方式發布時 |

(同步在 `DECISIONS.md` 否決清單加一行。)

## 驗證

| 項目 | 方式 | 結果 | 日期 / 誰 |
|---|---|---|---|
| 建置產物在子路徑能載入 | 本機 `npm ci`、`npm run check`,`vite preview --base /stepreel/` 開三頁、動態載入 `step-reel.js` | 三頁與 `step-reel.js` 都是 200,`<step-reel>` 註冊成功,沒有 console 錯誤、沒有失敗的請求 | 2026-12-01 / Claude |
| Node 26 是 LTS | nodejs.org `dist/index.json` 的 `lts` 欄 | v26.x 標為 Lithium | 2026-12-01 / Claude |
| action 版本與輸入 | `gh api` 查各 action 最新 release、tag 對應的 commit 與 `action.yml` | 版本與輸入名稱相符 | 2026-12-01 / Claude |

**尚未驗證:** workflow 在 GitHub 上實際執行與部署;正式網址開錄製頁並真實錄影(`getDisplayMedia` 需要 HTTPS,Pages 有);其他網站跨網域載入 `step-reel.js`(module script 需要 CORS)。

## 已知限制與取捨

- GitHub Pages 不能設定回應標頭(例如 COOP / COEP);目前的程式不需要。
- 升級 action 要手動更新 SHA。

## 更動紀錄

只記會改變內容的更動(更正、補充、被取代),不記錯字修正。
