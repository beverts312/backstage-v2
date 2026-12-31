import {
  ExtensionBoundary,
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import { BasicPermission } from '@backstage/plugin-permission-common';
import { memo, useEffect } from 'react';
import { z } from 'zod';
import {
  PlanLayerData,
  PlanLayerInput,
  PlanLayerItem,
  UsePlanLayer,
} from './types';

const KIND = 'plan-layer';

/** @public */
export interface PlanLayerReporterProps extends PlanLayerInput {
  /** Has to be stable. Gets nothing once the layer is off or broken. */
  onChange: (data: PlanLayerData | undefined) => void;
}

/** A layer, as the places plugin gets it. @public */
export interface PlanLayer {
  /** Unique, such as `my-plugin/windows`. */
  id: string;
  title: string;
  /** Users without it don't get the layer. */
  permission?: BasicPermission;
  /** Places without an item that it is true for don't get the layer. */
  filter?: (item: PlanLayerItem) => boolean;
  /**
   * Loads and runs the layer, and reports its data. It shows nothing itself
   * but its loading and errors, so whatever happens to it, the plan stays.
   */
  Reporter: (props: PlanLayerReporterProps) => JSX.Element;
}

/** @public */
export interface PlanLayerBlueprintParams {
  /** Its name in the switch above the plan. */
  title: string;
  /**
   * What users need to have the layer in the switch. This is only for show: the
   * backend with the data has to check it too.
   */
  permission?: BasicPermission;
  /**
   * Whether the layer is about an item. If given, the layer is only in the switch of a
   * building or room with such an item, on any of its floors.
   */
  filter?: (item: PlanLayerItem) => boolean;
  /** Gets the hook with its data, when the layer is first turned on. */
  loader: () => Promise<UsePlanLayer>;
}

/** @public */
export const planLayerDataRef = createExtensionDataRef<PlanLayer>().with({
  id: 'places.plan-layer',
});

function createReporter(useLayer: UsePlanLayer) {
  // What it reports renders its parent, which must not render it again, or a
  // hook that makes a new object each time would never stop.
  const Report = memo(({ rooms, items, onChange }: PlanLayerReporterProps) => {
    const data = useLayer({ rooms, items });
    useEffect(() => onChange(data), [data, onChange]);
    useEffect(() => () => onChange(undefined), [onChange]);
    return null;
  });
  return (props: PlanLayerReporterProps) => <Report {...props} />;
}

/**
 * Creates a layer: live data that can be switched on on the floor plans of
 * buildings and rooms.
 *
 * @public
 */
export const PlanLayerBlueprint = createExtensionBlueprint({
  kind: KIND,
  attachTo: { id: 'entity-content:places/plan', input: 'layers' },
  output: [planLayerDataRef],
  dataRefs: { layer: planLayerDataRef },
  configSchema: { title: z.string().optional() },
  *factory(params: PlanLayerBlueprintParams, { node, config }) {
    yield planLayerDataRef({
      id: node.spec.id.replace(`${KIND}:`, ''),
      title: config.title ?? params.title,
      permission: params.permission,
      filter: params.filter,
      Reporter: ExtensionBoundary.lazyComponent(node, () =>
        params.loader().then(createReporter),
      ),
    });
  },
});
