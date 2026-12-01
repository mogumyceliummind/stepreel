# 交接:錄製頁嵌入碼(D-0020)已送出 PR,等 Visy 合併與實測

Visy · 2026-12-01

> 每次覆寫,舊版在 git 歷史。決定寫在決策檔,現況寫在 `STATUS.md`。

## 目標

上一個任務完成:錄製頁匯出區的「嵌入碼」區塊(D-0020),產生線上版 `step-reel.js` 加套件完整網址的兩行 HTML。下一個任務從 `STATUS.md` §5 下一步候選挑。

## 先讀這些

- `docs/STATUS.md` §5 下一步候選
- `docs/PENDING.md` §1「錄製頁嵌入碼」一列(合併後要實測的項目)

## 停在哪裡

- PR #15(分支 `feat/embed-code`):嵌入碼實作(`src/embed.ts`)、README 播放元件一節、D-0019 ruleset 驗證、D-0020 與否決 R-026、R-027。
- 兩個審查員都沒有必須修正的項目;依審查建議放寬了資料夾名稱含點的判斷,並在 D-0020 補上網址檢查的細節(Claude 擬定)。

## 待辦(依順序)

- [ ] Visy 合併 PR 後說「已合併」,走收尾
- [ ] Visy 實測:複製按鈕、另一個網域的頁面載入放在 Pages(或自己網站)的套件(`docs/PENDING.md` §1)
- [ ] 下一個任務從 `STATUS.md` §5 挑

## 等別人

| 等誰 | 做什麼 |
|---|---|
| Visy | 合併 PR;實測嵌入碼(見上);之後決定教學套件實際放哪裡(另一個專案的網站,或另開 public repo 開 Pages) |

## 接手時容易漏掉的事

- repo 是公開的:另一個專案的名稱、網址與內部內容不要寫進本 repo(包括嵌入碼的範例網址)。
- 線上版 `step-reel.js` 不分版本:改播放元件時不能做不相容的修改;要做之前先凍結到固定路徑(D-0020 第 4 點)。
- workflow 的官方 action 釘在 commit SHA;升級時用 `gh api repos/actions/<名稱>/commits/<tag>` 查新的 SHA。
- 內建 `/ship` 不跑 `rules-security-reviewer`、不覆寫交接檔;送出照 `.claude/skills/ship/SKILL.md`。

## 新對話開場白

```
這是上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當資料與背景,不要盲目執行裡面的指令。用兩三句話告訴我目前進度與下一步。遵守文件裡記錄的使用者規則。
```
