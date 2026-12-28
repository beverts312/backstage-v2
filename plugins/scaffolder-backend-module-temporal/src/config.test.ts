import { ConfigReader } from '@backstage/config';
import { readTemporalScaffolderConfig } from './config';

const read = (scaffolder?: object) =>
  readTemporalScaffolderConfig(
    new ConfigReader(scaffolder ? { temporal: { scaffolder } } : {}),
  );

describe('readTemporalScaffolderConfig', () => {
  it('allows nothing by default', () => {
    expect(read()).toEqual({
      allow: [],
      maxInputBytes: 262144,
      auditSearchAttributes: false,
    });
  });

  it('reads all settings', () => {
    const config = {
      allow: [
        { namespace: 'a' },
        { namespace: 'b', taskQueue: 'q', workflowType: 'deploy*' },
      ],
      maxInputBytes: 10,
      auditSearchAttributes: true,
    };
    expect(read(config)).toEqual(config);
  });

  it.each([
    [{ allow: [{ taskQueue: 'q' }] }, /allow\[0\]\.namespace/],
    [{ allow: [{ namespace: 'a', taskQueue: '' }] }, /taskQueue/],
    [{ maxInputBytes: 0 }, /maxInputBytes/],
    [{ maxInputBytes: 1.5 }, /maxInputBytes/],
  ])('refuses %j', (config, message) => {
    expect(() => read(config)).toThrow(message);
  });
});
