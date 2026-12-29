import { Alert } from '@backstage/ui';

/** What the status of a control does and doesn't mean. */
export const NotAnAudit = ({ isLimited }: { isLimited?: boolean }) => (
  <Alert
    status="info"
    icon
    title="This is not an audit result"
    description={`It shows how the policies that were chosen for each control do in the latest scans. Whether they are enough for the control is for you and your auditor to judge.${
      isLimited ? ' It only counts entities whose findings you may see.' : ''
    }`}
  />
);
