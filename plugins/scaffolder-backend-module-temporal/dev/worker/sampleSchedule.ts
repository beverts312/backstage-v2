import {
  Client,
  ScheduleAlreadyRunning,
  ScheduleOptions,
} from '@temporalio/client';

/**
 * Creates a schedule for `greet`, which also runs once right away. Leaves one
 * that is there already alone, so it stays paused if it was.
 */
export async function createSampleSchedule(client: Client, taskQueue: string) {
  const schedule: ScheduleOptions = {
    scheduleId: 'sample-greeting',
    spec: {
      calendars: [{ hour: 9, dayOfWeek: { start: 'MONDAY', end: 'FRIDAY' } }],
    },
    action: {
      type: 'startWorkflow',
      workflowType: 'greet',
      workflowId: 'sample-greeting',
      taskQueue,
      args: [{ name: 'schedule' }],
    },
    state: { note: 'Made by the sample worker', triggerImmediately: true },
  };
  try {
    await client.schedule.create(schedule);
  } catch (error) {
    if (!(error instanceof ScheduleAlreadyRunning)) {
      throw error;
    }
  }
}
