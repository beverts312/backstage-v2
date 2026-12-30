import { Content } from '@backstage/core-components';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import {
  DevicesData,
  DevicesReporterProps,
} from '@beverts312/backstage-plugin-lights-react';
import { ComponentType, useCallback, useMemo, useState } from 'react';
import { filterDevices, groupDevices, toListing } from '../listing';
import { usePlaces } from '../usePlaces';
import { useView } from '../useView';
import { DeviceGroups } from './DeviceGroups';
import { isFiltered, Toolbar } from './Toolbar';

export interface Brand {
  id: string;
  title: string;
  /** Shows nothing but its loading and errors. */
  Reporter: ComponentType<DevicesReporterProps>;
}

type Reports = Record<string, DevicesData | undefined>;

function Reporter(props: {
  brand: Brand;
  onReport: (id: string, data: DevicesData | undefined) => void;
}) {
  const { brand, onReport } = props;
  const { id } = brand;
  const onChange = useCallback(
    (data: DevicesData | undefined) => onReport(id, data),
    [id, onReport],
  );
  return <brand.Reporter onChange={onChange} />;
}

/** The devices of all brands, to group and filter together. */
export function DevicesPage(props: { brands: Brand[] }) {
  const { brands } = props;
  const [reports, setReports] = useState<Reports>({});
  const onReport = useCallback(
    (id: string, data: DevicesData | undefined) =>
      setReports(previous => ({ ...previous, [id]: data })),
    [],
  );
  const places = usePlaces();
  const { grouping, filters, setView } = useView();

  const { placesOf } = places;
  const devices = useMemo(
    () =>
      toListing(
        brands.map(({ id, title }) => ({
          id,
          brand: title,
          devices: reports[id]?.devices ?? [],
        })),
        placesOf ?? new Map(),
      ),
    [brands, reports, placesOf],
  );

  if (!brands.length) {
    return (
      <Content>
        <Text color="secondary">
          No installed plugin adds devices to this page.
        </Text>
      </Content>
    );
  }

  const shown = filterDevices(devices, filters);
  const isShown = ({ title }: Brand) =>
    !filters.brand.length || filters.brand.includes(title);
  const isLoading =
    places.isLoading ||
    brands.some(({ id }) => {
      const report = reports[id];
      return report && !report.devices && !report.notice;
    });
  const readOnly = brands.filter(
    brand =>
      isShown(brand) &&
      reports[brand.id]?.isReadOnly &&
      reports[brand.id]?.devices?.length,
  );
  return (
    <Content>
      <Flex direction="column" gap="6">
        {!places.isLoading && devices.length > 0 && (
          <Toolbar
            devices={devices}
            grouping={grouping}
            filters={filters}
            onChange={setView}
          />
        )}
        {brands.map(brand => (
          <Reporter key={brand.id} brand={brand} onReport={onReport} />
        ))}
        {brands.filter(isShown).map(({ id, title }) => {
          const notice = reports[id]?.notice;
          return (
            notice && (
              <Flex
                key={id}
                direction="column"
                gap="2"
                role="group"
                aria-label={`About ${title}`}
              >
                <Text weight="bold">{title}</Text>
                {notice}
              </Flex>
            )
          );
        })}
        {places.error && (
          <Alert
            status="warning"
            icon
            role="status"
            title="Could not load in which rooms the devices are"
            description={`Only rooms from the apps of the brands are shown. ${places.error.message}`}
          />
        )}
        {readOnly.length > 0 && (
          <Text color="secondary">
            You can see these devices, but not control them:{' '}
            {readOnly.map(({ title }) => title).join(', ')}.
          </Text>
        )}
        {isLoading && (
          <div role="status" aria-label="Loading">
            <Skeleton height={160} />
          </div>
        )}
        {!places.isLoading && (
          <>
            {isFiltered(filters) && devices.length > 0 && (
              <Text color="secondary" role="status">
                {shown.length
                  ? `${shown.length} of ${devices.length} devices`
                  : 'No device matches.'}
              </Text>
            )}
            <DeviceGroups
              groups={groupDevices(shown, grouping)}
              grouping={grouping}
            />
            {brands.map(({ id, title }) => {
              const footnote = reports[id]?.footnote;
              return (
                footnote &&
                shown.some(({ brand }) => brand === title) && (
                  <Text key={id} variant="body-small" color="secondary">
                    {title}: {footnote}
                  </Text>
                )
              );
            })}
          </>
        )}
      </Flex>
    </Content>
  );
}
