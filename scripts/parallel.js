// Runs npm scripts at once (npm run check): node scripts/parallel.js lint typecheck build
// Each one's output is printed whole when it ends, so they don't interleave; fails if any of them fails.
import {spawn} from 'node:child_process';

const names = process.argv.slice(2);
if (!names.length) throw new Error('usage: node scripts/parallel.js <npm script>...');
const results = await Promise.all(
  names.map(
    (name) =>
      new Promise((done) => {
        const started = Date.now(),
          output = [];
        const child = spawn('npm', ['run', '--silent', name], {env: {...process.env, FORCE_COLOR: '1'}});
        child.stdout.on('data', (chunk) => output.push(chunk));
        child.stderr.on('data', (chunk) => output.push(chunk));
        child.on('close', (code) => {
          const seconds = ((Date.now() - started) / 1000).toFixed(1);
          process.stdout.write(`\n> ${name} (${seconds} s)${code ? ' FAILED' : ''}\n` + Buffer.concat(output));
          done({name, code});
        });
      }),
  ),
);
const failed = results.filter((r) => r.code !== 0).map((r) => r.name);
if (failed.length) {
  console.error('\nFailed: ' + failed.join(', '));
  process.exitCode = 1;
}
