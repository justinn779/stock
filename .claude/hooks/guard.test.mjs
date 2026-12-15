// 執行：node --test .claude/hooks/guard.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./guard.mjs', import.meta.url));
const stock = path.resolve(path.dirname(hook), '../..').replace(/\\/g, '/');
const parent = path.posix.dirname(stock);
const spec = `${parent}/stock-spec`;
const backend = `${parent}/stock-backend`;

function run(tool_name, tool_input, extra = {}) {
  const result = spawnSync('node', [hook], {
    input: JSON.stringify({ tool_name, tool_input, cwd: stock, ...extra }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: stock },
  });
  return result.status === 2 ? 'deny' : 'allow';
}

const commands = {
  deny: [
    'git tag v1.0',
    'git tag -a v1 -m x',
    'git push origin v1.0.0',
    'git push --tags',
    'git push origin refs/tags/x',
    'git push origin main',
    'git push origin HEAD:main',
    'git -C ../stock-backend push origin main',
    'X=1 git push origin main',
    'gh pr merge 7 --merge',
    'gh workflow run deploy-backend.yml',
    'npm test && gh release create v1',
    'echo "a && b" && gh pr merge 7',
    "cat > a.txt <<'E'\nhello\nE\ngh pr merge 7",
    'curl -X POST https://api.render.com/deploy/abc',
  ],
  allow: [
    'git tag',
    'git tag -l',
    'git push -u origin req/003-x',
    'cd ../stock-spec && git push origin main',
    'git -C ../stock-spec push origin main',
    'gh pr create --title x',
    'git commit -m "說明 && gh pr merge 的規則"',
    "cat > a.txt <<'E'\ngh workflow run deploy\nE",
    "git commit -m @'\ngit tag v1\n'@",
  ],
};
for (const [expected, list] of Object.entries(commands)) {
  for (const command of list) {
    test(`${expected}: ${JSON.stringify(command)}`, () => {
      assert.equal(run('Bash', { command }), expected);
    });
  }
}

test('在 stock-spec 裡可以直接推 main', () => {
  assert.equal(run('Bash', { command: 'git push origin main' }, { cwd: spec }), 'allow');
});

const req = `${spec}/requirements/003-x`;
const files = [
  ['front', `${stock}/frontend/src/a.ts`, 'allow'],
  ['front', `${stock}/frontend/src/a.ts`.replace(/\//g, '\\'), 'allow'],
  ['front', `${stock}/tests/e2e/a.ts`, 'deny'],
  ['front', `${backend}/pom.xml`, 'deny'],
  ['front', `${spec}/api.md`, 'deny'],
  ['back', `${backend}/pom.xml`, 'allow'],
  ['back', `${stock}/frontend/a.ts`, 'deny'],
  ['qa', `${stock}/tests/e2e/a.ts`, 'allow'],
  ['qa', `${req}/Fix.md`, 'allow'],
  ['qa', `${req}/evidence/a.png`, 'allow'],
  ['qa', `${req}/spec.md`, 'deny'],
  ['qa', `${stock}/frontend/a.ts`, 'deny'],
  ['sa', `${req}/front.md`, 'allow'],
  ['sa', `${spec}/api.md`, 'allow'],
  ['sa', `${req}/spec.md`, 'deny'],
  ['pm', `${req}/status.md`, 'allow'],
  ['pm', `${stock}/.claude/settings.json`, 'deny'],
  [undefined, `${stock}/CLAUDE.md`, 'allow'],
  ['front', 'C:/Temp/notes.txt', 'allow'],
];
for (const [agent_type, file_path, expected] of files) {
  test(`${expected}: ${agent_type ?? '一般 session'} 寫入 ${file_path}`, () => {
    assert.equal(run('Write', { file_path }, { agent_type }), expected);
  });
}

test('角色視窗登記後，依登記的角色限制；其他 session 不受影響', () => {
  const session_id = `test-${process.pid}`;
  const file_path = `${stock}/tests/e2e/a.ts`;
  try {
    assert.equal(run('Write', { file_path }, { session_id }), 'allow');
    assert.equal(run('Bash', { command: 'cd /d/x 2>/dev/null || cd D:/x; node .claude/hooks/role.mjs front; echo "EXIT=$?"' }, { session_id }), 'allow');
    assert.equal(run('Write', { file_path }, { session_id }), 'deny');
    assert.equal(run('Write', { file_path: `${stock}/frontend/a.ts` }, { session_id }), 'allow');
    assert.equal(run('Write', { file_path }, { session_id: `${session_id}-other` }), 'allow');
    assert.equal(run('Bash', { command: 'node .claude/hooks/role.mjs boss' }, { session_id }), 'deny');
  } finally {
    rmSync(`${stock}/.claude/team-roles/${session_id}`, { force: true });
  }
});
