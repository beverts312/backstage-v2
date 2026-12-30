import { Content } from '@backstage/core-components';
import { SearchField } from '@backstage/ui';
import { useState } from 'react';
import { KasaDevices } from '../KasaDevices';

/**
 * All Kasa devices, with their controls.
 *
 * @public
 */
export function KasaPage() {
  const [filter, setFilter] = useState('');
  return (
    <Content>
      <KasaDevices
        filter={filter}
        headingLevel={2}
        search={
          <SearchField
            aria-label="Search by name"
            placeholder="Search by name"
            value={filter}
            onChange={setFilter}
            style={{ flex: '1 1 240px', maxWidth: 400 }}
          />
        }
      />
    </Content>
  );
}
