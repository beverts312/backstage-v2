import { tmpdir } from 'node:os';
import { git, redact } from './git';

const token = 'ghp_secret';
const encoded = Buffer.from(`x-access-token:${token}`).toString('base64');

describe('git', () => {
  it('redacts the token, plain and encoded', () => {
    expect(redact(`a ${token} b ${encoded} c`, token)).toBe('a *** b *** c');
  });

  it('keeps the token out of errors', async () => {
    const error = await git(['clone', `/nowhere/${token}`, 'x'], {
      cwd: tmpdir(),
      token,
    }).catch(e => e);
    expect(error.name).toBe('GitError');
    expect(error.message).toContain('***');
    expect(`${error.message}${error.stderr}${error.stack}`).not.toContain(
      token,
    );
  });

  it('gives git the token only when asked, and none of our environment', async () => {
    const key = 'http.https://github.com/.extraHeader';
    const cwd = tmpdir();
    await expect(git(['config', '--get', key], { cwd, token })).resolves.toBe(
      `Authorization: Basic ${encoded}`,
    );
    await expect(git(['config', '--get', key], { cwd })).rejects.toThrow();
  });
});
