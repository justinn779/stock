import strategy from './playwright.strategy.config.ts';

// 需求 010 的驗收：報價正確性。會自己重建環境並真的等待數分鐘。
export default { ...strategy, testDir: './quotes', outputDir: './test-results/quotes' };
