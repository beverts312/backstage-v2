import { ToggleButton, ToggleButtonGroup } from '@backstage/ui';

/** Buttons to choose one of a few, which scroll if there is no space. */
export function Switch(props: {
  label: string;
  options: { id: string; title: string }[];
  selected: string;
  onChange: (id: string) => void;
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
          onChange(String(id));
        }}
      >
        {options.map(({ id, title }) => (
          <ToggleButton key={id} id={id}>
            {title}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
