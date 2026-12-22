// Runs the game server (3001) and Vite (5173) together. Open http://localhost:5173
import { spawn } from 'node:child_process';
import { context } from 'esbuild';

let child;
const ctx = await context({
  entryPoints: ['server/index.ts'], outfile: 'dist/server.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external',
  plugins: [{
    name: 'restart',
    setup(b) {
      b.onEnd((r) => {
        if (r.errors.length) return;
        child?.kill();
        child = spawn('node', ['dist/server.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: '3001' } });
      });
    },
  }],
});
await ctx.watch();
spawn('npx', ['vite'], { stdio: 'inherit', shell: true }).on('exit', () => { child?.kill(); process.exit(); });
