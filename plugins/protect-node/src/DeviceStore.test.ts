import messages from '../docs/official-api/sensor-messages.json';
import sensors from '../docs/official-api/sensors.json';
import { DeviceStore } from './DeviceStore';
import { EventLog } from './EventLog';

it('follows a real sensor that was moved and then held over steam', () => {
  const events = new EventLog(() => {});
  const store = new DeviceStore('home', events);
  // It was read afterwards, so put back what the messages change.
  const [sensor] = sensors;
  const stats = { ...sensor.stats, humidity: { value: 15, status: 'neutral' } };
  store.load([{ ...sensor, stats, tamperingDetectedAt: null }]);
  const state = () => store.list(true)[0].state;
  expect(store.list(true)[0].measures).not.toContain('contact');
  expect(state()).toMatchObject({
    connected: true,
    humidity: 15,
    motion: { detected: false },
    leak: { detected: false },
    batteryPercent: 94,
  });
  expect(state().tamperedAt).toBeUndefined();

  const seen = messages.map(({ subscription, message }) => {
    if (subscription === 'devices') {
      store.apply(message);
    } else {
      events.apply(message.item);
    }
    return state().motion?.detected;
  });
  expect(seen[0]).toBe(true);
  expect(seen.at(-1)).toBe(false);
  expect(state()).toMatchObject({
    humidity: 18,
    tamperedAt: '2027-01-01T04:58:34.999Z',
  });
});
