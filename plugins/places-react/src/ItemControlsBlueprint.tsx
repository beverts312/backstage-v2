import {
  ExtensionBoundary,
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import { BasicPermission } from '@backstage/plugin-permission-common';
import { PlanLayerItem } from './types';

const KIND = 'item-controls';

/** @public */
export interface ItemControlsProps {
  /** What was clicked on the plan. */
  item: PlanLayerItem;
}

/** Controls, as the places plugin gets them. @public */
export interface ItemControls {
  /** Unique, such as `my-plugin/windows`. */
  id: string;
  /** Whether they are for an item. */
  filter: (item: PlanLayerItem) => boolean;
  /** Users without it don't get the controls. */
  permission?: BasicPermission;
  Controls: (props: ItemControlsProps) => JSX.Element;
}

/** @public */
export interface ItemControlsBlueprintParams {
  /** Which items they are for, such as by their type and annotations. */
  filter: (item: PlanLayerItem) => boolean;
  /**
   * What users need to get them. This is only for show: the backend has to check
   * it too.
   */
  permission?: BasicPermission;
  /** Gets the component, when it is first needed. The overlay shows the name. */
  loader: () => Promise<(props: ItemControlsProps) => JSX.Element | null>;
}

/** @public */
export const itemControlsDataRef = createExtensionDataRef<ItemControls>().with({
  id: 'places.item-controls',
});

/**
 * Creates controls, or live data, for the overlay that opens when something is
 * clicked on a floor plan.
 *
 * @public
 */
export const ItemControlsBlueprint = createExtensionBlueprint({
  kind: KIND,
  attachTo: { id: 'api:places/plan-extensions', input: 'controls' },
  output: [itemControlsDataRef],
  dataRefs: { controls: itemControlsDataRef },
  *factory(params: ItemControlsBlueprintParams, { node }) {
    yield itemControlsDataRef({
      id: node.spec.id.replace(`${KIND}:`, ''),
      filter: params.filter,
      permission: params.permission,
      Controls: ExtensionBoundary.lazyComponent(node, () =>
        params
          .loader()
          .then(Controls => (props: ItemControlsProps) => (
            <Controls {...props} />
          )),
      ),
    });
  },
});
