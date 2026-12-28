import { toCelsius, toDisplayTemperature } from './units';

describe('temperature units', () => {
  // As recorded from a thermostat in Fahrenheit.
  it.each([
    [17.926147, 64],
    [18.481703, 65],
    [24.011658, 75],
    [9.9953, 50],
  ])('shows %d °C as %d °F', (celsius, fahrenheit) => {
    expect(toDisplayTemperature(celsius, 'fahrenheit')).toBe(fahrenheit);
  });

  it('shows Celsius in half degrees', () => {
    expect(toDisplayTemperature(19.2, 'celsius')).toBe(19);
    expect(toDisplayTemperature(19.3, 'celsius')).toBe(19.5);
  });

  it('gives back what was shown', () => {
    for (let value = 45; value <= 95; value++) {
      expect(
        toDisplayTemperature(toCelsius(value, 'fahrenheit'), 'fahrenheit'),
      ).toBe(value);
    }
    expect(toCelsius(20.5, 'celsius')).toBe(20.5);
  });
});
