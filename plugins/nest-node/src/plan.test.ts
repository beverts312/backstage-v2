import { NestStateChange } from '@beverts312/backstage-plugin-nest-common';
import recorded from '../docs/official-api/devices-list.json';
import { ApiTraits, TRAITS } from './google';
import { toThermostat } from './mapping';
import { mergeChanges, planChange } from './plan';

const recordedTraits = recorded.devices[0].traits as ApiTraits;
const inMode = (mode: string, setpoint: object): ApiTraits => ({
  ...recordedTraits,
  [TRAITS.mode]: { ...recordedTraits[TRAITS.mode], mode },
  [TRAITS.setpoint]: { ...setpoint },
});
const HEAT = inMode('HEAT', { heatCelsius: 18 });
const COOL = inMode('COOL', { coolCelsius: 24 });
const OFF = inMode('OFF', {});
const ECO: ApiTraits = {
  ...recordedTraits,
  [TRAITS.eco]: { ...recordedTraits[TRAITS.eco], mode: 'MANUAL_ECO' },
  [TRAITS.setpoint]: {},
};

const plan = (change: NestStateChange, traits = recordedTraits) =>
  planChange(change, toThermostat('id', traits, 'Hall'), traits, {
    minCelsius: 10,
    maxCelsius: 30,
  }).map(({ command, params }) => [
    command.replace('sdm.devices.commands.', ''),
    params,
  ]);

const SETPOINT = 'ThermostatTemperatureSetpoint';

describe('planChange', () => {
  it('sets the temperature that the mode uses', () => {
    expect(plan({ heatCelsius: 20 }, HEAT)).toEqual([
      [`${SETPOINT}.SetHeat`, { heatCelsius: 20 }],
    ]);
    expect(plan({ coolCelsius: 22 }, COOL)).toEqual([
      [`${SETPOINT}.SetCool`, { coolCelsius: 22 }],
    ]);
  });

  it('keeps the other temperature in heat-cool', () => {
    expect(plan({ heatCelsius: 20 })).toEqual([
      [`${SETPOINT}.SetRange`, { heatCelsius: 20, coolCelsius: 24.011658 }],
    ]);
    expect(() => plan({ heatCelsius: 25 })).toThrow(/has to cool to a higher/);
  });

  it('first makes it possible to set a temperature', () => {
    expect(plan({ eco: false, mode: 'heat', heatCelsius: 20 }, ECO)).toEqual([
      ['ThermostatEco.SetMode', { mode: 'OFF' }],
      ['ThermostatMode.SetMode', { mode: 'HEAT' }],
      [`${SETPOINT}.SetHeat`, { heatCelsius: 20 }],
    ]);
  });

  it('turns eco on last', () => {
    expect(plan({ eco: true, mode: 'heat' })).toEqual([
      ['ThermostatMode.SetMode', { mode: 'HEAT' }],
      ['ThermostatEco.SetMode', { mode: 'MANUAL_ECO' }],
    ]);
  });

  it('sends nothing for what is so already', () => {
    expect(plan({ eco: false, mode: 'heat-cool' })).toEqual([]);
  });

  it.each<[string, NestStateChange, ApiTraits, RegExp]>([
    ['in eco', { heatCelsius: 20 }, ECO, /is in eco. Set eco to false/],
    ['with eco', { eco: true, heatCelsius: 20 }, HEAT, /is in eco/],
    ['when off', { heatCelsius: 20 }, OFF, /in the mode off/],
    ['heating in cool', { heatCelsius: 20 }, COOL, /in the mode cool/],
    ['cooling in heat', { coolCelsius: 20 }, HEAT, /in the mode heat/],
    [
      'one of two in a new mode',
      { mode: 'heat-cool', heatCelsius: 20 },
      HEAT,
      /Set both/,
    ],
    ['too cold', { heatCelsius: 9.9 }, HEAT, /from 10 to 30 °C/],
    ['too warm', { heatCelsius: 30.1 }, HEAT, /from 10 to 30 °C/],
  ])('refuses a temperature %s', (_, change, traits, message) => {
    expect(() => plan(change, traits)).toThrow(message);
  });

  it('allows the limits as thermostats round them', () => {
    expect(plan({ heatCelsius: 9.9953 }, HEAT)).toHaveLength(1);
  });

  it('refuses what the thermostat does not have', () => {
    const heatOnly: ApiTraits = {
      ...HEAT,
      [TRAITS.mode]: { mode: 'HEAT', availableModes: ['HEAT', 'OFF'] },
      [TRAITS.eco]: undefined,
    };
    expect(() => plan({ mode: 'cool' }, heatOnly)).toThrow(/support the mode/);
    expect(() => plan({ eco: true }, heatOnly)).toThrow(/support eco/);
  });
});

describe('mergeChanges', () => {
  it.each<[NestStateChange, NestStateChange, NestStateChange]>([
    [{ heatCelsius: 19 }, { heatCelsius: 20 }, { heatCelsius: 20 }],
    [
      { heatCelsius: 19 },
      { coolCelsius: 25 },
      { heatCelsius: 19, coolCelsius: 25 },
    ],
    [{ mode: 'heat' }, { heatCelsius: 20 }, { mode: 'heat', heatCelsius: 20 }],
    // A temperature for before has no meaning after these.
    [{ heatCelsius: 20 }, { mode: 'cool' }, { mode: 'cool' }],
    [{ eco: false, heatCelsius: 20 }, { eco: true }, { eco: true }],
  ])('merges %j and %j', (first, second, merged) => {
    expect(mergeChanges(first, second)).toEqual(merged);
  });
});
