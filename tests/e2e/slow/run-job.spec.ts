import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { auth, get, setFaults, setTime } from '../screener/env.ts';
import { checkList, checkTuning, start, runDaily, type TuningRun } from '../strategy/checks.ts';
import { at, FRIDAY, SETTINGS } from '../strategy/fixtures.ts';
import { V1 } from '../strategy/oracle.ts';

// GitHub 排程用的 run-job.sh 對真的後端執行。需要 bash、curl、jq，所以在容器裡跑；QA_JQ_IMAGE 可以換成任何有這三樣的映像檔。
const IMAGE = process.env.QA_JQ_IMAGE ?? 'lscr.io/linuxserver/chromium:latest';
const BACKEND = process.env.STOCK_BACKEND_DIR ?? path.resolve(import.meta.dirname, '../../../../stock-backend');
const SATURDAY = '2026-12-12T14:17';
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const sql = (text: string) => execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'psql', '-U', 'stockwash', '-d', 'stockwash_qa', '-c', text]);

async function job(name: string, env: Record<string, string>, onOutput: (all: string) => void = () => {}) {
  const vars = { BASE_URL: 'http://app:8080', TRIGGER_TOKEN: 'qa-local-trigger', ...env };
  const child = spawn('docker', ['run', '--rm', '--network', 'stock-qa_default', '-v', `${path.join(BACKEND, '.github/scripts')}:/s:ro`,
    ...Object.entries(vars).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '--entrypoint', 'bash', IMAGE, '/s/run-job.sh', name]);
  let output = '';
  const t = Date.now();
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { output += d; onOutput(output); });
  const code = await new Promise<number>((resolve) => child.on('close', (c) => resolve(c ?? -1)));
  note(name, `結束代碼 ${code}，${((Date.now() - t) / 1000).toFixed(0)} 秒\n${output}`);
  expect(output, '輸出不能有憑證').not.toContain('qa-local');
  return { code, output };
}
/** 腳本說來源失敗之後，來源才恢復。 */
const recover = () => {
  let done = false;
  return (all: string) => { if (!done && all.includes('失敗，')) { done = true; void setFaults([]); } };
};
const FAST = { POLL_SECONDS: '2', SOURCE_RETRY_SECONDS: '15' };

test.setTimeout(2_400_000);

test('每日篩選：來源先失敗後恢復（正式的等待時間）；次數用完、憑證錯誤就結束', async () => {
  const b = start('base');
  await setFaults([{ source: 'TPEX_PRICE', date: at(FRIDAY, -60), mode: 'error' }]);
  const ok = await job('screener', {}, recover());
  expect(ok.code).toBe(0);
  expect(ok.output).toContain('來源 TPEX_PRICE 失敗，180 秒後再觸發（第 1 次');
  expect(ok.output).toContain('清單已發布');
  await checkList(b.oracle, FRIDAY, V1, 'v1');

  // 來源一直不恢復：到達次數就結束
  setTime(`${at(FRIDAY, 1)}T22:07`);
  await setFaults([{ source: 'TPEX_PRICE', mode: 'error' }]);
  const limited = await job('screener', { ...FAST, SOURCE_RETRY_SECONDS: '1', MAX_SOURCE_RETRIES: '2' });
  expect(limited.code).toBe(1);
  expect(limited.output.match(/失敗，1 秒後/g)).toHaveLength(2);
  expect(limited.output).toContain('::error::');
  await setFaults([]);

  const denied = await job('screener', { ...FAST, TRIGGER_TOKEN: 'wrong' });
  expect(denied.code).toBe(1);
  expect(denied.output).toContain('憑證不正確');
  expect((await job('screener', FAST)).code, '都恢復後可以完成').toBe(0);
  await checkList(b.oracle, at(FRIDAY, 1), V1, 'v1');
});

test('每日篩選：非來源的失敗立即結束', async () => {
  const b = start('base');
  // 發布清單時才會用到的資料表。用 screener_day 的話觸發就會回 500，測不到「工作失敗」
  sql('ALTER TABLE screener_prediction RENAME TO screener_prediction_gone');
  try {
    const broken = await job('screener', FAST);
    expect(broken.code).toBe(1);
    expect(broken.output).toMatch(/#1 \S+ FAILED/);
    expect(broken.output).not.toMatch(/秒後再觸發|#2 /);
    expect(broken.output).toContain('::error::篩選失敗，來源：無');
  } finally { sql('ALTER TABLE screener_prediction_gone RENAME TO screener_prediction'); }
  expect((await job('screener', FAST)).code, '恢復後可以完成').toBe(0);
  await checkList(b.oracle, FRIDAY, V1, 'v1');
});

test('每週調整：非來源的失敗立即結束', async () => {
  start('base');
  await runDaily(FRIDAY);
  setTime(SATURDAY);
  const runs = async () => (await get<TuningRun[]>('/api/strategy/tuning-runs')).body;

  sql('ALTER TABLE strategy_trade RENAME TO strategy_trade_gone');
  try {
    const broken = await job('tuning', FAST);
    expect(broken.code).toBe(1);
    expect(broken.output).not.toContain('秒後再觸發');
    expect(broken.output).toContain('::error::調整失敗：發生未預期的錯誤');
    expect(await runs(), '只觸發一次').toHaveLength(1);
  } finally { sql('ALTER TABLE strategy_trade_gone RENAME TO strategy_trade'); }
});

test('每週調整：來源先失敗後恢復，換上 v2', async () => {
  const b = start('base');
  await runDaily(FRIDAY);
  setTime(SATURDAY);
  await setFaults([{ source: 'TWSE_PRICE', date: at(FRIDAY, -190), mode: 'error' }]);
  const ok = await job('tuning', FAST, recover());
  expect(ok.code).toBe(0);
  expect(ok.output).toContain('來源 TWSE_PRICE 失敗，15 秒後再觸發（第 1 次');
  expect(ok.output).toContain('換上的版本：v2');
  const { body } = await get<TuningRun[]>('/api/strategy/tuning-runs');
  expect(body.map((r) => r.status)).toEqual(['COMPLETED', 'FAILED']);
  const done = await get<TuningRun>(`/api/strategy/tuning-runs/${body[0].id}`, auth);
  checkTuning(done.body, b.oracle.tune(FRIDAY, SETTINGS, V1), SETTINGS, 'ADOPTED');
});
