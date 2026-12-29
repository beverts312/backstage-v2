import { useApi } from '@backstage/frontend-plugin-api';
import { Combobox } from '@backstage/ui';
import { useCallback, useEffect, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { PolicyState } from '@beverts312/backstage-plugin-security-common';
import { FILTER_STYLE } from './filters';

const MAX_OPTIONS = 50;

/** Chooses a policy. There can be more than a thousand, so the backend searches. */
export function PolicyPicker(props: {
  label: string;
  placeholder: string;
  /** Only policies in these states. Has to be the same object each time. */
  states: PolicyState[];
  /** The ID of a policy, or empty. */
  value: string;
  onChange: (value: string, name: string) => void;
}) {
  const { label: title, placeholder, states, value, onChange } = props;
  const securityApi = useApi(securityApiRef);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  // Its name is known if it was chosen here, but not if it is from the URL.
  const [picked, setPicked] = useState<{ id: string; label: string }>();
  const isPicked = picked?.id === value;
  const fetched = useLoad(
    useCallback(
      async () =>
        value && !isPicked ? securityApi.getPolicy(value) : undefined,
      [securityApi, value, isPicked],
    ),
  ).value;
  let label = value;
  if (isPicked) {
    label = picked.label;
  } else if (fetched?.id.toLowerCase() === value.toLowerCase()) {
    label = fetched.name;
  }

  // All of them, rather than only the chosen one, when it opens again.
  const search = text === label ? '' : text.trim().slice(0, 200);
  useEffect(() => {
    const timer = setTimeout(() => setQ(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Without them there are still the other filters, so an error isn't shown.
  const found = useLoad(
    useCallback(
      () =>
        securityApi.listPolicies({
          state: states,
          limit: MAX_OPTIONS,
          ...(q && { q }),
        }),
      [securityApi, states, q],
    ),
  );
  return (
    <Combobox
      label={title}
      placeholder={placeholder}
      style={FILTER_STYLE}
      search={{ mode: 'server' }}
      options={{
        items: (found.value?.items ?? []).map(policy => ({
          id: policy.id,
          label: policy.name,
          description: policy.id,
        })),
        filterText: text,
        setFilterText: next => {
          setText(next);
          // The combobox doesn't do this by itself.
          if (!next && value) {
            onChange('', '');
          }
        },
        loadingState: found.isLoading ? 'filtering' : 'idle',
        loadMore: () => {},
      }}
      value={value ? { id: value, label } : null}
      onChange={option => {
        setPicked(option ?? undefined);
        onChange(option?.id ?? '', option?.label ?? '');
      }}
    />
  );
}

const ENABLED: PolicyState[] = ['enabled'];

/** For lists of findings, as only enabled policies have any. */
export const PolicyFilter = (props: {
  value: string;
  onChange: (value: string) => void;
}) => (
  <PolicyPicker label="Policy" placeholder="All" states={ENABLED} {...props} />
);
