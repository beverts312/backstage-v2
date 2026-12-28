/** What Google's Smart Device Management API answers, as far as it is used. */
export type ApiTraits = Record<string, Record<string, unknown> | undefined>;

export interface ApiDevice {
  /** `enterprises/<project>/devices/<device ID>` */
  name: string;
  type: string;
  traits?: ApiTraits;
  parentRelations?: Array<{ parent?: string; displayName?: string }>;
}

export interface ApiCommand {
  command: string;
  params: Record<string, unknown>;
}

/** A message from the Pub/Sub topic. */
export interface ApiEvent {
  timestamp?: string;
  resourceUpdate?: { name?: string; traits?: ApiTraits };
  relationUpdate?: { type?: string };
}

export const THERMOSTAT_TYPE = 'sdm.devices.types.THERMOSTAT';

export const TRAITS = {
  info: 'sdm.devices.traits.Info',
  connectivity: 'sdm.devices.traits.Connectivity',
  humidity: 'sdm.devices.traits.Humidity',
  temperature: 'sdm.devices.traits.Temperature',
  settings: 'sdm.devices.traits.Settings',
  mode: 'sdm.devices.traits.ThermostatMode',
  eco: 'sdm.devices.traits.ThermostatEco',
  hvac: 'sdm.devices.traits.ThermostatHvac',
  setpoint: 'sdm.devices.traits.ThermostatTemperatureSetpoint',
} as const;

export const deviceIdOf = (name: string) =>
  name.slice(name.lastIndexOf('/') + 1);
