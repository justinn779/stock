# 需求 010 驗收：報價正確性

| 檔案 | 用途 |
| --- | --- |
| `cases.ts` | 每個案例的來源回應和手算的預期值，算式寫在旁邊，不引用後端公式或輸出 |
| `quote-sources.py` | 包在 `stock-backend` 假來源外面，加上富果、MIS、Yahoo、Alpaca，可以設定故障並記錄請求 |
| `quotes.spec.ts` | A1～A5 |
| `checks.ts`、`env.ts` | API、畫面的核對；環境、時間、假來源的操作 |
| `live-check.ts` | A6：上線後的抽查，只讀公開資料 |

## 執行 A1～A5

在 `tests/e2e` 執行，先開 Docker。約 25 分鐘，會真的等待 60 秒補抓和 5 分鐘過期。
**不要在 14:55～15:20、06:25～06:50 執行**：測試要開排程，後端的收盤排程依真實時間執行，會改掉智慧單的啟用日期。

```powershell
$env:QA_ID = "010"; $env:QA_SHA256 = "<SHA-256>"; npx playwright test -c playwright.quotes.config.ts
```

需要後端支援 `STOCKWASH_FIXED_NOW_TICKS=true`（時間從 `STOCKWASH_FIXED_NOW` 開始正常前進）。

| 編號 | 案例 |
| --- | --- |
| A1 | 台股：MIS 沒有成交價、上櫃只有 MIS、富果試撮價、只有 `closePrice`。美股：Alpaca 買價是 0、成交價是 0、兩邊都是 0 |
| A2 | 自選股、個股標題、API 三者和手算相同。盤中、收盤後、隔天早上、週末、除息日（基準不是昨收）、富果參考價和 MIS 基準價不同、開盤前只有今天的基準、拿不到基準、日線漏一天 |
| A3 | 20 個同時讀取加一次「更新」只抓一輪，讀取不等待；5 個網頁不按按鈕看到新報價；每輪至少隔 60 秒 |
| A4 | 五種狀態的 API、文字與警示色；差異剛好 2% 與 2.1%；冷門股；過期後恢復。智慧單 9 條規則：只有正常的報價會通知，過期與不一致各記一次原因 |
| A5 | 富果回 500、沒有回應、恢復；Yahoo 失敗與恢復 |

沒有涵蓋：富果超過 50 檔的限制、假日（只驗週末）、美股提早收盤日，由後端單元測試負責。

## A6：上線後抽查

1. 確認線上的自選股有 5 檔台股、5 檔美股。不夠時請 Josh 在網頁加入，建議包含一檔上櫃和一檔當天除權息的股票。
2. 台股盤中（09:05～13:25）執行第一行；美股盤中（冬令時間台北 22:35～04:55）執行第二行。各約 2 分鐘，可以重複執行。

```powershell
node quotes/live-check.ts TW
```

```powershell
node quotes/live-check.ts US
```

3. 程式會列出我們的報價和公開報價（台股用證交所，美股用 CNBC），並重算漲跌。價格差 0.5% 以內、比較基準相同、狀態是 `OK` 才算相符。有問題時隔一分鐘重跑一次再判斷。
4. 打開網頁，抽 2 檔和券商畫面比對價格與漲跌幅。
5. 把表格貼進 `qa-report.md`。美股要特別看「延遲秒」：常態超過 300 秒會大量標示過期，要回報 PM。

美股盤中時電腦已關機，由 Josh 決定誰、何時執行。

## A7：003、004 的回歸

不跑真實資料的案例。003 整組、004 換上 v2 與智慧單跨網域、002 冒煙測試，約 30 分鐘：

```powershell
npx playwright test -c playwright.screener.config.ts screener.spec
```

```powershell
npx playwright test -c playwright.strategy.config.ts strategy.spec -g "換上新版本|既有問題"
```

```powershell
npx playwright test
```
