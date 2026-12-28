import { Button, DatePicker, Flex, Select, TextField } from '@backstage/ui';
import { TemporalWorkflowStatus } from '@beverts312/backstage-plugin-temporal-common';
import { getLocalTimeZone, parseAbsolute } from '@internationalized/date';
import { CSSProperties, useState } from 'react';
import { STATUSES } from './format';
import { RunFilter } from './runFilter';

const STATUS_OPTIONS = Object.entries(STATUSES).map(([id, { label }]) => ({
  id,
  label,
}));

/** Two next to each other on a phone. */
const FIELD: CSSProperties = { flex: '1 1 150px' };

function TimeField(props: {
  label: string;
  value?: string;
  onChange: (value?: string) => void;
}) {
  const { label, value, onChange } = props;
  const timeZone = getLocalTimeZone();
  return (
    <DatePicker
      label={label}
      granularity="minute"
      hideTimeZone
      // For the time zone, also while it is empty.
      placeholderValue={parseAbsolute(
        `${new Date().toISOString().slice(0, 10)}T00:00:00Z`,
        timeZone,
      ).set({ hour: 0, minute: 0 })}
      value={value ? parseAbsolute(value, timeZone) : null}
      onChange={date => onChange(date?.toDate(timeZone).toISOString())}
    />
  );
}

/**
 * Filters for workflow runs, which only apply on submit: IDs and times are of
 * no use half typed.
 */
export function RunFilterForm(props: {
  filter: RunFilter;
  onApply: (filter: RunFilter) => void;
}) {
  const { filter, onApply } = props;
  const [draft, setDraft] = useState(filter);
  const set = (change: RunFilter) => setDraft({ ...draft, ...change });
  const isEmpty = !Object.values({ ...filter, ...draft }).some(
    value => value?.length,
  );

  return (
    <form
      aria-label="Filter workflow runs"
      onSubmit={event => {
        event.preventDefault();
        onApply(draft);
      }}
    >
      <Flex gap="3" align="end" style={{ flexWrap: 'wrap' }}>
        <Select
          label="Status"
          selectionMode="multiple"
          style={FIELD}
          placeholder="Any"
          options={STATUS_OPTIONS}
          value={draft.status ?? []}
          onChange={keys => set({ status: keys as TemporalWorkflowStatus[] })}
        />
        <TextField
          label="Workflow type"
          size="small"
          style={FIELD}
          value={draft.workflowType ?? ''}
          onChange={workflowType => set({ workflowType })}
        />
        <TextField
          label="Workflow ID starts with"
          size="small"
          style={FIELD}
          value={draft.workflowId ?? ''}
          onChange={workflowId => set({ workflowId })}
        />
        <TextField
          label="Task queue"
          size="small"
          style={FIELD}
          value={draft.taskQueue ?? ''}
          onChange={taskQueue => set({ taskQueue })}
        />
        <TextField
          label="Schedule ID"
          size="small"
          style={FIELD}
          value={draft.scheduleId ?? ''}
          onChange={scheduleId => set({ scheduleId })}
        />
        <TimeField
          label="Started after"
          value={draft.startedAfter}
          onChange={startedAfter => set({ startedAfter })}
        />
        <TimeField
          label="Started before"
          value={draft.startedBefore}
          onChange={startedBefore => set({ startedBefore })}
        />
        <Flex gap="2">
          <Button type="submit" variant="primary">
            Apply
          </Button>
          <Button
            variant="tertiary"
            isDisabled={isEmpty}
            onPress={() => {
              setDraft({});
              onApply({});
            }}
          >
            Clear
          </Button>
        </Flex>
      </Flex>
    </form>
  );
}
