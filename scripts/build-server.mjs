import { build } from 'esbuild';
await build({
  entryPoints: ['server/index.ts'], outfile: 'dist/server.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external', target: 'node20',
});
console.log('server built → dist/server.mjs');
