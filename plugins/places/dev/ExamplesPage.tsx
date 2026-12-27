import {
  Card,
  CardBody,
  CardHeader,
  Container,
  Flex,
  Grid,
} from '@backstage/ui';
import { FloorPlan, FloorPlanList, FloorPlanProps } from '../src';
import { crowdedRoom, groundFloor, office } from './examples';

const EXAMPLES: FloorPlanProps[] = [
  groundFloor,
  { label: 'Office', rooms: [office] },
  crowdedRoom,
  { label: 'Attic', rooms: [{ ref: 'place:default/attic', title: 'Attic' }] },
];

export function ExamplesPage() {
  return (
    <Container my="6">
      <Flex direction="column" gap="6">
        {EXAMPLES.map(example => (
          <Card key={example.label}>
            <CardHeader>{example.label}</CardHeader>
            <CardBody>
              <Grid.Root columns={{ initial: '1', md: '3' }} gap="4">
                <Grid.Item colSpan={{ initial: '1', md: '2' }}>
                  <FloorPlan {...example} />
                </Grid.Item>
                <Grid.Item>
                  <FloorPlanList {...example} />
                </Grid.Item>
              </Grid.Root>
            </CardBody>
          </Card>
        ))}
      </Flex>
    </Container>
  );
}
