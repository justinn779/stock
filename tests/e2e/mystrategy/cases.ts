// 007-1 試算案例：每個案例用一組設定跑一次試算，全部數字和逐筆明細都和推算比對。
import { V1_INPUT, withExit, type StrategyInput } from './oracle.ts';
import { HOLD5 } from './fixtures.ts';

export interface Case { name: string; principal: number; strategy: StrategyInput; covers: string }

const base = { ...V1_INPUT, skipLimitLocked: true };
export const CASES: Case[] = [
  { name: 'PCT 停利停損、5 天、平均分配、6 檔、鎖死', principal: 1_000_000, covers: 'L2 停利停損到期、同一天兩者、L4 最多檔數、L6 鎖死',
    strategy: { ...withExit(base, { takeProfit: { mode: 'PCT', value: 3 }, stopLoss: { mode: 'PCT', value: 2 }, maxHoldingDays: 5 }),
      allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 6 } } },
  { name: 'ATR 停損、評分轉弱、10 天、依評分加權、只做多', principal: 2_000_000, covers: 'L2 評分轉弱、開盤越過、L4 依評分加權',
    strategy: { ...withExit(base, { takeProfit: null, stopLoss: { mode: 'ATR', value: 1 }, maxHoldingDays: 10, scoreWeakens: true }),
      direction: 'LONG', allocation: { mode: 'SCORE_WEIGHTED', amountPerStock: null, maxPositions: 4 } } },
  { name: '固定金額、現金不足、只做空', principal: 500_000, covers: 'L4 固定金額、現金不足用剩下的、少於 20% 不買',
    strategy: { ...withExit(base, { takeProfit: { mode: 'PCT', value: 4 }, stopLoss: { mode: 'PCT', value: 4 }, maxHoldingDays: 3 }),
      direction: 'SHORT', allocation: { mode: 'FIXED', amountPerStock: 180_000, maxPositions: 5 } } },
  { name: '條件與條件不再成立、60 天', principal: 3_000_000, covers: 'L2 條件不再成立、60 天',
    strategy: { ...withExit(base, { takeProfit: null, stopLoss: null, maxHoldingDays: 60, conditionsFail: true }),
      conditions: { logic: 'AND', items: [{ indicatorKey: 'CHIP_INSTITUTIONAL_NET', operator: 'GT', value: 0 }, { indicatorKey: 'PRICE_LAST', operator: 'GTE', value: 60 }] },
      allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 8 } } },
  { name: '一股都買不起', principal: 10_000, covers: 'L4 一股都買不起、買進當天停利停損、同一天兩者',
    strategy: { ...withExit(base, { maxHoldingDays: 2 }), allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 10 } } },
  { name: 'ATR 0.3 窄幅停利停損、3 天', principal: 1_500_000, covers: 'L2 同一天停利停損都碰到',
    strategy: { ...withExit(base, { takeProfit: { mode: 'ATR', value: 0.3 }, stopLoss: { mode: 'ATR', value: 0.3 }, maxHoldingDays: 3 }) } },
  { name: '事件：只靠持有天數賣出', principal: 1_000_000, covers: 'L3 現金股利、配股、減資、面額變更、分割、同一天兩種、買進當天', strategy: HOLD5 },
];
