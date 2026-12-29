import { MarkdownContent } from '@backstage/core-components';
import {
  Flex,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextAreaField,
} from '@backstage/ui';
import { ReactNode } from 'react';

/** A field with its error below. */
export function Field(props: { error?: string; children: ReactNode }) {
  return (
    <Flex direction="column" gap="1">
      {props.children}
      {props.error && (
        <Text variant="body-small" color="danger" role="alert">
          {props.error}
        </Text>
      )}
    </Flex>
  );
}

/** Markdown, with a preview. */
export function MarkdownField(props: {
  label: string;
  description: string;
  isRequired?: boolean;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { label, description, isRequired, value, error, onChange } = props;
  return (
    <Field error={error}>
      <Tabs>
        <TabList aria-label={label}>
          <Tab id="write">Write</Tab>
          <Tab id="preview">Preview</Tab>
        </TabList>
        <TabPanel id="write">
          <TextAreaField
            label={label}
            description={description}
            isRequired={isRequired}
            rows={8}
            value={value}
            isInvalid={Boolean(error)}
            onChange={onChange}
          />
        </TabPanel>
        <TabPanel id="preview">
          {value.trim() ? (
            <MarkdownContent content={value} />
          ) : (
            <Text color="secondary">Nothing to preview yet.</Text>
          )}
        </TabPanel>
      </Tabs>
    </Field>
  );
}
