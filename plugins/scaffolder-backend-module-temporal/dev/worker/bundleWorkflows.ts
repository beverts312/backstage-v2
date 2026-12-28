import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** For tests. Bundle in a new process: Temporal's bundler can't run inside Jest. */
export async function bundleWorkflows() {
  const out = join(tmpdir(), `sample-workflows-${process.pid}.js`);
  const script = `
    const { bundleWorkflowCode } = require('@temporalio/worker');
    const [workflowsPath, out] = process.argv.slice(1);
    bundleWorkflowCode({ workflowsPath }).then(({ code }) =>
      require('node:fs').writeFileSync(out, code));`;
  await promisify(execFile)(
    process.execPath,
    ['-e', script, require.resolve('./workflows/index.ts'), out],
    { cwd: __dirname },
  );
  const code = await readFile(out, 'utf8');
  await rm(out);
  return { code };
}
