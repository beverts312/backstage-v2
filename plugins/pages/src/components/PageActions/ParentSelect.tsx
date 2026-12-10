import { Select } from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { useMemo } from 'react';
import { parentOptions } from '../PageTree';

/** The select value standing for "no parent". */
export const TOP_LEVEL = '__top__';

/**
 * Picks the page to put a page under, or the top level. The page being
 * moved, if any, and the pages under it are not offered.
 */
export const ParentSelect = ({
  pages,
  movingId,
  value,
  onChange,
}: {
  pages: Page[];
  movingId?: string;
  /** The parent's ID, or `null` for the top level. */
  value: string | null;
  onChange: (parentId: string | null) => void;
}) => {
  const options = useMemo(
    () => [
      { value: TOP_LEVEL, label: 'None (top level)' },
      ...parentOptions(pages, movingId).map(option => ({
        value: option.id,
        label: option.label,
      })),
    ],
    [pages, movingId],
  );
  return (
    <Select
      label="Parent page"
      options={options}
      selectedKey={value ?? TOP_LEVEL}
      onSelectionChange={key =>
        onChange(key === TOP_LEVEL || key === null ? null : String(key))
      }
    />
  );
};
