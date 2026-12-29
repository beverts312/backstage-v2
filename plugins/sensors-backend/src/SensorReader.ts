import { LoggerService } from '@backstage/backend-plugin-api';
import {
  SensorId,
  SensorState,
  isSensorProviderId,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorProvider } from '@beverts312/backstage-plugin-sensors-node';
import { ProviderReader, pollIntervalOf } from './ProviderReader';

export interface SensorReaderOptions {
  logger: LoggerService;
  staleAfterMs: number;
  onChange: (sensors: SensorId[]) => void;
}

/** Keeps the latest state of all sensors, whoever and however many ask. */
export class SensorReader {
  constructor(private readonly readers: Map<string, ProviderReader>) {}

  start() {
    this.readers.forEach(reader => reader.start());
  }

  stop() {
    this.readers.forEach(reader => reader.stop());
  }

  hasProvider(provider: string): boolean {
    return this.readers.has(provider);
  }

  get({ provider, id }: SensorId): SensorState | undefined {
    return this.readers.get(provider)?.get(id);
  }
}

/** The providers that modules add. */
export class SensorProviders {
  private readonly providers = new Map<string, SensorProvider>();

  add(provider: SensorProvider) {
    const { id } = provider;
    if (!isSensorProviderId(id)) {
      throw new TypeError(
        `Sensor provider ID must be up to 24 lowercase letters, digits and dashes: '${id}'`,
      );
    }
    if (this.providers.has(id)) {
      throw new Error(`There are two sensor providers with the ID '${id}'`);
    }
    pollIntervalOf(provider);
    this.providers.set(id, provider);
  }

  createReader(options: SensorReaderOptions): SensorReader {
    const { onChange, ...rest } = options;
    return new SensorReader(
      new Map(
        [...this.providers].map(([provider, implementation]) => [
          provider,
          new ProviderReader(implementation, {
            ...rest,
            onChange: ids => onChange(ids.map(id => ({ provider, id }))),
          }),
        ]),
      ),
    );
  }
}
