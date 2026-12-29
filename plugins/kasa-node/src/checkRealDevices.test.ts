import { spawn } from 'child_process';
import { resolve } from 'path';
import { FakeKasaDevice } from './testUtils/FakeKasaDevice';
import { stripSysinfo } from './testUtils/sysinfo';

const SCRIPT = resolve(__dirname, '../scripts/check-real-devices.mjs');

async function run(stub: FakeKasaDevice, ...args: string[]) {
  const child = spawn(process.execPath, [SCRIPT, '127.0.0.1', ...args], {
    env: {
      PATH: process.env.PATH,
      KASA_CHECK_PORT: String(stub.address.port),
      KASA_CHECK_SPEED: '50',
    } as any,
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
  return { code, stdout, stderr };
}

describe('check-real-devices', () => {
  let strip: FakeKasaDevice;
  beforeEach(async () => {
    strip = await FakeKasaDevice.start(stripSysinfo('32'));
  });
  afterEach(() => strip.close());

  it('reports without changing anything, or saying whose it is', async () => {
    const { code, stdout, stderr } = await run(strip);
    expect(stderr).toContain('Device 32 (HS300(US))');
    expect(code).toBe(0);
    expect(JSON.parse(stdout).devices[0]).toMatchObject({
      needsLogin: false,
      sysinfo: { model: 'HS300(US)', alias: 'Device' },
    });
    expect(strip.commands).toEqual([]);
    expect(stdout).not.toMatch(/Device 32|Outlet 32|123456|:53:|320000|127\.0/);
  });

  it('switches an outlet only when told to, and puts it back', async () => {
    const refused = await run(strip, '--switch', '127.0.0.1/2');
    expect(refused).toMatchObject({ code: 1, stdout: '' });
    expect(strip.commands).toEqual([]);
    const { stdout } = await run(strip, '--switch', '127.0.0.1/2', '--yes');
    expect(JSON.parse(stdout).switch.result).toMatchObject({
      isKnownAtOnce: true,
      othersUnchanged: true,
    });
    expect(strip.commands).toHaveLength(2);
    expect(strip.info.children.map((c: any) => c.state)).toEqual([0, 0, 0]);
  });
});
