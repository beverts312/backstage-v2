import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export interface WorkerConfig {
  temporalAddress: string;
  temporalNamespace: string;
  githubToken: string;
  backstage?: { url: string; token?: string };
  /** Checkouts live here. Only one worker process may use a folder. */
  workDir: string;
  importsDir: string;
  gitAuthor: { name: string; email: string };
}

export function readConfig(
  env: Record<string, string | undefined>,
): WorkerConfig {
  if (!env.GITHUB_TOKEN) {
    throw new Error('Set GITHUB_TOKEN');
  }
  return {
    temporalAddress: env.TEMPORAL_ADDRESS || 'localhost:7233',
    temporalNamespace: env.TEMPORAL_NAMESPACE || 'default',
    githubToken: env.GITHUB_TOKEN,
    backstage: env.BACKSTAGE_URL
      ? {
          url: env.BACKSTAGE_URL.replace(/\/+$/, ''),
          token: env.BACKSTAGE_TOKEN || undefined,
        }
      : undefined,
    workDir: resolve(
      env.WORK_DIR || join(tmpdir(), 'backstage-temporal-worker'),
    ),
    importsDir: resolve(env.IMPORTS_DIR || 'config/imports'),
    gitAuthor: {
      name: env.GIT_AUTHOR_NAME || 'Backstage',
      email: env.GIT_AUTHOR_EMAIL || 'backstage@localhost',
    },
  };
}
