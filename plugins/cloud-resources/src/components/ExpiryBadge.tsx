import { Badge } from '@backstage/ui';
import { RiAlarmWarningLine, RiTimeLine } from '@remixicon/react';
import { CertificateExpiry } from './certificateExpiry';

/** Flags an expired or soon-to-expire certificate. */
export function ExpiryBadge(props: { expiry: CertificateExpiry }) {
  return props.expiry === 'expired' ? (
    <Badge icon={<RiAlarmWarningLine size={14} />} size="small">
      Expired
    </Badge>
  ) : (
    <Badge icon={<RiTimeLine size={14} />} size="small">
      Expiring soon
    </Badge>
  );
}
