/** An example term. `related` names terms listed before it. */
export interface SeedTerm {
  name: string;
  definition: string;
  acronyms?: string[];
  synonyms?: string[];
  related?: string[];
  ownerRef: string;
}

const SRE = 'group:default/sre';
const PLATFORM = 'group:default/platform';

/** The example terms, created in order by the admin. */
export const seedTerms: SeedTerm[] = [
  {
    name: 'Service Level Indicator',
    acronyms: ['SLI'],
    definition:
      'A measured property of a service, such as the share of requests that succeed or that complete within 300 ms.',
    ownerRef: SRE,
  },
  {
    name: 'Service Level Objective',
    acronyms: ['SLO'],
    synonyms: ['Reliability target'],
    definition: [
      'A **target** value for a [service level indicator](/glossary/service-level-indicator), measured over a window.',
      '',
      'For example: 99.9% of requests succeed over 28 days.',
    ].join('\n'),
    related: ['Service Level Indicator'],
    ownerRef: SRE,
  },
  {
    name: 'Service Level Agreement',
    acronyms: ['SLA'],
    definition:
      'A promise to customers about a service level, with consequences if it is missed. Usually looser than the matching SLO.',
    related: ['Service Level Objective'],
    ownerRef: SRE,
  },
  {
    name: 'Error Budget',
    definition:
      'How much *unreliability* an SLO allows: with a 99.9% objective, 0.1% of requests may fail. When it is spent, reliability work comes first.',
    related: ['Service Level Objective'],
    ownerRef: SRE,
  },
  {
    name: 'Mean Time to Recovery',
    acronyms: ['MTTR'],
    synonyms: ['Mean time to restore'],
    definition:
      'The average time from the start of an incident until the service works again.',
    ownerRef: SRE,
  },
  {
    name: 'Incident',
    definition:
      'An unplanned interruption or degradation of a service that needs a response now.',
    related: ['Mean Time to Recovery'],
    ownerRef: SRE,
  },
  {
    name: 'Postmortem',
    synonyms: ['Incident review', 'Retrospective'],
    definition: [
      'A blameless write-up of an incident:',
      '',
      '- what happened and its impact;',
      '- how it was detected and resolved;',
      '- what we will change so it does not happen again.',
    ].join('\n'),
    related: ['Incident'],
    ownerRef: SRE,
  },
  {
    name: 'Runbook',
    synonyms: ['Playbook'],
    definition:
      'Step-by-step instructions for an operational task, such as failing over a database.',
    related: ['Incident'],
    ownerRef: SRE,
  },
  {
    name: 'Toil',
    definition:
      'Manual, repetitive operational work that could be automated and grows with the service.',
    ownerRef: SRE,
  },
  {
    name: 'Continuous Integration',
    acronyms: ['CI'],
    definition:
      'Merging changes to the main branch often, each checked by an automated build and tests.',
    ownerRef: PLATFORM,
  },
  {
    name: 'Continuous Delivery',
    acronyms: ['CD'],
    definition:
      'Keeping the main branch releasable at all times, so any change can be deployed with one click.',
    related: ['Continuous Integration'],
    ownerRef: PLATFORM,
  },
  {
    name: 'Canary Release',
    synonyms: ['Canary deployment'],
    definition:
      'Rolling a change out to a small share of traffic first, and widening it only while its SLIs stay healthy.',
    related: ['Continuous Delivery', 'Service Level Indicator'],
    ownerRef: PLATFORM,
  },
  {
    name: 'Infrastructure as Code',
    acronyms: ['IaC'],
    definition:
      'Managing servers, networks and cloud resources from versioned files, such as Terraform, instead of by hand.',
    ownerRef: PLATFORM,
  },
  {
    name: 'Kubernetes',
    acronyms: ['K8s'],
    definition:
      'The container orchestrator our services run on. See the [Kubernetes docs](https://kubernetes.io/docs/).',
    ownerRef: PLATFORM,
  },
];

/** An example open change request, proposed by a regular user. */
export type SeedChangeRequest =
  | {
      action: 'create';
      comment: string;
      proposed: SeedTerm;
    }
  | {
      action: 'update';
      term: string;
      comment: string;
      proposed: Partial<SeedTerm>;
    }
  | { action: 'delete'; term: string; comment: string };

/** Open change requests, so the review inbox has something in it. */
export const seedChangeRequests: SeedChangeRequest[] = [
  {
    action: 'update',
    term: 'Error Budget',
    comment: 'Most teams track this weekly, worth saying so.',
    proposed: {
      definition:
        'How much *unreliability* an SLO allows: with a 99.9% objective, 0.1% of requests may fail. Teams review it weekly; when it is spent, reliability work comes first.',
    },
  },
  {
    action: 'create',
    comment: 'We say this in every incident channel.',
    proposed: {
      name: 'Blast Radius',
      definition:
        'How much of the system, and how many users, a failure or a bad change can affect.',
      related: ['Canary Release'],
      ownerRef: SRE,
    },
  },
  {
    action: 'delete',
    term: 'Toil',
    comment: 'Nobody uses this word here.',
  },
];
