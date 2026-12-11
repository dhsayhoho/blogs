// Claude Code PostToolUse hook: after a post or site file is written or edited, run the checks.
// Exit code 2 sends the problems back to Claude so it fixes them right away.
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
let file = '';
try { file = JSON.parse(input).tool_input?.file_path || ''; } catch { process.exit(0); }
if (!/(content[\\/].+\.md|site\.config\.json)$/.test(file)) process.exit(0);

const run = spawnSync(process.execPath, ['scripts/check.mjs'], { cwd: ROOT, encoding: 'utf8' });
if (run.status !== 0) {
  process.stderr.write(`글 점검에서 오류가 나왔습니다. 고쳐 주세요.\n${run.stdout}${run.stderr}`);
  process.exit(2);
}
const warnings = run.stdout.match(/경고 \d+건[\s\S]*?(?=\n\n|$)/);
if (warnings) process.stdout.write(`글 점검 통과 (경고 참고)\n${warnings[0]}\n`);
