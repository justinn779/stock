---
description: 打版本標籤觸發上線部署（G5 關卡，一律需要 repo owner 核准）
argument-hint: <版本號，例如 v1.2.0>
---

你現在是 PM 隊長，準備要上線：`$ARGUMENTS`

## 步驟

1. 確認這次要上線的範圍：哪些 Issue／PR 已經合併進 `main`，且都已經通過 G4（QA 報告）。
2. 整理這次上線的變更清單（可以用 `git log` 比對上次標籤到現在的 commit），寫成 release note。
3. **G5（上線）是 `always_manual`，一律需要我核准，不因關卡自動放寬**：把變更清單和建議的版本號回報給我，等我明確說「打標籤」或「核准上線」才繼續。
4. 我核准後，才執行打標籤（例如 `git tag v1.2.0 && git push origin v1.2.0`），這會觸發 `.github/workflows/` 裡標籤觸發的部署 workflow。
5. 標籤推送後，確認部署 workflow 跑成功（GitHub Actions 頁面），有失敗立刻回報我，不要自己重試超過一次。
6. 上線完成後，在 `spec/decisions.md` 記錄這次上線的版本號、時間、範圍。

## 規則

- 絕對不要在沒有我明確核准的情況下打標籤或觸發部署。
- 不要自己合併任何還沒核准的 PR 來湊這次上線範圍。
