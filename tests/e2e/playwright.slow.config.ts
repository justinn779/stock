import strategy from './playwright.strategy.config.ts';

// 004 部署前修正：來源很慢或不回應。會真的等待數分鐘。
export default { ...strategy, testDir: './slow', outputDir: './test-results/slow' };
