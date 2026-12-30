import {
  coreExtensionData,
  createExtensionBlueprint,
  createExtensionDataRef,
  ExtensionBoundary,
} from '@backstage/frontend-plugin-api';
import { memo, ReactNode, useEffect, useMemo } from 'react';

/**
 * What a device was last known to do. One that is offline is neither on nor
 * off, as it isn't known what it is now.
 *
 * @public
 */
export type DeviceState = 'on' | 'off' | 'offline';

/** Something on the devices page, with its controls. @public */
export interface Device {
  /** Unique among the devices of the brand. */
  id: string;
  name: string;
  /** What else it can be found by, such as the names of its outlets. */
  otherNames?: string[];
  /** Such as `light` or `power-strip`. Shown as `Light` and `Power strip`. */
  type?: string;
  /**
   * The room by its name in the brand's own app. It is only used if the catalog
   * doesn't say in which place the device is.
   */
  room?: string;
  /** Left out if it isn't known. */
  state?: DeviceState;
  /** Its entity, if there is one, such as `resource:default/desk-lamp`. */
  entityRef?: string;
  /** They follow the live state themselves. The page shows the name. */
  controls: ReactNode;
}

/** All devices of a brand, and what to say of them. @public */
export interface DevicesData {
  /** Left out until they are loaded. */
  devices?: Device[];
  /** What is wrong or missing, such as why the devices could not be loaded. */
  notice?: ReactNode;
  /** Whether the user can see the devices, but not control them. */
  isReadOnly?: boolean;
  /** Something to know about the devices when nothing is wrong. */
  footnote?: string;
}

/**
 * A React hook with the devices of a brand, kept up to date, also their states.
 * It has to return the same object until something changes.
 *
 * @public
 */
export type UseDevices = () => DevicesData;

/** @public */
export interface DevicesReporterProps {
  /** Has to be stable. Gets nothing once the devices are off or broken. */
  onChange: (data: DevicesData | undefined) => void;
}

const reporterDataRef = createExtensionDataRef<
  (props: DevicesReporterProps) => JSX.Element
>().with({ id: 'lights.devices.reporter' });

/**
 * Adds the devices of one brand to the page of the lights plugin, which groups
 * and filters them together with those of other brands. Without the lights
 * plugin, they are not used.
 *
 * @public
 */
export const DevicesBlueprint = createExtensionBlueprint({
  kind: 'devices',
  attachTo: { id: 'page:lights', input: 'devices' },
  output: [coreExtensionData.title, reporterDataRef],
  dataRefs: { reporter: reporterDataRef },
  *factory(
    params: {
      /** The name of the brand. */
      brand: string;
      /** Gets the hook with the devices. */
      loader: () => Promise<UseDevices>;
    },
    { node },
  ) {
    const createReporter = (useDevices: UseDevices) => {
      // What it reports renders its parent, which must not render it again.
      const Report = memo(({ onChange }: DevicesReporterProps) => {
        const data = useDevices();
        const isolated = useMemo(
          () => ({
            ...data,
            // The page shows these, but they are still this extension's, and one
            // that breaks must not take the others with it.
            devices: data.devices?.map(device => ({
              ...device,
              controls: (
                <ExtensionBoundary node={node}>
                  {device.controls}
                </ExtensionBoundary>
              ),
            })),
          }),
          [data],
        );
        useEffect(() => onChange(isolated), [isolated, onChange]);
        useEffect(() => () => onChange(undefined), [onChange]);
        return null;
      });
      return (props: DevicesReporterProps) => <Report {...props} />;
    };
    yield coreExtensionData.title(params.brand);
    yield reporterDataRef(
      ExtensionBoundary.lazyComponent(node, () =>
        params.loader().then(createReporter),
      ),
    );
  },
});
