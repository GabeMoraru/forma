// Runs npm scripts at once (npm run check): node scripts/parallel.js lint typecheck build
// --cores=8 first (npm test): one after another on a machine with fewer cores, where they would starve each other
// Each one's output is printed whole when it ends, so they don't interleave; fails if any of them fails.
import {spawn} from 'node:child_process';
import {availableParallelism} from 'node:os';

const names = process.argv.slice(2);
const coresNeeded = names[0]?.startsWith('--cores=') ? Number(names.shift().slice('--cores='.length)) : 0;
if (!names.length || Number.isNaN(coresNeeded))
  throw new Error('usage: node scripts/parallel.js [--cores=<n>] <npm script>...');
const run = (name) =>
  new Promise((done) => {
    const started = Date.now(),
      output = [];
    const child = spawn('npm', ['run', '--silent', name], {env: {...process.env, FORCE_COLOR: '1'}});
    let ended = false;
    const end = (failure) => {
      if (ended) return;
      ended = true;
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      process.stdout.write(
        `\n> ${name} (${seconds} s)${failure ? ' FAILED: ' + failure : ''}\n` + Buffer.concat(output),
      );
      done({name, failed: !!failure});
    };
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => output.push(chunk));
    // 'error': it never started (close may not follow); a child killed by a signal closes with code null
    child.on('error', (error) => end(error.message));
    child.on('close', (code, signal) => end(signal ? 'killed by ' + signal : code ? 'exit code ' + code : ''));
  });
const results = [];
if (availableParallelism() >= coresNeeded) results.push(...(await Promise.all(names.map(run))));
else for (const name of names) results.push(await run(name));
const failed = results.filter((r) => r.failed).map((r) => r.name);
if (failed.length) {
  console.error('\nFailed: ' + failed.join(', '));
  process.exitCode = 1;
}
