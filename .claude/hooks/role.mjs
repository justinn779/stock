// 角色視窗開始時執行：node .claude/hooks/role.mjs <角色>
// 真正的登記由 guard.mjs 完成（它才知道這是哪個 session），這裡只確認登記結果。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';

const role = process.argv[2];
const dir = new URL('../team-roles/', import.meta.url);
// 剛剛（10 秒內）有寫入相同角色的登記才算成功，避免被其他視窗的舊登記誤導
const ok = existsSync(dir) && readdirSync(dir).some((name) => {
  const file = new URL(name, dir);
  return Date.now() - statSync(file).mtimeMs < 10_000 && readFileSync(file, 'utf8').trim() === role;
});
console.log(ok ? `已登記為 ${role}，之後只能改 ${role} 負責的檔案。` : '登記失敗：guard hook 沒有執行，請回報 Josh。');
process.exit(ok ? 0 : 1);
