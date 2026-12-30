import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { SetPlaceButton } from './SetPlaceButton';

/** For a device that is in no place yet, to put it in one. */
export function SetPlaceCard() {
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Located in
        </Text>
      </CardHeader>
      <CardBody>
        <Flex align="center" justify="between" gap="4">
          <Text>Not in a place yet</Text>
          <SetPlaceButton label="Set" />
        </Flex>
      </CardBody>
    </Card>
  );
}
