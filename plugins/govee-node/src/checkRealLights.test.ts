import { spawn } from 'child_process';
import { resolve } from 'path';
import { FAKE_GOVEE, FakeGovee, RunningFakeGovee } from './testUtils';

const SCRIPT = resolve(__dirname, '../scripts/check-real-lights.mjs');

async function run(args: string[], env: Record<string, string>) {
  const child = spawn(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH, GOVEE_CHECK_SPEED: '10', ...env } as any,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', data => {
    stdout += data;
  });
  child.stderr.on('data', data => {
    stderr += data;
  });
  const code = await new Promise(done => {
    child.on('close', done);
  });
  return { code, stdout, stderr, report: stdout && JSON.parse(stdout) };
}

describe('check-real-lights', () => {
  let fake: FakeGovee;
  let cloud: RunningFakeGovee;
  beforeEach(async () => {
    fake = new FakeGovee({ rateLimit: false, stateDelayMs: 300 });
    cloud = await fake.listen();
  });
  afterEach(() => cloud.close());

  const cloudEnv = () => ({
    GOVEE_API_KEY: FAKE_GOVEE.apiKey,
    GOVEE_CHECK_API_URL: `${cloud.url}/router/api/v1`,
  });

  it('reports on the lights without changing anything', async () => {
    const { code, report, stdout, stderr } = await run([], cloudEnv());
    expect(stderr).toContain('TV backlight (H6199)');
    expect(code).toBe(0);
    expect(report.lights[0]).toMatchObject({
      light: 1,
      model: 'H6199',
      sendsEvents: false,
      state: { status: 200, values: { powerSwitch: 1, brightness: 50 } },
    });
    expect(fake.commands).toEqual([]);
    // It is meant to be shared.
    expect(stdout).not.toMatch(/AA:BB|TV backlight/);
    expect(stdout).not.toContain(FAKE_GOVEE.apiKey);
  });

  it('measures a change in the cloud, and undoes it', async () => {
    const { report } = await run(['--change', 'tv backlight'], cloudEnv());
    expect(report.change).toMatchObject({
      light: 1,
      command: { status: 200 },
      stateKnownAfterSeconds: expect.any(Number),
    });
    expect(fake.commands).toHaveLength(2);
    expect(JSON.stringify(fake.commands[1])).toContain('50');
  });

  it('explains what is wrong, without the key', async () => {
    const wrong = await run([], {
      ...cloudEnv(),
      GOVEE_API_KEY: 'secret-key',
    });
    expect(wrong).toMatchObject({ code: 1, stdout: '' });
    expect(wrong.stderr).toBe('Error: Govee refused the API key\n');
    const missing = await run([], {});
    expect(missing.stderr).toBe('Error: GOVEE_API_KEY is not set\n');
    const usage = await run(['--nope'], cloudEnv());
    expect(usage.stderr).toMatch(/^Error: .*--nope/);
  });
});
