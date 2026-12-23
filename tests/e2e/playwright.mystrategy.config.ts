import strategy from './playwright.strategy.config.ts';

// 需求 007-1 的驗收：試算引擎。會自己重建環境、換時間，用 004 的固定資料。
export default { ...strategy, testDir: './mystrategy', outputDir: './test-results/mystrategy' };
