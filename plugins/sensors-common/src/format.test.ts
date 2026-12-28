import {
  celsiusToFahrenheit,
  fahrenheitToCelsius,
  formatReading,
} from './format';

describe('temperature conversion', () => {
  it.each([
    [0, 32],
    [100, 212],
    [-40, -40],
    [21.5, 70.7],
  ])('%s °C is %s °F', (celsius, fahrenheit) => {
    expect(celsiusToFahrenheit(celsius)).toBeCloseTo(fahrenheit);
    expect(fahrenheitToCelsius(fahrenheit)).toBeCloseTo(celsius);
  });
});

describe('formatReading', () => {
  const locale = 'en-US';

  it('has the unit of each measure', () => {
    expect(formatReading('temperature', 21.46, { locale })).toBe('21.5 °C');
    expect(formatReading('temperature', 21, { locale })).toBe('21.0 °C');
    expect(formatReading('humidity', 44.6, { locale })).toBe('45%');
    expect(formatReading('light', 1200, { locale })).toBe('1,200 lx');
  });

  it('shows °F if asked', () => {
    expect(
      formatReading('temperature', 21.5, {
        locale,
        temperatureUnit: 'fahrenheit',
      }),
    ).toBe('71 °F');
  });

  it('has no minus for zero', () => {
    expect(formatReading('temperature', -0.04, { locale })).toBe('0.0 °C');
    expect(formatReading('temperature', -0.06, { locale })).toBe('-0.1 °C');
  });

  it('follows the locale', () => {
    expect(formatReading('temperature', 21.5, { locale: 'de' })).toBe(
      '21,5 °C',
    );
  });
});
