import { useApi } from '@backstage/frontend-plugin-api';
import {
  TemporalWorkflowRef,
  TemporalWorkflowRunPayloads,
} from '@beverts312/backstage-plugin-temporal-common';
import { ReactNode, useCallback } from 'react';
import { temporalApiRef } from '../api';
import { PayloadList, PayloadMemo, Payloads } from './Payloads';

const RESULT: [string, (payloads: TemporalWorkflowRunPayloads) => ReactNode] = [
  'Result',
  ({ result = [] }) => <PayloadList payloads={result} />,
];

/** The input, result and memo of a run. */
export function RunPayloads(props: {
  namespace: string;
  run: TemporalWorkflowRef;
  hasResult: boolean;
}) {
  const { namespace, run, hasResult } = props;
  const { workflowId, runId } = run;
  const temporalApi = useApi(temporalApiRef);
  const load = useCallback(
    () => temporalApi.getWorkflowRunPayloads(namespace, { workflowId, runId }),
    [temporalApi, namespace, workflowId, runId],
  );
  return (
    <Payloads
      load={load}
      what="the input and result"
      sections={[
        ['Input', ({ input }) => <PayloadList payloads={input} />],
        ...(hasResult ? [RESULT] : []),
        ['Memo', ({ memo }) => <PayloadMemo memo={memo} />],
      ]}
    />
  );
}
