import {
  ExtensionBoundary,
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import { PlanLayerRoom } from './types';

const KIND = 'room-section';

/** @public */
export interface RoomSectionProps {
  /** The room that the panel is about, and what is in it. */
  room: PlanLayerRoom;
}

/** A section, as the places plugin gets it. @public */
export interface RoomSection {
  /** Unique, such as `my-plugin/windows`. */
  id: string;
  Section: (props: RoomSectionProps) => JSX.Element;
}

/** @public */
export interface RoomSectionBlueprintParams {
  /**
   * Gets the component. It brings its own heading, so that it can show nothing
   * for rooms it has nothing to say of.
   */
  loader: () => Promise<(props: RoomSectionProps) => JSX.Element | null>;
}

/** @public */
export const roomSectionDataRef = createExtensionDataRef<RoomSection>().with({
  id: 'places.room-section',
});

/**
 * Creates a section in the panel that opens when a room is selected on the
 * floor plan of a building. It shows whichever layer is on.
 *
 * @public
 */
export const RoomSectionBlueprint = createExtensionBlueprint({
  kind: KIND,
  attachTo: { id: 'entity-content:places/plan', input: 'sections' },
  output: [roomSectionDataRef],
  dataRefs: { section: roomSectionDataRef },
  *factory(params: RoomSectionBlueprintParams, { node }) {
    yield roomSectionDataRef({
      id: node.spec.id.replace(`${KIND}:`, ''),
      Section: ExtensionBoundary.lazyComponent(node, () =>
        params
          .loader()
          .then(Section => (props: RoomSectionProps) => <Section {...props} />),
      ),
    });
  },
});
