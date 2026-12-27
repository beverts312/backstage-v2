// Bundles the worker into dist/. Workspace plugins point at their TypeScript
// source, so they are compiled in; Temporal's packages have native code and
// stay in node_modules.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bundleWorkflowCode } from '@temporalio/worker';
import { build } from 'esbuild';

const path = p => fileURLToPath(new URL(`../${p}`, import.meta.url));

await mkdir(path('dist'), { recursive: true });
await build({
  entryPoints: [path('src/index.ts')],
  outfile: path('dist/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  sourcemap: true,
  external: ['@temporalio/*'],
  logLevel: 'info',
});
const { code } = await bundleWorkflowCode({
  workflowsPath: path('src/workflows/index.ts'),
});
await writeFile(path('dist/workflow-bundle.js'), code);
