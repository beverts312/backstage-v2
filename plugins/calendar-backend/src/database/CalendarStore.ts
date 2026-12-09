import {
  CalendarEvent,
  EventException,
  OccurrenceOverrides,
  ParsedEventInput,
  ParsedOccurrenceExceptionInput,
} from '@beverts312/backstage-plugin-calendar-common';
import { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { eventBounds, isSeriesOccurrence } from '../recurrence';

const EVENTS = 'calendar_events';
const ENTITIES = 'calendar_event_entities';
const EXCEPTIONS = 'calendar_event_exceptions';

/** Filters for {@link CalendarStore.listEventsInRange}. */
export interface EventRangeQuery {
  from: Date;
  to: Date;
  category?: string;
  entityRef?: string;
}

/** Storage for company events. */
export interface CalendarStore {
  createEvent(
    input: ParsedEventInput,
    actorRef: string,
  ): Promise<CalendarEvent>;
  /** A live event, or undefined if there is none with this ID. */
  getEvent(id: string): Promise<CalendarEvent | undefined>;
  /**
   * Replaces an event. Changes to single occurrences that no longer match an
   * occurrence of the new series are dropped. Undefined if there is no such
   * live event.
   */
  updateEvent(
    id: string,
    input: ParsedEventInput,
    actorRef: string,
  ): Promise<CalendarEvent | undefined>;
  /** Soft-deletes an event. False if there was no such live event. */
  deleteEvent(id: string, actorRef: string): Promise<boolean>;
  /**
   * Live events that may have occurrences in the range. The caller expands
   * them and checks each occurrence; this only narrows the search.
   */
  listEventsInRange(query: EventRangeQuery): Promise<CalendarEvent[]>;
  /** Cancels or changes one occurrence, replacing an earlier change to it. */
  putException(
    id: string,
    exception: ParsedOccurrenceExceptionInput,
    actorRef: string,
  ): Promise<CalendarEvent | undefined>;
  /** Removes the change to one occurrence. */
  deleteException(
    id: string,
    originalStart: string,
    actorRef: string,
  ): Promise<CalendarEvent | undefined>;
}

type DbTimestamp = Date | string | number;

type EventRow = {
  id: string;
  title: string;
  description: string;
  all_day: boolean | number;
  event_start: string;
  event_end: string;
  time_zone: string;
  rrule: string | null;
  range_start: DbTimestamp;
  range_end: DbTimestamp | null;
  location: string | null;
  url: string | null;
  category: string | null;
  owner_ref: string | null;
  created_by: string;
  updated_by: string;
  created_at: DbTimestamp;
  updated_at: DbTimestamp;
  deleted_at: DbTimestamp | null;
};

type EntityRow = { event_id: string; entity_ref: string; position: number };

type ExceptionRow = {
  event_id: string;
  original_start: string;
  cancelled: boolean | number;
  overrides: string | null;
};

function toIso(value: DbTimestamp): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function toException(row: ExceptionRow): EventException {
  return {
    originalStart: row.original_start,
    cancelled: Boolean(row.cancelled),
    overrides: row.overrides
      ? (JSON.parse(row.overrides) as OccurrenceOverrides)
      : null,
  };
}

function toEvent(
  row: EventRow,
  entityRefs: string[],
  exceptions: EventException[],
): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    allDay: Boolean(row.all_day),
    start: row.event_start,
    end: row.event_end,
    timeZone: row.time_zone,
    rrule: row.rrule,
    location: row.location,
    url: row.url,
    category: row.category,
    ownerRef: row.owner_ref,
    entityRefs,
    exceptions,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/** The columns of an event that come from its input. */
function inputColumns(input: ParsedEventInput) {
  return {
    title: input.title,
    description: input.description,
    all_day: input.allDay,
    event_start: input.start,
    event_end: input.end,
    time_zone: input.timeZone,
    rrule: input.rrule,
    location: input.location,
    url: input.url,
    category: input.category,
    owner_ref: input.ownerRef,
  };
}

function rangeColumns(
  event: Pick<CalendarEvent, 'allDay' | 'start' | 'end' | 'timeZone' | 'rrule'>,
  exceptions: EventException[],
) {
  const bounds = eventBounds({ ...event, exceptions });
  return { range_start: bounds.start, range_end: bounds.end ?? null };
}

/** A {@link CalendarStore} in the plugin's database. */
export class DatabaseCalendarStore implements CalendarStore {
  static async create(options: { knex: Knex }): Promise<DatabaseCalendarStore> {
    return new DatabaseCalendarStore(options.knex);
  }

  private constructor(private readonly knex: Knex) {}

  async createEvent(
    input: ParsedEventInput,
    actorRef: string,
  ): Promise<CalendarEvent> {
    const id = randomUUID();
    const now = new Date();
    await this.knex.transaction(async tx => {
      await tx<EventRow>(EVENTS).insert({
        id,
        ...inputColumns(input),
        ...rangeColumns(input, []),
        created_by: actorRef,
        updated_by: actorRef,
        created_at: now,
        updated_at: now,
      });
      await this.writeEntities(tx, id, input.entityRefs);
    });
    return (await this.getEvent(id))!;
  }

  async getEvent(id: string): Promise<CalendarEvent | undefined> {
    const [event] = await this.loadEvents(this.knex, q => q.where('id', id));
    return event;
  }

  async updateEvent(
    id: string,
    input: ParsedEventInput,
    actorRef: string,
  ): Promise<CalendarEvent | undefined> {
    const updated = await this.knex.transaction(async tx => {
      const [current] = await this.loadEvents(tx, q =>
        this.lock(q.where('id', id)),
      );
      if (!current) {
        return false;
      }

      // Keep a change only while its occurrence is still in the series and
      // the event is still the same kind (dated or timed).
      const kept = input.rrule
        ? current.exceptions.filter(
            exception =>
              current.allDay === input.allDay &&
              isSeriesOccurrence(input, exception.originalStart),
          )
        : [];
      const dropped = current.exceptions.filter(e => !kept.includes(e));
      if (dropped.length > 0) {
        await tx(EXCEPTIONS)
          .where('event_id', id)
          .whereIn(
            'original_start',
            dropped.map(e => e.originalStart),
          )
          .delete();
      }

      await tx<EventRow>(EVENTS)
        .where('id', id)
        .update({
          ...inputColumns(input),
          ...rangeColumns(input, kept),
          updated_by: actorRef,
          updated_at: new Date(),
        });
      await tx(ENTITIES).where('event_id', id).delete();
      await this.writeEntities(tx, id, input.entityRefs);
      return true;
    });
    return updated ? this.getEvent(id) : undefined;
  }

  async deleteEvent(id: string, actorRef: string): Promise<boolean> {
    const now = new Date();
    const count = await this.knex<EventRow>(EVENTS)
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now, updated_at: now, updated_by: actorRef });
    return count > 0;
  }

  async listEventsInRange(query: EventRangeQuery): Promise<CalendarEvent[]> {
    return this.loadEvents(this.knex, q => {
      q.where('range_start', '<', query.to).andWhere(inner =>
        inner.whereNull('range_end').orWhere('range_end', '>', query.from),
      );
      if (query.category) {
        q.andWhere('category', query.category);
      }
      if (query.entityRef) {
        q.whereIn(
          'id',
          this.knex(ENTITIES)
            .select('event_id')
            .where('entity_ref', query.entityRef),
        );
      }
      return q;
    });
  }

  async putException(
    id: string,
    exception: ParsedOccurrenceExceptionInput,
    actorRef: string,
  ): Promise<CalendarEvent | undefined> {
    return this.changeExceptions(id, actorRef, async (tx, current) => {
      await tx(EXCEPTIONS)
        .where({ event_id: id, original_start: exception.originalStart })
        .delete();
      await tx<ExceptionRow>(EXCEPTIONS).insert({
        event_id: id,
        original_start: exception.originalStart,
        cancelled: exception.cancelled,
        overrides: exception.overrides
          ? JSON.stringify(exception.overrides)
          : null,
      });
      return [
        ...current.exceptions.filter(
          e => e.originalStart !== exception.originalStart,
        ),
        {
          originalStart: exception.originalStart,
          cancelled: exception.cancelled,
          overrides: exception.overrides,
        },
      ];
    });
  }

  async deleteException(
    id: string,
    originalStart: string,
    actorRef: string,
  ): Promise<CalendarEvent | undefined> {
    return this.changeExceptions(id, actorRef, async (tx, current) => {
      await tx(EXCEPTIONS)
        .where({ event_id: id, original_start: originalStart })
        .delete();
      return current.exceptions.filter(e => e.originalStart !== originalStart);
    });
  }

  /**
   * Runs a change to an event's exceptions in a transaction, then updates
   * its range, since a moved occurrence can widen it.
   */
  private async changeExceptions(
    id: string,
    actorRef: string,
    change: (
      tx: Knex.Transaction,
      current: CalendarEvent,
    ) => Promise<EventException[]>,
  ): Promise<CalendarEvent | undefined> {
    const changed = await this.knex.transaction(async tx => {
      const [current] = await this.loadEvents(tx, q =>
        this.lock(q.where('id', id)),
      );
      if (!current) {
        return false;
      }
      const exceptions = await change(tx, current);
      await tx<EventRow>(EVENTS)
        .where('id', id)
        .update({
          ...rangeColumns(current, exceptions),
          updated_by: actorRef,
          updated_at: new Date(),
        });
      return true;
    });
    return changed ? this.getEvent(id) : undefined;
  }

  /**
   * Locks the selected rows until the transaction ends. SQLite has no row
   * locks; it serialises write transactions instead.
   */
  private lock(query: Knex.QueryBuilder): Knex.QueryBuilder {
    return String(this.knex.client.config.client).includes('sqlite')
      ? query
      : query.forUpdate();
  }

  private async writeEntities(
    tx: Knex.Transaction,
    eventId: string,
    entityRefs: string[],
  ) {
    if (entityRefs.length > 0) {
      await tx<EntityRow>(ENTITIES).insert(
        entityRefs.map((entity_ref, position) => ({
          event_id: eventId,
          entity_ref,
          position,
        })),
      );
    }
  }

  /** Loads live events with their entities and exceptions. */
  private async loadEvents(
    db: Knex | Knex.Transaction,
    filter: (query: Knex.QueryBuilder) => Knex.QueryBuilder,
  ): Promise<CalendarEvent[]> {
    const rows: EventRow[] = await filter(
      db<EventRow>(EVENTS).select('*').whereNull('deleted_at'),
    ).orderBy('range_start');
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map(row => row.id);

    const entities: EntityRow[] = [];
    const exceptions: ExceptionRow[] = [];
    // Keeps each IN list well under database parameter limits.
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      entities.push(
        ...(await db<EntityRow>(ENTITIES)
          .whereIn('event_id', chunk)
          .orderBy('position')),
      );
      exceptions.push(
        ...(await db<ExceptionRow>(EXCEPTIONS)
          .whereIn('event_id', chunk)
          .orderBy('original_start')),
      );
    }

    const group = <T extends { event_id: string }, U>(
      items: T[],
      map: (item: T) => U,
    ) => {
      const byEvent = new Map<string, U[]>();
      for (const item of items) {
        const list = byEvent.get(item.event_id) ?? [];
        list.push(map(item));
        byEvent.set(item.event_id, list);
      }
      return byEvent;
    };
    const entityRefs = group(entities, row => row.entity_ref);
    const eventExceptions = group(exceptions, toException);

    return rows.map(row =>
      toEvent(
        row,
        entityRefs.get(row.id) ?? [],
        eventExceptions.get(row.id) ?? [],
      ),
    );
  }
}
