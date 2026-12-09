/**
 * The ID of the calendar plugin, shared by its frontend and backend packages.
 *
 * @public
 */
export const CALENDAR_PLUGIN_ID = 'calendar';

/**
 * The longest an event's title may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_TITLE_LENGTH = 200;

/**
 * The longest an event's Markdown description may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_DESCRIPTION_LENGTH = 20_000;

/**
 * The longest an event's location may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_LOCATION_LENGTH = 500;

/**
 * The longest an event's link may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_URL_LENGTH = 2_000;

/**
 * The longest a category ID may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_CATEGORY_LENGTH = 100;

/**
 * The longest an event's recurrence rule may be, in characters.
 *
 * @public
 */
export const MAX_EVENT_RRULE_LENGTH = 500;

/**
 * The most catalog entities an event can be linked to.
 *
 * @public
 */
export const MAX_EVENT_ENTITY_REFS = 20;

/**
 * The longest range of days that one request for occurrences may cover.
 *
 * @public
 */
export const MAX_OCCURRENCE_RANGE_DAYS = 400;

/**
 * The most occurrences one request returns. A range with more is refused, so
 * that a client never silently gets a partial calendar.
 *
 * @public
 */
export const MAX_OCCURRENCES_PER_REQUEST = 2_000;
