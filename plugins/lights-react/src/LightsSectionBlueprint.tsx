import {
  coreExtensionData,
  createExtensionBlueprint,
  createExtensionDataRef,
  ExtensionBoundary,
} from '@backstage/frontend-plugin-api';

/**
 * What the devices page gives each section.
 *
 * @public
 */
export interface LightsSectionProps {
  /** What the user searches for: part of a name. Empty to show everything. */
  filter: string;
}

const componentDataRef = createExtensionDataRef<
  (props: LightsSectionProps) => JSX.Element
>().with({ id: 'lights.section.component' });

/**
 * A section on the page of the lights plugin, with the lights or other
 * devices of one system.
 * It shows its own loading state and errors. The page has the title as an `h2`,
 * so headings in the section start at `h3`. Without the lights plugin, a
 * section is not used.
 *
 * @public
 */
export const LightsSectionBlueprint = createExtensionBlueprint({
  kind: 'lights-section',
  attachTo: { id: 'page:lights', input: 'sections' },
  output: [coreExtensionData.title, componentDataRef],
  dataRefs: { component: componentDataRef },
  *factory(
    params: {
      title: string;
      loader: () => Promise<(props: LightsSectionProps) => JSX.Element>;
    },
    { node },
  ) {
    yield coreExtensionData.title(params.title);
    yield componentDataRef(
      ExtensionBoundary.lazyComponent(node, params.loader),
    );
  },
});
