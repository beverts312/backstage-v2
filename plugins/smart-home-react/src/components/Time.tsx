import { ago } from '../ago';

/** How long ago something was, and when exactly on hover. */
export function Time({ at }: { at: string }) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? (
    <>{ago(at)}</>
  ) : (
    <time dateTime={at} title={date.toLocaleString()}>
      {ago(at)}
    </time>
  );
}
