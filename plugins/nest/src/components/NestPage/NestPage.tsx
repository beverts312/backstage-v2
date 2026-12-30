import { Content } from '@backstage/core-components';
import { SearchField } from '@backstage/ui';
import { useState } from 'react';
import { NestThermostats } from '../NestThermostats';

/**
 * All thermostats, with their readings and controls.
 *
 * @public
 */
export function NestPage() {
  const [filter, setFilter] = useState('');
  return (
    <Content>
      <NestThermostats
        filter={filter}
        headingLevel={2}
        search={
          <SearchField
            aria-label="Filter by name or room"
            placeholder="Filter by name or room"
            value={filter}
            onChange={setFilter}
            style={{ maxWidth: 400 }}
          />
        }
      />
    </Content>
  );
}
