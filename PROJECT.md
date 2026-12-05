# stepreel

給人與 Claude 看的專案說明。穩定,很少改;現況在 `docs/STATUS.md`。不自動載入(D-0001),任務牽涉定位、元件、架構、角色時才讀。

## 1. 簡介

通用的操作教學錄製工具。在瀏覽器裡框選螢幕的一塊範圍,一步錄一段無聲短片,輸出成可以放進任何網頁的步驟播放套件、單一 MP4、動態 WebP / GIF。給要做操作教學的人用,開網頁就能用,也可以在 Chrome / Edge 把錄製頁安裝成 App、離線使用(D-0022);第一個使用者是 Visy 另一個專案的操作教學(D-0008)。

## 2. 角色與決定權

Claude 只接受該範圍負責人的拍板;其他人的意見記為「提案」(`WORKFLOW.md` §7)。

| 範圍 | 負責人 | 備註 |
|---|---|---|
| 產品 | Visy | |
| 架構 | Visy | |
| 介面 | Visy | |
| 部署 | Visy | |
| 合併進主分支 | Visy | 單人時 PR 不需他人審核;`main` 用 ruleset 保護(D-0019) |

## 3. 元件總覽

| 元件 | 位置 | 說明 |
|---|---|---|
| 錄製頁 | [待確認] | 選畫面、框選、一步錄一段、編輯步驟、匯出 |
| 轉檔 | [待確認] | 瀏覽器內:接成 MP4、動態 WebP、GIF |
| 播放元件 | [待確認] | 讀步驟清單,放進任何網頁播放 |
| 影片播放器 | `watch/` | 播放本機影片,旋轉、逐格、截圖(D-0023);標出片段匯出成教學(D-0024) |
| 步驟清單格式 | `docs/SCHEMA.md` | 三個元件共用 |

## 4. 架構

`getDisplayMedia` → 框選裁切 → `MediaRecorder` 每步一段 → 步驟清單 + 每步影片 → (播放套件 / 瀏覽器內轉檔成 MP4、WebP、GIF)。全部在瀏覽器,沒有伺服器(D-0008)。錄製頁與影片播放器各有自寫的 Service Worker 預先快取自己的檔案,讓安裝後的 App 離線可用;播放元件不經過快取(D-0022、D-0025)。

## 5. 技術棧

| 層 | 選擇 | 決策 |
|---|---|---|
| 錄製 | `getDisplayMedia`、`MediaRecorder` | D-0008 |
| 建置、語言 | Vite、TypeScript,不用框架 | D-0010 |
| 轉檔 | WebCodecs + mediabunny;GIF 用 gifenc;動態 WebP 原生編碼加自己封裝 | D-0008、D-0010 |
| 部署 | GitHub Pages,GitHub Actions 建置發布 | D-0008、D-0018 |

## 6. 環境

| 環境 | 網址 | 說明 |
|---|---|---|
| 正式 | https://mogumyceliummind.github.io/stepreel/ (GitHub Pages) | 錄製頁;另有 `m1.html`、`player.html`、`watch/`、`step-reel.js`。`main` 更新時自動部署(D-0018) |

## 7. 分期

| 里程碑 | 內容 | 狀態 |
|---|---|---|
| M1 | 錄一段,實測各格式的大小與畫質(D-0008 第 7 點) | 已合併;部分補測延後(`docs/PENDING.md` §1) |
| 錄製頁 | 框選、一步一段、編輯修剪、匯出匯入套件、IndexedDB 暫存(D-0009、D-0013、D-0014、D-0017) | 已驗收 |
| 播放元件 | `<step-reel>`、試播頁(D-0015) | 已合併;Edge、Safari 待實測 |
| 單檔匯出 | MP4、動態 WebP、GIF(D-0016) | 已合併 |
| 部署 | GitHub Pages(D-0018) | 已驗收 |
| 嵌入碼 | 錄製頁產生嵌入碼(D-0020) | 已合併 |

## 8. 連結

- repo:https://github.com/mogumyceliummind/stepreel
