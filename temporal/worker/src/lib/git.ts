import { execFile } from 'node:child_process';

export class GitError extends Error {
  constructor(message: string, readonly stderr: string) {
    super(message);
    this.name = 'GitError';
  }
}

export interface GitOptions {
  cwd: string;
  /** Pass it only to commands that talk to GitHub. */
  token?: string;
  signal?: AbortSignal;
}

const basicAuth = (token: string) =>
  Buffer.from(`x-access-token:${token}`).toString('base64');

/** Remove a token, as it is and as git sends it. */
export function redact(text: string, token?: string): string {
  if (!token) return text;
  return text.replaceAll(token, '***').replaceAll(basicAuth(token), '***');
}

function gitEnv(token?: string): NodeJS.ProcessEnv {
  const config: [string, string][] = [
    ['core.hooksPath', '/dev/null'],
    ['credential.helper', ''],
    ['protocol.ext.allow', 'never'],
  ];
  if (token) {
    config.push([
      'http.https://github.com/.extraHeader',
      `Authorization: Basic ${basicAuth(token)}`,
    ]);
  }
  // Built from scratch, so git sees neither this process's secrets nor the
  // user's git config. The token isn't in the arguments or on disk.
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_COUNT: String(config.length),
  };
  config.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  return env as NodeJS.ProcessEnv;
}

/** Run git and return its output, trimmed. */
export function git(args: string[], options: GitOptions): Promise<string> {
  const { cwd, token, signal } = options;
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      { cwd, signal, env: gitEnv(token), maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) {
          resolve(stdout.trim());
        } else if (signal?.aborted) {
          reject(signal.reason);
        } else {
          const detail = redact(stderr.trim() || error.message, token);
          reject(new GitError(`git ${args[0]} failed: ${detail}`, detail));
        }
      },
    );
  });
}
