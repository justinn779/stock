# API 合約 — v0

> v0：這份文件是依現有 controller 程式碼盤點出的「目前實際行為」，不是先設計好的合約。
> 從 v1 開始，任何變更都要先經過「合約變更」Issue 與 PM 核准（見 `spec/gates.yml` 的
> `G2_api_contract` / `api_contract_change`），不能由 Front/Back 自己直接改這份文件。
>
> 盤點依據：`backend/src/main/java/tw/justin/stockwash/**/*Controller.java`
> （2026-12-09，commit `978a0fa`）。回應型別只標 DTO/型別名稱，完整欄位請直接看對應
> 的 `*Dto` 類別或 record 定義，本文件不逐欄位複製，避免跟程式碼不同步。

## 自選股（Symbols）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/symbols` | query `market`（選填，`TW`/`US`） | `List<TrackedSymbolDto>` |
| POST | `/api/symbols` | body `{code, market, nameZh, nameEn}` | `TrackedSymbolDto` |
| DELETE | `/api/symbols/{market}/{code}` | path | 204 No Content |

## 即時報價（Quotes）／洗價

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/quotes` | query `market`（選填） | `List<QuoteSummaryDto>` |
| GET | `/api/quotes/{symbol}/history` | path `symbol` | `List<QuoteSummaryDto>`（最近 50 筆，時間升序） |
| GET | `/api/ingestion/run` | 無 | `IngestResult`（觸發多來源洗價抓取） |

## 建議／訊號引擎

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/recommendations` | 無（固定抓 TW 市場自選股） | `List<Recommendation>` |
| GET | `/api/recommendations/{symbol}` | path | `Recommendation`，查無回 404 |
| GET | `/api/signals/run` | 無 | `List<Recommendation>`（觸發訊號引擎重算） |

## 標準化評分（Scoring）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/scoring/{code}` | path `code`，query `market` | `StandardScoreDto`（短/中/長 horizon 分數與建議） |

## 技術線圖／歷史價格（Price）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/price/run` | 無 | `List<PriceHistoryDto>`（觸發台股歷史價抓取） |
| GET | `/api/price/us/run` | 無 | `List<PriceHistoryDto>`（觸發美股歷史價抓取） |
| GET | `/api/price/{code}/history` | path | `List<PriceHistoryDto>` |

## 回測（Backtest）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/backtest/{code}` | path | `BacktestResultDto`（MA5/MA20 交叉策略） |

## 台股籌碼面（Chip）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/chip/run` | 無 | `List<ChipMetricDto>`（觸發抓取） |
| GET | `/api/chip/{code}/history` | path | `List<ChipMetricDto>`（最近 30 筆） |
| GET | `/api/chip/market-summary/history` | 無（固定 TW） | `List<MarketChipSummaryDto>`（最近 30 筆） |

## 台股基本面（Fundamental）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/fundamental/run` | 無 | `List<FundamentalMetricDto>` |
| GET | `/api/fundamental/{code}/history` | path | `List<FundamentalMetricDto>`（最近 30 筆） |

## 總經指標（Macro，台股與美股）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/macro/run` | 無 | `List<MacroIndicatorDto>`（台股） |
| GET | `/api/macro/history` | 無 | `List<MacroIndicatorDto>`（最近 24 筆） |
| GET | `/api/macro/us/run` | 無 | `List<UsMacroIndicatorDto>` |
| GET | `/api/macro/us/history` | 無 | `List<UsMacroIndicatorDto>`（最近 24 筆） |

## 大盤指數（TAIEX）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/index/taiex/run` | 無 | `List<IndexPriceHistoryDto>` |
| GET | `/api/index/taiex/history` | 無 | `List<IndexPriceHistoryDto>`（最近 300 筆） |

## 美股籌碼面（SEC Form 4 內部人申報）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/us-chip/run` | 無 | `List<UsChipMetricDto>` |
| GET | `/api/us-chip/{code}/history` | path | `List<UsChipMetricDto>`（最近 30 筆） |

## 美股基本面（SEC EDGAR XBRL）

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/api/us-fundamental/run` | 無 | `List<UsFundamentalMetricDto>` |
| GET | `/api/us-fundamental/{code}/history` | path | `List<UsFundamentalMetricDto>`（最近 30 筆） |

## 智慧單（Smart Order）

Base path：`/api/smart-order`

| Method | Path | 參數 | 回應 |
| --- | --- | --- | --- |
| GET | `/catalog` | 無 | `List<IndicatorCatalogEntry>`（約 40 種可用指標目錄） |
| GET | `/rules` | 無 | `List<SmartOrderRuleDto>` |
| POST | `/rules` | body `SaveRuleRequest` | `SmartOrderRuleDto` |
| PUT | `/rules/{id}` | path `id`，body `SaveRuleRequest` | `SmartOrderRuleDto` |
| DELETE | `/rules/{id}` | path | 204 No Content |
| GET | `/triggers` | query `ruleId`（選填） | `List<SmartOrderTriggerLogDto>`（最近 50 筆，或指定 rule 的紀錄） |
| GET | `/telegram/status` | 無 | `TelegramStatusDto`（Bot 是否已設定、是否有訂閱者、訂閱數） |

`SaveRuleRequest` 欄位：`name`、`scope`、`market`、`code`、`active`、`eodConditions`（隔日條件陣列）、`intradayConditions`（即時條件陣列）、`conditionLogic`（AND/OR）、`maxNotificationsPerDay`。

## 已知的合約現況（刻意記錄，供 v1 改善時參考）

- 大部分 `/api/*/run` 端點是「觸發抓取並回傳結果」，語義上更像 POST，但目前全部用 GET 實作（方便瀏覽器直接呼叫測試）。v1 如果要改成語義正確的 POST，屬於破壞性變更，需要走合約變更流程並同步改前端 `api.ts`。
- `/api/recommendations`、`/api/signals/run` 目前寫死只抓 TW 市場，沒有 market 參數；美股目前靠 `/api/scoring/{code}?market=US` 走評分引擎取得建議，沒有走 `Recommendation`/訊號引擎這條路徑。
- 沒有統一的錯誤回應格式（大部分端點直接丟例外由 Spring 預設處理，少數用 `ResponseEntity.notFound()`），v1 可以考慮統一成一致的錯誤 DTO。
