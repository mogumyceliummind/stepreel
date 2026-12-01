# D-0003 編輯後自動 lint 的 hook;同一問題修正兩次失敗就開新對話

| | |
|---|---|
| 狀態 | 有效 |
| 日期 | 2026-11-27(沿用範本) |
| 決定者 | Visy(照建議),2026-12-01 確認;內容沿用工作流範本 |
| 範圍 | `.claude/settings.json`、`.claude/hooks/`、`CLAUDE.md` §3 |
| 相關 | D-0002 |

## 決定

1. (選用)共用的 `.claude/settings.json` 加 PostToolUse hook:Claude 每次 `Edit`、`Write`、`MultiEdit` 之後執行 lint 腳本,自動修格式與可自動修的 lint 問題;修不掉的以結束代碼 2 回給 Claude 當場修;工具不存在時略過、不擋編輯。範例腳本在範本的 `optional/hooks/lint-on-edit.mjs`(前端 Prettier、ESLint,後端經容器跑 Ruff),依本專案的技術棧改寫後放進 `.claude/hooks/`。
2. 同一個問題修正兩次仍失敗,停下來把現況與試過的做法寫進交接檔,開新對話重來。

## 理由

- 格式與 lint 問題原本要等 CI 或審查員才發現,再回頭修一輪;編輯當下就修,少一輪來回。
- 用 node 寫腳本:Windows、macOS、Linux 都能跑;不經 shell,避免 Windows `.cmd` 的跳脫問題。
- 同一問題修兩次還錯,通常是上下文已經被錯誤的推論塞滿;開新對話、從文件重新開始較便宜。

## 否決的方案

| # | 方案 | 否決原因 | 重啟條件 |
|---|---|---|---|
| R-025 | 本專案加編輯後自動 lint 的 hook | 沒有 lint、格式化工具可接;檢查目前只靠 `npm run check` 就夠 | 加入 ESLint、Prettier 等 lint 或格式化工具時 |

## 誰決定了哪一部分

- 內容沿用工作流範本;Visy 2026-12-01 逐條確認,回「照建議」:第 2 點採用;第 1 點的 hook **本專案不做**(R-025)。

## 本專案的取捨(2026-12-01)

- 第 1 點不做:本專案沒有 ESLint、Prettier,要做 hook 就得先新增 lint 套件(要照 `CONVENTIONS.md` §1 審查);目前型別錯誤與建置失敗由 `npm run check` 擋住,Pages workflow 也會先跑它。
- 第 2 點照用。

## 驗證

| 日期 | 方式 | 結果 |
|---|---|---|
| — | 由 Claude Code 以 Write 工具實際觸發 hook | 未驗 |
