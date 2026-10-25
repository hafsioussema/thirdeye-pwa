import { cp, mkdir, readFile, writeFile, symlink, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

// This copy and its database are isolated from the running development application.
const root = process.cwd();
const target = resolve(root, '.browser-app');
await mkdir(target, { recursive: true });
for (const dir of ['src', 'messages', 'public', 'scripts']) await cp(resolve(root, dir), resolve(target, dir), { recursive: true });
for (const file of ['package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'postcss.config.mjs']) await cp(resolve(root, file), resolve(target, file));
try { await access(resolve(target, 'node_modules')); } catch { await symlink(resolve(root, 'node_modules'), resolve(target, 'node_modules')); }
const env = (await readFile(resolve(root, '.env.test'), 'utf8')).replace(/^MONGODB_URI=.*$/m, 'MONGODB_URI=mongodb://127.0.0.1:27017/thirdeye_browser_test');
await writeFile(resolve(target, '.env'), env);
let child;
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; child?.kill(signal); });
// Next can stop once for its upgrade advisory. Allow one retry, preserving any real failure.
for (let attempt = 0; attempt < 2 && !stopping; attempt++) {
  const code = await new Promise(resolveExit => {
    child = spawn(process.execPath, [resolve(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '--port', '3100'], { cwd: target, stdio: 'inherit' });
    child.once('exit', code => resolveExit(code));
  });
  if (code === 0 || stopping) break;
  if (attempt === 1) process.exitCode = code ?? 1;
}
