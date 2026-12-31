// Compiles and runs the sample worker, with --server also a Temporal server and a
// fake of the worker that finds social profiles.
// Temporal compiles the workflows itself.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const path = p => fileURLToPath(new URL(p, import.meta.url));
const outfile = path('../../dist/dev-worker/index.cjs');

await build({
  entryPoints: [path('index.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  packages: 'external',
});
const { default: worker } = await import(outfile);
await worker.runWorker(path('workflows/index.ts'), {
  withServer: process.argv.includes('--server'),
  fakeSherlockPath: path('fakeSherlock.ts'),
});
