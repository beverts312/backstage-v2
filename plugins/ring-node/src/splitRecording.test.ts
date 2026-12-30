import { splitRecording } from './splitRecording';

const at = (minutes: number) => new Date(minutes * 60_000);

describe('splitRecording', () => {
  it('makes parts of at most 15 minutes, with nothing between them', () => {
    expect(splitRecording(at(1), at(33))).toEqual([
      { start: at(1), end: at(16) },
      { start: at(16), end: at(31) },
      { start: at(31), end: at(33) },
    ]);
    expect(splitRecording(at(0), at(15))).toHaveLength(1);
    expect(splitRecording(at(1), at(1))).toEqual([]);
  });
});
