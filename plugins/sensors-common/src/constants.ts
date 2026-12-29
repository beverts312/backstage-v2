/** The ID of the sensors plugin. @public */
export const SENSORS_PLUGIN_ID = 'sensors';

/**
 * The signals channel that tells what changed. Its messages are `SensorsEvent`s,
 * and only go to members of `sensors.admins` and `sensors.readers`.
 *
 * @public
 */
export const SENSORS_SIGNALS_CHANNEL = 'sensors';

/** The most entities to ask about in one request. @public */
export const MAX_SENSORS_PER_REQUEST = 200;
