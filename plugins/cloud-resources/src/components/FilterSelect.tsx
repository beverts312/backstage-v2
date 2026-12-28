import { Select } from '@backstage/ui';

/** The value for no filter. */
export const ALL = 'all';

/** The values there are, sorted. */
export const distinct = (values: (string | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort();

/** Picks one of the values to filter by, or all. */
export function FilterSelect(props: {
  label: string;
  values: string[];
  value: string;
  onChange: (value: string) => void;
  display?: (value: string) => string;
}) {
  const { label, values, value, onChange, display = v => v } = props;
  return (
    <Select
      label={label}
      options={[
        { value: ALL, label: `All (${values.length})` },
        ...values.map(v => ({ value: v, label: display(v) })),
      ]}
      value={value}
      onChange={key => onChange(String(key ?? ALL))}
    />
  );
}
