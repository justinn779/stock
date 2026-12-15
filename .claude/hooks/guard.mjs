// PreToolUse 防護：
//   1. 正式部署只由 Josh 手動進行：擋掉打標籤、合併 PR、觸發部署、直接推程式碼 repo 的 main。
//   2. 各角色只能用 Edit/Write 改自己負責的檔案。角色來自 agent_type，
//      或角色視窗用 role.mjs 登記的身分；沒有角色的一般 session 不受限。
// 這是防止誤操作的護欄，不是安全邊界：刻意繞過的指令擋不住。
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const deny = (reason) => {
  process.stderr.write(reason);
  process.exit(2);
};

let input = {};
try {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  input = JSON.parse(raw);
} catch {
  process.exit(0);
}

const { tool_name: tool, tool_input: args = {}, cwd = process.cwd(), agent_type, session_id } = input;
const ROLES = ['pm', 'sa', 'front', 'back', 'qa'];
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? cwd;
const roleFile = /^[\w-]+$/.test(session_id ?? '') ? path.join(projectDir, '.claude/team-roles', session_id) : null;
const role = ROLES.includes(agent_type) ? agent_type : registeredRole();
const norm = (p) => p.replace(/\\/g, '/').replace(/^\/([a-z])\//i, '$1:/');

if (tool === 'Bash' || tool === 'PowerShell') checkCommand(String(args.command ?? ''));
else if (args.file_path) checkPath(String(args.file_path));

function registeredRole() {
  try {
    return readFileSync(roleFile, 'utf8').trim();
  } catch {
    return undefined;
  }
}

function registerRole(name) {
  if (!ROLES.includes(name)) deny(`沒有這個角色：${name}。可用：${ROLES.join('、')}`);
  if (!roleFile) return;
  mkdirSync(path.dirname(roleFile), { recursive: true });
  writeFileSync(roleFile, name);
}

function checkCommand(command) {
  let dir = cwd;
  // heredoc 內文和引號裡的分隔符號是資料，不是另一個指令
  const code = command
    .replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\n|$)/g, '$3')
    .replace(/@(['"])\r?\n[\s\S]*?\n\1@/g, '""');
  const parts = code.match(/(?:"(?:\\.|[^"\\])*"|'[^']*'|&(?!&)|[^;|\n&])+/g) ?? [];
  for (const part of parts) {
    const words = (part.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, ''));
    while (/^(&|\w+=.*)$/.test(words[0] ?? '')) words.shift();
    const name = (words[0] ?? '').replace(/\.exe$/i, '').toLowerCase();

    if (['cd', 'set-location', 'pushd', 'push-location'].includes(name) && words[1]) {
      dir = path.resolve(dir, norm(words[1]));
    } else if (name === 'node' && /(^|\/)\.claude\/hooks\/role\.mjs$/.test(norm(words[1] ?? ''))) {
      registerRole(words[2]);
    } else if (name === 'gh') {
      checkGh(words.slice(1).join(' '));
    } else if (name === 'git') {
      checkGit(words.slice(1), dir);
    } else if (/^(curl|irm|iwr|invoke-restmethod|invoke-webrequest)$/.test(name) && /api\.render\.com\/deploy|RENDER_DEPLOY_HOOK/i.test(part)) {
      deny('正式部署由 Josh 手動進行，不能呼叫 deploy hook。');
    }
  }
}

function checkGh(rest) {
  if (/^pr\s+merge\b/.test(rest)) deny('agent 不合併 PR，由 Josh 在部署時合併。');
  if (/^release\s+(create|edit)\b/.test(rest) || /^workflow\s+run\b/.test(rest)) {
    deny('正式部署由 Josh 手動進行，不能建立 release 或觸發 workflow。');
  }
}

function checkGit(words, dir) {
  while (words[0]?.startsWith('-')) {
    const option = words.shift();
    if (option === '-C') dir = path.resolve(dir, norm(words.shift() ?? '.'));
    else if (option === '-c') words.shift();
  }
  const [sub, ...rest] = words;

  if (sub === 'tag') {
    const listing = rest.length === 0 || rest.some((w) => /^(-l|--list|-n\d*|--contains|--points-at|--merged|--sort.*)$/.test(w));
    if (!listing) deny('版本標籤會觸發正式部署，只能由 Josh 建立。');
  }
  if (sub !== 'push') return;

  if (rest.some((w) => /^(--tags|--follow-tags|--mirror|--all)$/.test(w) || /(^|:)(refs\/tags\/|v\d)/.test(w))) {
    deny('推送版本標籤會觸發正式部署，只能由 Josh 執行。');
  }
  if (/stock-spec/i.test(dir)) return; // 文件 repo 直接推 main
  const refs = rest.filter((w) => !w.startsWith('-')).slice(1);
  let targets = refs.map((r) => r.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, ''));
  if (targets.length === 0 || targets.includes('HEAD')) {
    try {
      targets.push(execFileSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8' }).trim());
    } catch { /* 不是 git repo，交給 git 自己報錯 */ }
  }
  if (targets.includes('main')) deny('程式碼 repo 不能直接推 main，請推 req/ 分支並開 PR。');
}

function checkPath(file) {
  const full = norm(path.resolve(cwd, norm(file)));
  const project = norm(projectDir);
  const within = (re) => re.test(full);
  const inProject = full.toLowerCase().startsWith(project.toLowerCase() + '/');
  const rel = inProject ? full.slice(project.length + 1) : '';
  const req = String.raw`/stock-spec/requirements/[^/]+/`;

  const rules = {
    pm: () => within(new RegExp(`${req}(spec|status)\\.md$`, 'i')) || within(/\/stock-spec\/decisions\.md$/i),
    sa: () => within(new RegExp(`${req}(front|back)\\.md$`, 'i')) || within(/\/stock-spec\/api\.md$/i),
    front: () => rel.startsWith('frontend/'),
    back: () => within(/\/stock-backend\//i),
    qa: () => rel.startsWith('tests/e2e/') || within(new RegExp(`${req}(Fix\\.md|qa-report\\.md|evidence/)`, 'i')),
  };
  const managed = inProject || within(/\/stock-(backend|spec)\//i);
  if (managed && rules[role] && !rules[role]()) {
    deny(`${role} 不負責這個檔案：${file}。請依 CLAUDE.md 的分工交給負責的角色。`);
  }
}
