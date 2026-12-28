import {
  Exemption,
  ExemptionReason,
  PolicyReference,
} from '@beverts312/backstage-plugin-security-common';

/** What an exemption is about. Either a policy or a vulnerability. */
export interface ExemptionSubject {
  entityRef: string;
  policy?: Pick<PolicyReference, 'id' | 'name'>;
  vulnerability?: { id: string };
}

/** The current exemption for something. The one that counts now goes first. */
export function findExemption(
  exemptions: Exemption[],
  { entityRef, policy, vulnerability }: ExemptionSubject,
): Exemption | undefined {
  const matches = exemptions.filter(
    item =>
      item.entityRef === entityRef.toLowerCase() &&
      item.policy?.id === policy?.id &&
      item.vulnerability?.id === vulnerability?.id,
  );
  return matches.find(item => item.state === 'active') ?? matches[0];
}

/** `2027-01-31`, in the user's time zone. */
export function toDateInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-');
}

export const addDays = (date: Date, days: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

/** How long before its end an exemption is about to end. */
export const ENDING_DAYS = 30;

/** Full days until a time. */
export const daysUntil = (time: string) =>
  Math.floor((new Date(time).getTime() - Date.now()) / (24 * 60 * 60 * 1000));

/** What the form for a request has. The dates are as in a date input. */
export interface RequestValues {
  reason?: ExemptionReason;
  comment: string;
  startsOn: string;
  endsOn: string;
}

/**
 * The start and end of a request. Both days count in full, except that one that
 * starts today starts now.
 */
export function toPeriod(
  { startsOn, endsOn }: Pick<RequestValues, 'startsOn' | 'endsOn'>,
  now = new Date(),
): { startsAt?: string; endsAt: string } {
  return {
    ...(startsOn > toDateInput(now) && {
      startsAt: new Date(`${startsOn}T00:00:00`).toISOString(),
    }),
    endsAt: new Date(`${endsOn}T23:59:59.999`).toISOString(),
  };
}
