import { heartbeat, sleep } from '@temporalio/activity';

export async function composeGreeting(name: string): Promise<string> {
  return `Hello, ${name}!`;
}

/** Pretend to create something. Heartbeats, so it can be cancelled midway. */
export async function provisionStep(input: {
  step: string;
  seconds: number;
}): Promise<void> {
  for (let i = 0; i < input.seconds; i++) {
    heartbeat(i);
    await sleep('1 second');
  }
}
