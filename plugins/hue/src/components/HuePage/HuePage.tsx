import { Content } from '@backstage/core-components';
import { SearchField } from '@backstage/ui';
import { useState } from 'react';
import { HueLights } from '../HueLights';

/**
 * All lights by room, with controls for each light, room and zone.
 *
 * @public
 */
export function HuePage() {
  const [filter, setFilter] = useState('');
  return (
    <Content>
      <HueLights
        filter={filter}
        headingLevel={2}
        search={
          <SearchField
            aria-label="Filter by name"
            placeholder="Filter by light, room or zone"
            value={filter}
            onChange={setFilter}
            style={{ maxWidth: 400 }}
          />
        }
      />
    </Content>
  );
}
