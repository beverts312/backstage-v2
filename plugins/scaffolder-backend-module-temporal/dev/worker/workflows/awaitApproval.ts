import {
  ApplicationFailure,
  condition,
  defineSignal,
  setHandler,
} from '@temporalio/workflow';

export interface Decision {
  /** Who decided. */
  by?: string;
  comment?: string;
}

export interface ApprovalResult extends Decision {
  approved: boolean;
}

/**
 * Waits for an `approve` or `reject` signal. The first one counts. Fails if
 * there is none within a day, so a forgotten test run doesn't stay open.
 */
export async function awaitApproval(): Promise<ApprovalResult> {
  let result: ApprovalResult | undefined;
  const decide =
    (approved: boolean) =>
    (decision: Decision = {}) => {
      result ??= { ...decision, approved };
    };
  setHandler(defineSignal<[Decision?]>('approve'), decide(true));
  setHandler(defineSignal<[Decision?]>('reject'), decide(false));

  await condition(() => result !== undefined, '1 day');
  if (!result) {
    throw ApplicationFailure.nonRetryable(
      'Nobody approved or rejected this within a day',
      'ApprovalTimeout',
    );
  }
  return result;
}
