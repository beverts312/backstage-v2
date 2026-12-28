import { Alert, Text } from '@backstage/ui';
import { ApplicationPosture } from '@beverts312/backstage-plugin-security-common';
import { Section } from './parts';
import { PostureTable } from './PostureTable';

/** How each part of a system or component does by itself. */
export function PartsSection(props: { application: ApplicationPosture }) {
  const { parts, hasHiddenParts, summary } = props.application;
  return (
    <Section
      title="Results by part"
      description="Its parts and the resources that they depend on"
    >
      {hasHiddenParts && (
        <Alert
          status="info"
          icon
          mb="3"
          title="Some parts are not shown"
          description="You may not see their results, so they are not counted on this page either."
        />
      )}
      <PostureTable
        label="Results by part"
        entityLabel="Part"
        summaries={parts}
        renderEntity={entityRef =>
          entityRef === summary.entityRef && <Text>This entity itself</Text>
        }
      />
    </Section>
  );
}
