import { Content } from '@backstage/core-components';
import { Flex, SearchField, Text } from '@backstage/ui';
import { LightsSectionProps } from '@beverts312/backstage-plugin-lights-react';
import { ComponentType, useId, useState } from 'react';

export interface LightsPageSection {
  id: string;
  title: string;
  Component: ComponentType<LightsSectionProps>;
}

function Section(props: { section: LightsPageSection; filter: string }) {
  const { title, Component } = props.section;
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Flex direction="column" gap="4">
        <Text as="h2" variant="title-small" id={id}>
          {title}
        </Text>
        <Component filter={props.filter} />
      </Flex>
    </section>
  );
}

/** The sections that light plugins add, with one filter for all of them. */
export function LightsPage(props: { sections: LightsPageSection[] }) {
  const { sections } = props;
  const [filter, setFilter] = useState('');
  if (!sections.length) {
    return (
      <Content>
        <Text color="secondary">
          No installed plugin adds lights to this page.
        </Text>
      </Content>
    );
  }
  return (
    <Content>
      <Flex direction="column" gap="8">
        <SearchField
          aria-label="Filter by name"
          placeholder="Filter by name"
          value={filter}
          onChange={setFilter}
          style={{ maxWidth: 400 }}
        />
        {sections.map(section => (
          <Section key={section.id} section={section} filter={filter} />
        ))}
      </Flex>
    </Content>
  );
}
