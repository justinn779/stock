# stock（前端）

台美股洗價/評分/回測/智慧單通知原型系統——**前端** repo。

2026-12-10 這個專案從單一 repo 拆分成三個獨立 repo，原始 commit 歷史都完整保留：

- **[stock](https://github.com/justinn779/stock)**（這個 repo）：React 前端、GitHub Pages 部署
- **[stock-backend](https://github.com/justinn779/stock-backend)**：Spring Boot 後端、Render 部署
- **[stock-spec](https://github.com/justinn779/stock-spec)**：規格書、決策紀錄、Agent Teams 關卡設定；GitHub Issue 與 Projects 看板也以這個 repo 為主

專案背景、架構設計、已知問題見 [HANDOFF.md](HANDOFF.md)；Agent Teams 開發流程見 [CLAUDE.md](CLAUDE.md)。

## 開發

```powershell
cd frontend
npm install
npm run dev
```

後端本機啟動方式見 `stock-backend` repo 的說明。
