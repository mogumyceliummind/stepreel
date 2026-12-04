# stepreel

在瀏覽器裡錄操作教學:框選螢幕的一塊範圍,一步錄一段無聲短片,輸出成

- **網頁播放套件**:步驟清單加每步一段影片,用播放元件放進任何網頁;
- **單一 MP4**:所有步驟接成一支,可以直接傳訊息、放進簡報;
- **動態 WebP / GIF**:給只收圖片的地方用。

不必安裝,錄製與轉檔都在瀏覽器裡做。支援桌機的 Chrome、Edge。

線上版:https://mogumyceliummind.github.io/stepreel/ (錄製頁;試播頁在 `player.html`,影片播放器在 `watch/`)。`main` 更新時自動部署。

## 播放元件

把匯出的 zip 解壓後的資料夾放上網站,在錄製頁的「嵌入碼」填那個資料夾的網址,複製產生的程式碼貼進網頁:

```html
<script type="module" src="https://mogumyceliummind.github.io/stepreel/step-reel.js"></script>
<step-reel src="https://example.com/tutorials/xxx/manifest.json"></step-reel>
```

播放元件從線上版載入,套件也用完整網址,貼到哪個頁面都一樣。套件和網頁在不同網域時,放套件的主機要允許跨網域讀取(GitHub Pages 預設允許)。

`advance-after-loops="2"` 可以覆寫套件的「播完幾次自動到下一步」(`0` 不自動前進)。其他屬性、事件與樣式見 `docs/decisions/D-0015-播放元件的介面與修剪播放.md`;嵌入方式的決定見 `docs/decisions/D-0020-錄製頁產生嵌入碼用完整網址.md`。

不能載入外部 script 的網站,可以把 `step-reel.js`(`npm run build` 產生在 `dist/`)複製到自己的網站,改用相對路徑。

## 本機執行

需要 Node.js 與 npm。

```
npm install
npm run dev
```

用 Chrome 或 Edge 開 `http://localhost:5173`(錄製頁)、`http://localhost:5173/player.html`(試播頁)。型別檢查加建置用 `npm run check`。

## 開發文件

與 Claude Code 協作的工作流沿用 `claude-workflow-template`:給 Claude 的規則在 `CLAUDE.md`,給人看的在 `WORKFLOW.md`、`docs/ONBOARDING.md`,專案說明在 `PROJECT.md`,決策在 `docs/DECISIONS.md`。
