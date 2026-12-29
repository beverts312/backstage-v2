import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export interface MediaWorkerConfig {
  temporalAddress: string;
  temporalNamespace: string;
  taskQueue: string;
  /** Such as `http://localhost:7007`. */
  backstageUrl: string;
  backstageToken: string;
  /** Results are written here first. Only one worker may use a folder. */
  workDir: string;
  /** How many files to work on at the same time. */
  jobs: number;
  /** How long a program may work on one result. */
  timeoutMs: number;
  /** The biggest result. */
  maxOutputBytes: number;
}

export function readConfig(
  env: Record<string, string | undefined>,
): MediaWorkerConfig {
  const required = (name: string) => {
    const value = env[name];
    if (!value) {
      throw new Error(`${name} is not set`);
    }
    return value;
  };
  const number = (name: string, fallback: number, max: number) => {
    const value = env[name] ? Number(env[name]) : fallback;
    if (!(value > 0 && value <= max)) {
      throw new Error(`${name} must be a number above 0, and at most ${max}`);
    }
    return value;
  };
  const jobs = number('MEDIA_JOBS', 1, 64);
  if (!Number.isInteger(jobs)) {
    throw new Error('MEDIA_JOBS must be a whole number');
  }
  return {
    temporalAddress: env.TEMPORAL_ADDRESS || 'localhost:7233',
    temporalNamespace: env.TEMPORAL_NAMESPACE || 'default',
    taskQueue: env.MEDIA_TASK_QUEUE || 'media',
    backstageUrl: new URL(required('BACKSTAGE_URL')).href.replace(/\/$/, ''),
    backstageToken: required('BACKSTAGE_TOKEN'),
    workDir: resolve(env.WORK_DIR || join(tmpdir(), 'backstage-media-worker')),
    jobs,
    // Less than the workflow allows, so that this limit is the one that says why.
    timeoutMs: number('MEDIA_TIMEOUT_MINUTES', 360, 23 * 60) * 60_000,
    maxOutputBytes: number('MEDIA_MAX_OUTPUT_GB', 10, 1000) * 1e9,
  };
}
