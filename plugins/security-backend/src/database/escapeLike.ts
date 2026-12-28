/** For a `like` pattern with `escape '\'`, so that nothing is a wildcard. */
export const escapeLike = (value: string) =>
  value.replace(/[\\%_]/g, c => `\\${c}`);
