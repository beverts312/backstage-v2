import { NumericMeasure } from './sensor';

/** @public */
export type TemperatureUnit = 'celsius' | 'fahrenheit';

/** @public */
export const celsiusToFahrenheit = (celsius: number) => (celsius * 9) / 5 + 32;

/** For vendors that give °F, as readings are in °C. @public */
export const fahrenheitToCelsius = (fahrenheit: number) =>
  ((fahrenheit - 32) * 5) / 9;

/** @public */
export interface FormatReadingOptions {
  /** `celsius` by default. */
  temperatureUnit?: TemperatureUnit;
  /** For the decimal point and such. The user's by default. */
  locale?: string;
}

/**
 * A value with its unit, such as `21.5 °C`, `45%` or `1,200 lx`.
 *
 * @public
 */
export function formatReading(
  measure: NumericMeasure,
  value: number,
  options: FormatReadingOptions = {},
): string {
  const { temperatureUnit = 'celsius', locale } = options;
  const format = (amount: number, digits: number) => {
    const factor = 10 ** digits;
    // Adding 0 makes -0 a 0.
    return (Math.round(amount * factor) / factor + 0).toLocaleString(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  };
  switch (measure) {
    case 'temperature':
      return temperatureUnit === 'fahrenheit'
        ? `${format(celsiusToFahrenheit(value), 0)} °F`
        : `${format(value, 1)} °C`;
    case 'humidity':
      return `${format(value, 0)}%`;
    default:
      return `${format(value, 0)} lx`;
  }
}
