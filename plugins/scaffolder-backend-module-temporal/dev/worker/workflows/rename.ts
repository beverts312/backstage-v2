import {
  condition,
  defineSignal,
  defineUpdate,
  setHandler,
} from '@temporalio/workflow';

/**
 * Holds a name that the `rename` update changes; an empty one is rejected.
 * Returns the last name on a `finish` signal, or after an hour.
 */
export async function rename(input: { name: string }): Promise<string> {
  let { name } = input;
  let finished = false;

  setHandler(
    defineUpdate<{ from: string; to: string }, [string]>('rename'),
    to => {
      const from = name;
      name = to.trim();
      return { from, to: name };
    },
    {
      validator: to => {
        if (typeof to !== 'string' || !to.trim()) {
          throw new Error('The name must not be empty');
        }
      },
    },
  );
  setHandler(defineSignal('finish'), () => {
    finished = true;
  });

  await condition(() => finished, '1 hour');
  return name;
}
