import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  CalendarEvent,
  EventOccurrence,
} from '@beverts312/backstage-plugin-calendar-common';
import { useState } from 'react';
import { calendarApiRef } from '../../api';
import { formatOccurrenceWhen } from '../dates';
import { DateTimeInput, FieldError } from '../fields';
import { errorMessage } from './EventEditor';
import {
  OccurrenceFormValues,
  occurrenceToValues,
  validateOccurrence,
} from './values';

/** A dialog for changing one occurrence of a recurring event. */
export function OccurrenceEditor(props: {
  occurrence: EventOccurrence;
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
}) {
  const { occurrence, onClose, onSaved } = props;
  const calendarApi = useApi(calendarApiRef);
  const [values, setValues] = useState(() => occurrenceToValues(occurrence));
  const [errors, setErrors] = useState<
    Partial<Record<keyof OccurrenceFormValues, string>>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const set = (patch: Partial<OccurrenceFormValues>) =>
    setValues(v => ({ ...v, ...patch }));

  const save = async () => {
    const { overrides, errors: found } = validateOccurrence(occurrence, values);
    setErrors(found);
    if (!overrides) {
      return;
    }
    setSaving(true);
    setSaveError(undefined);
    try {
      onSaved(
        await calendarApi.updateOccurrence(occurrence.eventId, {
          originalStart: occurrence.originalStart,
          overrides,
        }),
      );
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={560}>
      <DialogHeader>Edit this date only</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          <Text variant="body-small" color="secondary">
            Changes apply to {formatOccurrenceWhen(occurrence)} only. Times are
            in {occurrence.timeZone}.
          </Text>
          {saveError && (
            <Alert status="danger" title="Could not save the change">
              {saveError}
            </Alert>
          )}
          <TextField
            label="Title"
            isRequired
            value={values.title}
            onChange={title => set({ title })}
          />
          <FieldError message={errors.title} />
          <Flex gap="3" align="start">
            <DateTimeInput
              label={occurrence.allDay ? 'First day' : 'Start date'}
              type="date"
              value={values.startDate}
              onChange={startDate => set({ startDate })}
              error={errors.startDate}
            />
            {!occurrence.allDay && (
              <DateTimeInput
                label="Start time"
                type="time"
                value={values.startTime}
                onChange={startTime => set({ startTime })}
              />
            )}
            <DateTimeInput
              label={occurrence.allDay ? 'Last day' : 'End date'}
              type="date"
              value={values.endDate}
              onChange={endDate => set({ endDate })}
              error={errors.endDate}
            />
            {!occurrence.allDay && (
              <DateTimeInput
                label="End time"
                type="time"
                value={values.endTime}
                onChange={endTime => set({ endTime })}
              />
            )}
          </Flex>
          <TextAreaField
            label="Description"
            value={values.description}
            onChange={description => set({ description })}
          />
          <Flex gap="3">
            <TextField
              label="Location"
              value={values.location}
              onChange={location => set({ location })}
            />
            <TextField
              label="Link"
              type="url"
              value={values.url}
              onChange={url => set({ url })}
            />
          </Flex>
          <FieldError message={errors.location ?? errors.url} />
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onPress={save} isDisabled={saving}>
          Save
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
