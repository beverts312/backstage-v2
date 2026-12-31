import { ToggleButton, ToggleButtonGroup } from '@backstage/ui';

/** Buttons to choose one of a few, which scroll if there is no space. */
export function Choice<T extends string>(props: {
  label: string;
  options: Record<T, string>;
  selected: T;
  onChange: (id: T) => void;
}) {
  const { label, options, selected, onChange } = props;
  return (
    <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
      <ToggleButtonGroup
        aria-label={label}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[selected]}
        onSelectionChange={keys => {
          const [id] = keys;
          onChange(id as T);
        }}
      >
        {Object.entries<string>(options).map(([id, title]) => (
          <ToggleButton key={id} id={id}>
            {title}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
