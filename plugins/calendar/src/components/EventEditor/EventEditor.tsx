import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Select,
  Switch,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  CalendarEvent,
  MAX_EVENT_DESCRIPTION_LENGTH,
} from '@beverts312/backstage-plugin-calendar-common';
import { ResponseError } from '@backstage/errors';
import { useMemo, useState } from 'react';
import { calendarApiRef } from '../../api';
import { DateTimeInput, FieldError } from '../fields';
import { useCategories } from '../useCategories';
import { useOwnerOptions } from './useOwnerOptions';
import {
  EventFormErrors,
  EventFormValues,
  Repeat,
  timeZoneOptions,
  validateEvent,
} from './values';

/** The message of an error from the API or elsewhere. */
export function errorMessage(error: unknown): string {
  if (error instanceof ResponseError) {
    return error.body.error?.message || error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

const REPEAT_OPTIONS: Array<{ id: Repeat; label: string }> = [
  { id: 'none', label: 'Does not repeat' },
  { id: 'DAILY', label: 'Every day' },
  { id: 'WEEKLY', label: 'Every week' },
  { id: 'MONTHLY', label: 'Every month' },
  { id: 'YEARLY', label: 'Every year' },
  { id: 'custom', label: 'Custom rule' },
];

export interface EventEditorProps {
  initial: EventFormValues;
  /** The event being edited; a new event is created without it. */
  event?: CalendarEvent;
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
}

/** A dialog for creating an event or editing a whole series. */
export function EventEditor(props: EventEditorProps) {
  const { initial, event, onClose, onSaved } = props;
  const calendarApi = useApi(calendarApiRef);
  const { categories } = useCategories();
  const owners = useOwnerOptions(initial.ownerRef || undefined);
  const timeZones = useMemo(
    () => timeZoneOptions(initial.timeZone).map(id => ({ id, label: id })),
    [initial.timeZone],
  );

  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<EventFormErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  const categoryIds = categories.length ? categories.map(c => c.id) : undefined;
  const set = (patch: Partial<EventFormValues>) => {
    const next = { ...values, ...patch };
    setValues(next);
    if (submitted) {
      setErrors(validateEvent(next, categoryIds).errors);
    }
  };

  const save = async () => {
    setSubmitted(true);
    const { input, errors: found } = validateEvent(values, categoryIds);
    setErrors(found);
    if (!input) {
      return;
    }
    setSaving(true);
    setSaveError(undefined);
    try {
      onSaved(
        event
          ? await calendarApi.updateEvent(event.id, input)
          : await calendarApi.createEvent(input),
      );
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = (event?.exceptions.length ?? 0) > 0;

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={640}>
      <DialogHeader>{event ? 'Edit event' : 'New event'}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          {saveError && (
            <Alert status="danger" title="Could not save the event">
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

          <Switch
            label="All day"
            isSelected={values.allDay}
            onChange={allDay => set({ allDay })}
          />
          <Flex gap="3" align="start">
            <DateTimeInput
              label={values.allDay ? 'First day' : 'Start date'}
              type="date"
              isRequired
              value={values.startDate}
              onChange={startDate =>
                set({
                  startDate,
                  // Keep a one-day event one day long while picking dates.
                  ...(values.endDate === values.startDate
                    ? { endDate: startDate }
                    : {}),
                })
              }
              error={errors.startDate}
            />
            {!values.allDay && (
              <DateTimeInput
                label="Start time"
                type="time"
                isRequired
                value={values.startTime}
                onChange={startTime => set({ startTime })}
              />
            )}
            <DateTimeInput
              label={values.allDay ? 'Last day' : 'End date'}
              type="date"
              isRequired
              value={values.endDate}
              onChange={endDate => set({ endDate })}
              error={errors.endDate}
            />
            {!values.allDay && (
              <DateTimeInput
                label="End time"
                type="time"
                isRequired
                value={values.endTime}
                onChange={endTime => set({ endTime })}
              />
            )}
          </Flex>
          <Combobox
            label="Time zone"
            description="The event keeps its local time in this zone, also across daylight saving changes."
            options={timeZones}
            search
            selectedKey={values.timeZone}
            onSelectionChange={key => key && set({ timeZone: String(key) })}
          />
          <FieldError message={errors.timeZone} />

          <Flex gap="3" align="end">
            <Select
              label="Repeats"
              selectedKey={values.repeat}
              onSelectionChange={key => set({ repeat: key as Repeat })}
              options={REPEAT_OPTIONS}
            />
            {values.repeat !== 'none' && values.repeat !== 'custom' && (
              <DateTimeInput
                label="Until (optional)"
                type="date"
                value={values.until}
                onChange={until => set({ until })}
              />
            )}
          </Flex>
          {values.repeat === 'custom' && (
            <TextField
              label="Recurrence rule"
              description="An RFC 5545 RRULE, e.g. FREQ=MONTHLY;BYDAY=1MO for the first Monday of every month."
              value={values.customRule}
              onChange={customRule => set({ customRule })}
            />
          )}
          <FieldError message={errors.repeat} />
          {hasChanges && (
            <Text variant="body-small" color="secondary">
              This event has changed or cancelled dates. Changes to dates the
              new schedule no longer has are dropped when you save.
            </Text>
          )}

          <TextAreaField
            label="Description"
            description={`Markdown. ${values.description.length} of ${MAX_EVENT_DESCRIPTION_LENGTH} characters.`}
            value={values.description}
            onChange={description => set({ description })}
          />
          <FieldError message={errors.description} />
          <Flex gap="3">
            <TextField
              label="Location"
              value={values.location}
              onChange={location => set({ location })}
            />
            <TextField
              label="Link"
              description="A video call or page for the event"
              type="url"
              value={values.url}
              onChange={url => set({ url })}
            />
          </Flex>
          <FieldError message={errors.location ?? errors.url} />
          <Flex gap="3">
            {categories.length > 0 && (
              <Select
                label="Category"
                selectedKey={values.category}
                onSelectionChange={key => set({ category: String(key ?? '') })}
                options={[
                  { id: '', label: 'None' },
                  ...categories.map(c => ({ id: c.id, label: c.label })),
                ]}
              />
            )}
            <Combobox
              label="Owner"
              description="Optional. The user or group the event belongs to."
              options={owners}
              search
              selectedKey={values.ownerRef || null}
              onSelectionChange={key =>
                set({ ownerRef: key ? String(key) : '' })
              }
            />
          </Flex>
          <FieldError message={errors.category ?? errors.ownerRef} />
          <TextField
            label="Related catalog entities"
            description="Optional. Entity refs separated by commas, e.g. component:orders, system:shop."
            value={values.entityRefs}
            onChange={entityRefs => set({ entityRefs })}
          />
          <FieldError message={errors.entityRefs} />
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onPress={save} isDisabled={saving}>
          {event ? 'Save' : 'Create event'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
