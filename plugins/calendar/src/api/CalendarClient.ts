import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  CalendarEvent,
  DefaultApiClient,
  EventInput,
  EventOccurrence,
  ListOccurrences,
  OccurrenceExceptionInput,
  TypedResponse,
} from '@beverts312/backstage-plugin-calendar-common';
import { CalendarApi, ListOccurrencesQuery } from './CalendarApi';

async function parse<T>(response: TypedResponse<T>): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link CalendarApi}, using the client generated from the
 * calendar backend's OpenAPI spec.
 *
 * @public
 */
export class CalendarClient implements CalendarApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listOccurrences(
    query: ListOccurrencesQuery,
  ): Promise<EventOccurrence[]> {
    const from = query.from.toISOString();
    // The generated type renames `from` to `_from`, but the URL template
    // still reads `from`, so both are passed.
    const request = {
      query: {
        _from: from,
        from,
        to: query.to.toISOString(),
        ...(query.category ? { category: query.category } : {}),
        ...(query.entityRef ? { entityRef: query.entityRef } : {}),
      },
    } as ListOccurrences;
    return (await parse(await this.client.listOccurrences(request))).items;
  }

  async getEvent(eventId: string): Promise<CalendarEvent> {
    return parse(await this.client.getEvent({ path: { eventId } }));
  }

  async createEvent(input: EventInput): Promise<CalendarEvent> {
    return parse(await this.client.createEvent({ body: input }));
  }

  async updateEvent(
    eventId: string,
    input: EventInput,
  ): Promise<CalendarEvent> {
    return parse(
      await this.client.updateEvent({ path: { eventId }, body: input }),
    );
  }

  async deleteEvent(eventId: string): Promise<void> {
    const response = await this.client.deleteEvent({ path: { eventId } });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
  }

  async updateOccurrence(
    eventId: string,
    input: OccurrenceExceptionInput,
  ): Promise<CalendarEvent> {
    return parse(
      await this.client.updateOccurrence({ path: { eventId }, body: input }),
    );
  }

  async restoreOccurrence(
    eventId: string,
    originalStart: string,
  ): Promise<CalendarEvent> {
    return parse(
      await this.client.restoreOccurrence({
        path: { eventId },
        query: { originalStart },
      }),
    );
  }
}
