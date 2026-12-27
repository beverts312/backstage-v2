import { Content } from '@backstage/core-components';
import { SearchField } from '@backstage/ui';
import { useState } from 'react';
import { GoveeLights } from '../GoveeLights';

/**
 * All lights, with their controls.
 *
 * @public
 */
export function GoveePage() {
  const [filter, setFilter] = useState('');
  return (
    <Content>
      <GoveeLights
        filter={filter}
        headingLevel={2}
        search={
          <SearchField
            aria-label="Filter by name"
            placeholder="Filter by name"
            value={filter}
            onChange={setFilter}
            style={{ maxWidth: 400 }}
          />
        }
      />
    </Content>
  );
}
