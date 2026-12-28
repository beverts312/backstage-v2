import recorded from '../docs/official-api/devices-list.json';
import { ApiTraits, TRAITS } from './google';
import { toState, toThermostat } from './mapping';

const traits = recorded.devices[0].traits as ApiTraits;

describe('mapping', () => {
  it('reads the recorded thermostat', () => {
    expect(toThermostat('id', traits, 'Example room')).toEqual({
      type: 'thermostat',
      deviceId: 'id',
      name: 'Example room',
      room: 'Example room',
      scale: 'fahrenheit',
      modes: ['heat', 'cool', 'heat-cool', 'off'],
      eco: true,
    });
    expect(toState(traits)).toEqual({
      reachable: true,
      temperatureCelsius: 19.199997,
      humidityPercent: 23,
      mode: 'heat-cool',
      eco: false,
      hvac: 'off',
      heatCelsius: 17.926147,
      coolCelsius: 24.011658,
    });
  });

  it('prefers the name from the app, and always has one', () => {
    const named = { ...traits, [TRAITS.info]: { customName: ' Hallway ' } };
    expect(toThermostat('id', named, 'Example room').name).toBe('Hallway');
    expect(toThermostat('id', {}, undefined)).toEqual({
      type: 'thermostat',
      deviceId: 'id',
      name: 'Nest thermostat',
      scale: 'celsius',
      modes: [],
      eco: false,
    });
  });

  it('gives the temperatures that count now', () => {
    const inMode = (mode: string) =>
      toState({ ...traits, [TRAITS.mode]: { mode } });
    expect(inMode('HEAT')).not.toHaveProperty('coolCelsius');
    expect(inMode('COOL')).not.toHaveProperty('heatCelsius');
    expect(inMode('OFF')).not.toHaveProperty('heatCelsius');
    expect(
      toState({
        ...traits,
        [TRAITS.eco]: { ...traits[TRAITS.eco], mode: 'MANUAL_ECO' },
        [TRAITS.setpoint]: {},
      }),
    ).toMatchObject({ eco: true, heatCelsius: 9.9953, coolCelsius: 25.945282 });
  });

  it('leaves out what is not reported or not known', () => {
    expect(toState({})).toEqual({ reachable: true });
    expect(
      toState({
        [TRAITS.connectivity]: { status: 'OFFLINE' },
        [TRAITS.mode]: { mode: 'SOMETHING_NEW' },
        [TRAITS.temperature]: { ambientTemperatureCelsius: 'warm' },
      }),
    ).toEqual({ reachable: false });
  });
});
