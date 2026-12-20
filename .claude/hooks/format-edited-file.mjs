// PostToolUse hook: Prettier-formats the file Claude just wrote or edited, so `npm run check` never fails on format.
// Reads the hook's JSON on stdin; skips files outside the project and files Prettier ignores or can't parse.
import {execFileSync} from 'node:child_process';
import {isAbsolute, relative} from 'node:path';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const filePath = JSON.parse(input).tool_input?.file_path;
const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const relativePath = filePath && relative(projectDir, filePath);
if (!relativePath || relativePath.startsWith('..') || isAbsolute(relativePath)) process.exit(0);
try {
  execFileSync('npx', ['prettier', '--write', '--ignore-unknown', '--log-level', 'warn', relativePath], {
    cwd: projectDir,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
} catch (error) {
  // a file mid-edit may not parse yet: tell Claude, don't block
  process.stderr.write(`prettier could not format ${relativePath}: ${error.stderr || error.message}\n`);
}
