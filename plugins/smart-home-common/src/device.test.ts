import {
  applyDeviceChange,
  DeviceChange,
  DeviceState,
  isTamperedRecently,
  normalizeDeviceChange,
  queueDeviceChange,
} from './device';

describe('normalizeDeviceChange', () => {
  it('normalizes the change of its capability', () => {
    expect(normalizeDeviceChange({ light: { brightness: 40 } })).toEqual({
      light: { on: true, brightness: 40 },
    });
    expect(normalizeDeviceChange({ switch: { on: false } })).toEqual({
      switch: { on: false },
    });
    expect(normalizeDeviceChange({ thermostat: { eco: true } })).toEqual({
      thermostat: { eco: true },
    });
  });

  it.each([
    [{}, /must have one of light, switch, thermostat/],
    [{ camera: {} }, /must have one of/],
    [{ light: { on: true }, switch: { on: true } }, /nothing else/],
    [{ light: null }, /light must be an object/],
    [{ switch: true }, /switch must be an object/],
    [{ switch: {} }, /Nothing to change/],
    [{ light: { fan: 1 } }, /Unknown light state: fan/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeDeviceChange(change as any)).toThrow(message);
  });
});

describe('queueDeviceChange', () => {
  const queueAll = (...changes: DeviceChange[]) =>
    changes.reduce<DeviceChange[]>(queueDeviceChange, []);

  it('merges changes of the same capability', () => {
    expect(
      queueAll(
        { light: { brightness: 1 } },
        { light: { brightness: 2 } },
        { light: { color: '#ff0000' } },
      ),
    ).toEqual([{ light: { brightness: 2, color: '#ff0000' } }]);
    expect(
      queueAll(
        { thermostat: { mode: 'heat' } },
        { thermostat: { heatCelsius: 20 } },
      ),
    ).toEqual([{ thermostat: { mode: 'heat', heatCelsius: 20 } }]);
  });

  it('keeps those of different outlets and capabilities', () => {
    const changes: DeviceChange[] = [
      { switch: { on: true, outlet: 1 } },
      { switch: { on: true, outlet: 2 } },
      { light: { on: true } },
    ];
    expect(queueAll(...changes)).toEqual(changes);
  });

  it('ends with what was asked last for each outlet', () => {
    expect(
      queueAll(
        { switch: { on: true, outlet: 1 } },
        { switch: { on: true, outlet: 2 } },
        { switch: { on: false } },
        { switch: { on: true, outlet: 1 } },
        { switch: { on: false, outlet: 1 } },
      ),
    ).toEqual([
      { switch: { on: false } },
      { switch: { on: false, outlet: 1 } },
    ]);
  });
});

describe('applyDeviceChange', () => {
  const state: DeviceState = {
    reachable: true,
    light: { on: false, brightness: 5 },
    switch: { on: false, protected: false },
    thermostat: { mode: 'heat', heatCelsius: 20 },
  };

  it('only changes its capability', () => {
    expect(applyDeviceChange(state, { light: { brightness: 9 } })).toEqual({
      ...state,
      light: { on: true, brightness: 9 },
    });
    expect(applyDeviceChange(state, { switch: { on: true } })).toEqual({
      ...state,
      switch: { on: true, protected: false },
    });
    expect(
      applyDeviceChange(state, { thermostat: { heatCelsius: 21 } }),
    ).toEqual({ ...state, thermostat: { mode: 'heat', heatCelsius: 21 } });
  });

  it.each<DeviceChange>([
    { light: { on: true } },
    { switch: { on: true } },
    { thermostat: { eco: true } },
  ])('leaves what is not known unknown for %j', change => {
    expect(applyDeviceChange({ reachable: true }, change)).toEqual({
      reachable: true,
    });
  });
});

it.each([
  [{}, false],
  [{ isTampered: false, tamperedAt: '2027-01-02T11:00:00Z' }, false],
  [{ isTampered: true }, true],
  [{ isTampered: true, tamperedAt: 'unknown' }, true],
  [{ isTampered: true, tamperedAt: '2027-01-01T12:00:01Z' }, true],
  [{ isTampered: true, tamperedAt: '2027-01-01T12:00:00Z' }, false],
  // The clock of the console can be ahead.
  [{ isTampered: true, tamperedAt: '2027-01-02T12:00:02Z' }, true],
])('knows whether %j is recent', (diagnostics, expected) => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  expect(isTamperedRecently(diagnostics, now)).toBe(expected);
});
