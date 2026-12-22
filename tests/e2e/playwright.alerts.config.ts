import strategy from './playwright.strategy.config.ts';

// 需求 006 的驗收：條件通知漏通知。會自己重建環境、換時間並真的等待排程。
export default { ...strategy, testDir: './alerts', outputDir: './test-results/alerts' };
