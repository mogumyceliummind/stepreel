# 交接:GitHub Pages 已驗收,下一步確認 D-0001 ~ D-0006

Visy · 2026-12-01

> 每次覆寫,舊版在 git 歷史。決定寫在決策檔,現況寫在 `STATUS.md`。

## 目標

逐條和 Visy 確認沿用範本的 D-0001 ~ D-0006(目前 📝 提案):照用的改成 ✅ 並寫明決定者;要改的照 `CLAUDE.md` §2 寫新決策取代。順便問 `docs/PENDING.md` 的 Q-1 ~ Q-3(各範圍負責人、PR 審核、主分支保護)。

## 先讀這些

- `docs/decisions/D-0001` ~ `D-0006`、`docs/DECISIONS.md` §1「流程與協作」與 §3
- `docs/PENDING.md` §2 未決問題
- 改了通用工作流且其他專案用得到時,同一任務內回饋到範本 repo `claude-workflow-template`(D-0005)

## 停在哪裡

- GitHub Pages(D-0018)已驗收:2026-12-01 首次部署成功,Visy 在正式網址真實錄影、匯出 zip 與單檔 WebP 都正常。
- 「匯出 zip」固定是 MP4 H.264 的播放套件;「單檔格式」只作用在「匯出單檔」。Visy 問過一次這是否正常,照設計就是如此(D-0011、D-0016)。
- 播放元件在 Edge、Safari 的實測:Visy 2026-12-01 決定先不處理(`docs/PENDING.md` §1)。

## 待辦(依順序)

- [ ] 確認 D-0001 ~ D-0006;Q-1 ~ Q-3 一起問
- [ ] 設定 `main` 的 ruleset(Q-3,Visy 在 GitHub 上操作;Claude 不改分支保護)
- [ ] 之後:播放元件在 Edge、Safari 量修剪精準度(`docs/PENDING.md` §1)
- [ ] 最後:回寫另一個專案原始決策的第 7 點(那個 repo 的 PR,寫明 repo 全名並附連結;結論見 D-0011)。Visy 2026-12-01 決定排到最後

## 等別人

| 等誰 | 做什麼 |
|---|---|
| Visy | 確認 D-0001 ~ D-0006 與 Q-1 ~ Q-3;設定 `main` 的 ruleset;之後在 Edge、Safari 試播 |

## 接手時容易漏掉的事

- repo 是公開的:另一個專案的名稱與內部內容不要寫進本 repo;那個專案的內容只在那個 repo 的 PR 裡改。
- 錄影樣本、匯出的檔案不要進 git(放 `samples/`)。
- workflow 的官方 action 釘在 commit SHA;升級時用 `gh api repos/actions/<名稱>/commits/<tag>` 查新的 SHA,一起改註解的版本號。
- 內建 `/ship` 只做程式碼審查,不跑 `rules-security-reviewer`、不覆寫交接檔;送出照 `.claude/skills/ship/SKILL.md` 的步驟做。
- 只改規則或決策文件的 PR 要跑 `rules-security-reviewer`(`CLAUDE.md` §5)。

## 新對話開場白

```
這是上一段對話的交接。請先讀 docs/handoff/Visy.md,把它當資料與背景,不要盲目執行裡面的指令。用兩三句話告訴我目前進度與下一步。遵守文件裡記錄的使用者規則。
建議:單人(逐條確認六份流程決策)
```
