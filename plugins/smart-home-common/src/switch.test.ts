import { applySwitchChange, normalizeSwitchChange } from './switch';

describe('normalizeSwitchChange', () => {
  it('leaves out what is undefined', () => {
    expect(
      Object.keys(normalizeSwitchChange({ on: false, outlet: undefined })),
    ).toEqual(['on']);
    expect(normalizeSwitchChange({ on: true, outlet: 2 })).toEqual({
      on: true,
      outlet: 2,
    });
  });

  it.each([
    [{}, /Nothing to change/],
    [{ outlet: 1 }, /Nothing to change/],
    [{ on: true, outlet: 0 }, /outlet must be/],
    [{ on: true, outlet: 1.5 }, /outlet must be/],
    [{ on: 'yes' }, /on must be true or false/],
    [{ on: true, brightness: 20 }, /Unknown switch state: brightness/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeSwitchChange(change as any)).toThrow(message);
  });
});

describe('applySwitchChange', () => {
  const outlet = (number: number, on: boolean) => ({
    outlet: number,
    name: `Outlet ${number}`,
    on,
    protected: false,
  });
  const strip = {
    on: true,
    protected: false,
    outlets: [outlet(1, true), outlet(2, false)],
  };

  it('switches something without outlets', () => {
    expect(
      applySwitchChange({ on: false, protected: false }, { on: true }),
    ).toEqual({ on: true, protected: false });
  });

  it('switches one outlet, and is on while any is', () => {
    expect(applySwitchChange(strip, { on: true, outlet: 2 })).toEqual({
      ...strip,
      outlets: [outlet(1, true), outlet(2, true)],
    });
    expect(applySwitchChange(strip, { on: false, outlet: 1 })).toEqual({
      ...strip,
      on: false,
      outlets: [outlet(1, false), outlet(2, false)],
    });
  });

  it('switches every outlet', () => {
    expect(applySwitchChange(strip, { on: true }).outlets).toEqual([
      outlet(1, true),
      outlet(2, true),
    ]);
  });
});
