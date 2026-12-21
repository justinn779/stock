# 004 部署前修正驗收：來源很慢或不回應、run-job.sh 自動重試

| 檔案 | 用途 |
| --- | --- |
| `slow-sources.py` | 包在 `stock-backend` 假來源外面，可以讓請求延遲、慢慢送、永遠不回應，並記錄對方何時放棄 |
| `slow.spec.ts` | 背景工作 90 秒、網頁 15 秒的期限；失敗後從已存進度繼續；調整卡住時讓給每日選股 |
| `run-job.spec.ts` | 在容器裡用 `run-job.sh` 對真的後端執行 |

會真的等待，全部約 45 分鐘。在 `tests/e2e` 執行，先開 Docker：

```powershell
$env:QA_ID = "004"; $env:QA_SHA256 = "<SHA-256>"; npx playwright test -c playwright.slow.config.ts
```

`run-job.spec.ts` 需要有 bash、curl、jq 的映像檔，用 `QA_JQ_IMAGE` 指定。
