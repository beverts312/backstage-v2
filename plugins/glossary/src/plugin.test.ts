import { glossaryPlugin } from './plugin';

describe('glossaryPlugin', () => {
  it('has the glossary plugin id', () => {
    expect(glossaryPlugin.pluginId).toBe('glossary');
  });
});
