import { MarkdownContent } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink, EntityRefLinks } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import {
  CalendarEvent,
  EventOccurrence,
} from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';
import { ReactNode, useState } from 'react';
import { calendarApiRef } from '../../api';
import { formatOccurrenceWhen, occurrenceSpan } from '../dates';
import { errorMessage } from '../EventEditor';
import { useCategories } from '../useCategories';
import { useCalendarPermissions } from '../usePermissions';

/** What the details dialog asks the page to do next. */
export type EventDetailsAction =
  | { kind: 'edit-event'; event: CalendarEvent }
  | { kind: 'edit-occurrence'; occurrence: EventOccurrence };

/** The occurrence's time in its own zone, when that differs from the viewer's. */
function eventZoneTime(occurrence: EventOccurrence): string | undefined {
  if (occurrence.allDay) {
    return undefined;
  }
  const { start } = occurrenceSpan(occurrence);
  const inZone = start.setZone(occurrence.timeZone);
  if (inZone.offset === start.offset) {
    return undefined;
  }
  return `${inZone.toLocaleString(DateTime.TIME_SIMPLE)} in ${
    occurrence.timeZone
  }`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Flex gap="2">
      <Text variant="body-small" weight="bold" style={{ minWidth: 96 }}>
        {label}
      </Text>
      <Text variant="body-small" as="div">
        {children}
      </Text>
    </Flex>
  );
}

/**
 * The details of one occurrence, with actions for those who may change
 * events.
 */
export function EventDetails(props: {
  occurrence: EventOccurrence;
  onClose: () => void;
  /** Called after a change made here, so the page reloads. */
  onChanged: () => void;
  onAction: (action: EventDetailsAction) => void;
}) {
  const { occurrence, onClose, onChanged, onAction } = props;
  const calendarApi = useApi(calendarApiRef);
  const { canUpdate, canDelete } = useCalendarPermissions();
  const category = useCategories().byId(occurrence.category);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const zoneTime = eventZoneTime(occurrence);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const editEvent = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onAction({
        kind: 'edit-event',
        event: await calendarApi.getEvent(occurrence.eventId),
      });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={560}>
      <DialogHeader>{occurrence.title}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          {error && (
            <Alert status="danger" title="Something went wrong">
              {error}
            </Alert>
          )}
          <Flex gap="2" align="center" style={{ flexWrap: 'wrap' }}>
            <Text>{formatOccurrenceWhen(occurrence)}</Text>
            {category && <Badge size="small">{category.label}</Badge>}
            {occurrence.recurring && <Badge size="small">Repeats</Badge>}
            {occurrence.modified && (
              <Badge size="small">Changed for this date</Badge>
            )}
          </Flex>
          {zoneTime && (
            <Text variant="body-small" color="secondary">
              {zoneTime}
            </Text>
          )}
          {occurrence.location && (
            <Row label="Location">{occurrence.location}</Row>
          )}
          {occurrence.url && (
            <Row label="Link">
              <Link href={occurrence.url} target="_blank" rel="noopener">
                {occurrence.url}
              </Link>
            </Row>
          )}
          {occurrence.ownerRef && (
            <Row label="Owner">
              <EntityRefLink entityRef={occurrence.ownerRef} />
            </Row>
          )}
          {occurrence.entityRefs.length > 0 && (
            <Row label="Related">
              <EntityRefLinks entityRefs={occurrence.entityRefs} />
            </Row>
          )}
          {occurrence.description && (
            <MarkdownContent content={occurrence.description} />
          )}
          {confirmDelete && (
            <Alert
              status="warning"
              title={
                occurrence.recurring
                  ? 'Delete every date of this event?'
                  : 'Delete this event?'
              }
            >
              This can't be undone.
            </Alert>
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {confirmDelete ? (
          <>
            <Button
              variant="secondary"
              onPress={() => setConfirmDelete(false)}
              isDisabled={busy}
            >
              Keep it
            </Button>
            <Button
              variant="primary"
              destructive
              isDisabled={busy}
              onPress={() =>
                run(() => calendarApi.deleteEvent(occurrence.eventId))
              }
            >
              Delete
            </Button>
          </>
        ) : (
          <>
            {canDelete && (
              <Button
                variant="secondary"
                destructive
                isDisabled={busy}
                onPress={() => setConfirmDelete(true)}
              >
                Delete event
              </Button>
            )}
            {canUpdate && occurrence.recurring && occurrence.modified && (
              <Button
                variant="secondary"
                isDisabled={busy}
                onPress={() =>
                  run(() =>
                    calendarApi.restoreOccurrence(
                      occurrence.eventId,
                      occurrence.originalStart,
                    ),
                  )
                }
              >
                Undo changes to this date
              </Button>
            )}
            {canUpdate && occurrence.recurring && (
              <Button
                variant="secondary"
                isDisabled={busy}
                onPress={() =>
                  run(() =>
                    calendarApi.updateOccurrence(occurrence.eventId, {
                      originalStart: occurrence.originalStart,
                      cancelled: true,
                    }),
                  )
                }
              >
                Cancel this date
              </Button>
            )}
            {canUpdate && occurrence.recurring && (
              <Button
                variant="secondary"
                isDisabled={busy}
                onPress={() =>
                  onAction({ kind: 'edit-occurrence', occurrence })
                }
              >
                Edit this date
              </Button>
            )}
            {canUpdate && (
              <Button variant="primary" isDisabled={busy} onPress={editEvent}>
                {occurrence.recurring ? 'Edit series' : 'Edit'}
              </Button>
            )}
          </>
        )}
      </DialogFooter>
    </Dialog>
  );
}
