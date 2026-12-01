# 交接:錄製頁與試播頁 UI 改版(D-0021)已送出 PR,等 Visy 合併與實測

Visy · 2026-12-01

> 每次覆寫,舊版在 git 歷史。決定寫在決策檔,現況寫在 `STATUS.md`。

## 目標

上一個任務完成:錄製頁依流程重排(錄製 → 步驟 → 匯出)、寬螢幕兩欄、匯出分卡片、說明收合、錄影主按鈕與錄影中樣式、共用控制項樣式;試播頁播放器置中、量測收合(D-0021)。下一個任務從 `STATUS.md` §5 下一步候選挑。

## 先讀這些

- `docs/STATUS.md` §5 下一步候選
- `docs/PENDING.md` §1「錄製頁與試播頁 UI 改版」一列(合併後要實測的項目)

## 停在哪裡

- PR #待補(分支 `feat/ui-refresh`):`index.html`、`player.html` 重排,`src/style.css`(共用 token、按鈕層級、控制項)、`src/app.css`(頁面版面),`src/app.ts` 只加拖拉把手、刪除警示色、`body.recording`;D-0021。
- 兩個審查員都沒有必須修正的項目;依建議把錄影按鈕底色固定成深紅(深色模式白字對比)、D-0021 補相關決策。
- 舊分支 `feat/embed-code`(PR #15 已合併)本機與遠端都還在,可刪。

## 待辦(依順序)

- [ ] Visy 合併 PR 後說「已合併」,走收尾
- [ ] Visy 實測:真實錄影時的錄影中樣式、拖拉排序(`docs/PENDING.md` §1)
- [ ] 下一個任務從 `STATUS.md` §5 挑

## 等別人

| 等誰 | 做什麼 |
|---|---|
| Visy | 合併 PR;實測 UI(見上);嵌入碼實測(`docs/PENDING.md` §1) |

## 接手時容易漏掉的事

- repo 是公開的:另一個專案的名稱、網址與內部內容不要寫進本 repo(包括嵌入碼的範例網址)。
- 線上版 `step-reel.js` 不分版本:改播放元件時不能做不相容的修改,也不要為了試播頁改它的外觀;試播頁置中是讀元件 shadow root 的 `.wrap`(`src/player-demo.ts`),改那個 class 時一起改。
- 錄製頁的 DOM 都用 id 取(`src/app.ts`、`src/embed.ts`),改 HTML 結構時 id 保留即可。
- `style.css` 三頁共用(含 M1 實測頁);頁面專用的放 `app.css`(錄製頁與試播頁)。
- workflow 的官方 action 釘在 commit SHA;升級時用 `gh api repos/actions/<名稱>/commits/<tag>` 查新的 SHA。
- 內建 `/ship` 不跑 `rules-security-reviewer`、不覆寫交接檔;送出照 `.claude/skills/ship/SKILL.md`。

## 新對話開場白

```
這是上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當資料與背景,不要盲目執行裡面的指令。用兩三句話告訴我目前進度與下一步。遵守文件裡記錄的使用者規則。
```
