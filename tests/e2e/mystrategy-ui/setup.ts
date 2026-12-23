// 固定資料環境的準備（globalSetup，--last-failed 重跑時也會執行）。
// 第一次：重建環境 → 12/11 晚上每日選股 → 等快照可以試算 → pg_dump 存成快照。
// 之後：重建環境（假來源與時間）→ 停 app → 還原資料庫快照 → 啟動 app，不再重跑每日選股。
// jar 換了（SHA-256 不同）或設定 QA_REBUILD=1 就重新準備。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auth, get, up } from '../screener/env.ts';
import { admin, post, runDaily } from '../strategy/checks.ts';
import { DEFAULT } from './cases.ts';
import { FRIDAY, prepare, TRIAL_DAYS } from './fixtures.ts';
import { api, trial } from './ui.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, '.snapshot');
const DUMP = path.join(DIR, 'db.sql');
const STAMP = path.join(DIR, 'db.sha256');
const PG = ['exec', 'stock-qa-postgres-1'];
const psql = (sql: string) => execFileSync('docker', [...PG, 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'stockwash', '-d', 'stockwash_qa', '-c', sql], { stdio: 'inherit' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface SnapshotRun { id: number; status: string; message: string | null }
/** 平日 21:30 後每日選股只自動補當天的快照，其餘手動補。自動那次還在跑時觸發會拿到同一個，所以等它結束再觸發（007-1 QA 的做法）。 */
async function fillSnapshots() {
  for (let i = 0; i < 5; i++) {
    const r = await post<SnapshotRun & { code?: string }>('/api/my-strategy/snapshot-runs', undefined, auth);
    console.log(`補快照 ${r.status} ${r.body.status ?? r.body.code} ${r.body.message ?? ''}`);
    if (r.status === 409) { await sleep(3_000); continue; }
    if (r.status === 200) return;
    if (r.status !== 202) throw new Error(`補快照 ${r.status} ${JSON.stringify(r.body)}`);
    let run = r.body;
    while (run.status === 'RUNNING') { await sleep(1_000); run = (await get<SnapshotRun>(`/api/my-strategy/snapshot-runs/${run.id}`, auth)).body; }
    console.log(`補快照 #${run.id} ${run.status} ${run.message ?? ''}`);
    if (run.status === 'COMPLETED' && !/還缺/.test(run.message ?? '')) return;
  }
}

export default async function setup() {
  const sha = process.env.QA_SHA256!.toUpperCase();
  const d = prepare(); // 每次都重新產生 CSV（假來源讀這份）
  Object.assign(process.env, {
    STOCKWASH_LAB_TRIAL_DAYS: String(TRIAL_DAYS), STOCKWASH_LAB_LIMIT_PER_MINUTE: '1000', STOCKWASH_LAB_LIMIT_PER_HOUR: '1000',
    STOCKWASH_LAB_LIMIT_GLOBAL_PER_HOUR: '1000',
  });
  up(`${FRIDAY}T22:07`, d.folder, process.env.QA_ID);
  const reuse = process.env.QA_REBUILD !== '1' && existsSync(DUMP) && existsSync(STAMP) && readFileSync(STAMP, 'utf8').trim() === sha;
  if (reuse) {
    execFileSync('docker', ['stop', 'stock-qa-app-1'], { stdio: 'inherit' });
    psql('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    execFileSync('docker', [...PG.slice(0, 1), '-i', ...PG.slice(1), 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'stockwash', '-d', 'stockwash_qa'],
      { input: readFileSync(DUMP), stdio: ['pipe', 'ignore', 'inherit'], maxBuffer: 1 << 30 });
    execFileSync('docker', ['start', 'stock-qa-app-1'], { stdio: 'inherit' });
    for (let i = 0; i < 90; i++) { if ((await api('GET', '/api/symbols').catch(() => ({ status: 0 }))).status === 200) break; await sleep(2_000); }
    console.log(`已還原資料庫快照 ${DUMP}`);
  } else {
    await runDaily(FRIDAY);
    await fillSnapshots();
  }
  const t = await trial(100_000, DEFAULT, 1_500_000);
  if (t.dataDate !== FRIDAY) throw new Error(`資料日 ${t.dataDate}，預期 ${FRIDAY}`);
  if (!reuse) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(DUMP, execFileSync('docker', [...PG, 'pg_dump', '--no-owner', '-U', 'stockwash', '-d', 'stockwash_qa'], { maxBuffer: 1 << 30 }));
    writeFileSync(STAMP, sha);
    console.log(`已存資料庫快照 ${DUMP}`);
  }
  // Josh 部署後的手動步驟：匯入範本（templates.json 是空清單）。QA 沒開排程，範本結果與大盤只在匯入後（或啟動 15 分鐘後）才算
  const imported = await post('/api/my-strategy/templates', { templates: [] }, admin);
  if (imported.status !== 200) throw new Error(`匯入空的範本清單 ${imported.status} ${JSON.stringify(imported.body)}`);
  for (let i = 0; ; i++) {
    const list = await get<{ benchmark: unknown }>('/api/my-strategy/templates');
    if (list.body.benchmark) break;
    if (i > 120) throw new Error('匯入後 4 分鐘仍沒有大盤走勢');
    await sleep(2_000);
  }
  console.log(`固定資料環境就緒：資料日 ${t.dataDate}，試算期間 ${t.result!.from}～${t.result!.to}`);
}
