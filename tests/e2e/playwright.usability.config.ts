import strategy from './playwright.strategy.config.ts';

// 需求 008 的驗收：好用度改善。沿用 010／006 的假報價環境，會自己重建環境、換時間（QA_ID 指到 008 的 jar 目錄）。
for (const key of ['QA_SHA256', 'QA_ID']) if (!process.env[key]) throw new Error(`請設定 ${key}（008 的 jar SHA-256、dist 底下的目錄名稱）`);
export default { ...strategy, testDir: './usability', outputDir: './test-results/usability' };
