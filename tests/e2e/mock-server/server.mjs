// 極簡 mock API server，給 CI / 沒有 stock-backend 本機環境時的冒煙測試用。
// 不依賴任何外部資料來源金鑰，只回傳固定的假資料，確保前端能正常渲染、
// 新增自選股的流程走得通、評分卡有東西可以顯示。
import http from 'node:http';

const PORT = Number(process.env.PORT ?? 8090);

/** @type {{code: string, market: 'TW' | 'US', nameZh: string | null, nameEn: string | null}[]} */
let trackedSymbols = [];

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(data);
}

function buildScore(code, market) {
  const dimensions = (score) => [
    { dimension: 'TECHNICAL', score, rationale: 'mock 資料：技術面' },
    { dimension: 'CHIP', score, rationale: 'mock 資料：籌碼面' },
    { dimension: 'FUNDAMENTAL', score, rationale: 'mock 資料：基本面' },
    { dimension: 'MACRO', score, rationale: 'mock 資料：總經面' },
  ];
  const weights = { TECHNICAL: 0.25, CHIP: 0.25, FUNDAMENTAL: 0.25, MACRO: 0.25 };
  return {
    code,
    market,
    horizons: [
      { horizon: 'SHORT', score: 0.42, action: 'BUY', dimensions: dimensions(0.4), weights },
      { horizon: 'MID', score: 0.1, action: 'HOLD', dimensions: dimensions(0.1), weights },
      { horizon: 'LONG', score: -0.05, action: 'HOLD', dimensions: dimensions(-0.05), weights },
    ],
  };
}

function buildBacktest(code) {
  return {
    code,
    strategyName: 'MA5/MA20',
    barCount: 0,
    totalReturnPct: 0,
    buyHoldReturnPct: 0,
    winRatePct: 0,
    maxDrawdownPct: 0,
    tradeCount: 0,
    trades: [],
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const { pathname } = url;

  if (req.method === 'OPTIONS') {
    // 前端跟這個 mock server 不同 origin（port 不同），POST/DELETE 帶 JSON content-type
    // 會先送 CORS preflight，沒回應 Access-Control-Allow-* 就會變成瀏覽器端的 "Failed to fetch"。
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/api/symbols') {
    return sendJson(res, 200, trackedSymbols);
  }

  if (req.method === 'POST' && pathname === '/api/symbols') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const entry = body ? JSON.parse(body) : {};
      const symbol = {
        code: entry.code,
        market: entry.market,
        nameZh: entry.nameZh ?? null,
        nameEn: entry.nameEn ?? null,
      };
      if (!trackedSymbols.some((s) => s.code === symbol.code && s.market === symbol.market)) {
        trackedSymbols.push(symbol);
      }
      sendJson(res, 200, symbol);
    });
    return;
  }

  const removeMatch = pathname.match(/^\/api\/symbols\/([^/]+)\/(.+)$/);
  if (req.method === 'DELETE' && removeMatch) {
    const [, market, code] = removeMatch;
    trackedSymbols = trackedSymbols.filter((s) => !(s.market === market && s.code === decodeURIComponent(code)));
    return sendJson(res, 200, {});
  }

  const scoringMatch = pathname.match(/^\/api\/scoring\/([^/]+)$/);
  if (req.method === 'GET' && scoringMatch) {
    const market = url.searchParams.get('market') ?? 'TW';
    return sendJson(res, 200, buildScore(decodeURIComponent(scoringMatch[1]), market));
  }

  const backtestMatch = pathname.match(/^\/api\/backtest\/([^/]+)$/);
  if (req.method === 'GET' && backtestMatch) {
    return sendJson(res, 200, buildBacktest(decodeURIComponent(backtestMatch[1])));
  }

  if (req.method === 'GET' && pathname === '/api/smart-order/telegram/status') {
    return sendJson(res, 200, { botConfigured: false, bound: false, boundCount: 0 });
  }

  if (req.method === 'GET') {
    // 其餘查詢端點（quotes、各種 history、macro、smart-order catalog/rules/triggers 等）
    // 冒煙測試不驗證這些內容本身，一律回空陣列，讓頁面能正常渲染「沒有資料」的狀態。
    return sendJson(res, 200, []);
  }

  sendJson(res, 404, { error: 'not found' });
});

server.listen(PORT, () => {
  console.log(`[mock-api] listening on http://localhost:${PORT}`);
});
