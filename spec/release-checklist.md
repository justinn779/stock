# 上線檢查表（G5 關卡）

打版本標籤前，repo owner 核准前先確認下面每一項：

- [ ] 這次要上線的範圍已經明確（哪些 Issue/PR）
- [ ] 所有要上線的 PR 都已經合併進 `main`
- [ ] 所有要上線的功能都已經通過 G4（QA 報告），報告在 `spec/qa-reports/` 可查
- [ ] 沒有已知的 `escalated` bug 在這次上線範圍內未解決
- [ ] 資料庫 migration（如果有）已經在 staging 環境驗證過，且標了 `high-risk`
- [ ] API 合約（`spec/api.md`）版本號跟實際行為一致
- [ ] release note 已整理好（這次變更清單）
- [ ] 版本號決定好（依語意化版本：破壞性變更升 major，新功能升 minor，修 bug 升 patch）
- [ ] repo owner 已明確核准（口頭/文字皆可，但要記錄在 `spec/decisions.md`）

核准後才執行：

```powershell
git tag v<版本號>
git push origin v<版本號>
```

推送標籤後，到 GitHub Actions 頁面確認部署 workflow 跑成功，再在 `spec/decisions.md` 記錄這次上線的版本號、時間、範圍。
