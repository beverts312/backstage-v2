import { withTimeout } from './withTimeout';

describe('withTimeout', () => {
  it('gives what is in time, or its error', async () => {
    await expect(withTimeout(() => 1, 100)).resolves.toBe(1);
    await expect(
      withTimeout(() => {
        throw new Error('no');
      }, 100),
    ).rejects.toThrow('no');
  });

  it('stops waiting, and hands over what comes later', async () => {
    const onLate = jest.fn();
    let answer!: (value: string) => void;
    const slow = new Promise<string>(resolve => {
      answer = resolve;
    });
    await expect(withTimeout(() => slow, 10, onLate)).rejects.toThrow(
      'No answer in 0.01 seconds',
    );
    answer('late');
    await new Promise(resolve => {
      setImmediate(resolve);
    });
    expect(onLate).toHaveBeenCalledWith('late');
  });
});
