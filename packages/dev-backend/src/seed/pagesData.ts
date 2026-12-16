import { PageContent } from '@beverts312/backstage-plugin-pages-common';

/** A block of an example page, as written here. */
export type SeedBlock =
  | { heading: string }
  | { paragraph: string }
  | { bullets: string[] };

/** An example page. */
export type SeedPage = {
  /** Names the page, for `parent`. */
  key: string;
  title: string;
  /** The key of the page this one is under; it must come first. */
  parent?: string;
  /** Defaults to the user who creates the pages, Alice. */
  ownerRef?: string;
  /** A catalog entity the page is attached to; Alice owns `status-page`. */
  entityRef?: string;
  visibility?: 'public' | 'restricted';
  /** Pages are drafts unless published. */
  published: boolean;
  /** Who else may read a restricted page. */
  viewers?: string[];
  blocks: SeedBlock[];
};

const text = (value: string) => ({ type: 'text', text: value });

/** Turns blocks into a page's content document. */
export function toContent(blocks: SeedBlock[]): PageContent {
  return {
    type: 'doc',
    content: blocks.map(block => {
      if ('heading' in block) {
        return {
          type: 'heading',
          attrs: { level: 2 },
          content: [text(block.heading)],
        };
      }
      if ('bullets' in block) {
        return {
          type: 'bulletList',
          content: block.bullets.map(item => ({
            type: 'listItem',
            content: [{ type: 'paragraph', content: [text(item)] }],
          })),
        };
      }
      return { type: 'paragraph', content: [text(block.paragraph)] };
    }),
  };
}

/**
 * The example pages, as Alice creates them: a handbook with subpages, a
 * runbook on a catalog entity, a restricted page shared with the SRE group,
 * and a draft nobody else sees.
 */
export const seedPages: SeedPage[] = [
  {
    key: 'handbook',
    title: 'Engineering handbook',
    ownerRef: 'group:default/sre',
    published: true,
    blocks: [
      {
        paragraph:
          'How engineering works here: how we plan, build, ship and look after our services.',
      },
      { heading: 'Where to start' },
      {
        bullets: [
          'New here? Follow the onboarding checklist.',
          'On call? Read the on-call guide before your first shift.',
          'Something broke? Open the incident response runbook for the service.',
        ],
      },
    ],
  },
  {
    key: 'onboarding',
    title: 'Onboarding checklist',
    parent: 'handbook',
    ownerRef: 'group:default/sre',
    published: true,
    blocks: [
      { heading: 'Your first week' },
      {
        bullets: [
          'Request your laptop and accounts on day one.',
          'Clone the developer portal and run it locally.',
          'Pair with your onboarding buddy on a small change.',
          'Ship something to production by Friday.',
        ],
      },
    ],
  },
  {
    key: 'on-call',
    title: 'On-call guide',
    parent: 'handbook',
    ownerRef: 'group:default/sre',
    published: true,
    blocks: [
      {
        paragraph:
          'Each team takes the pager for a week. The primary responds within five minutes; the secondary backs them up.',
      },
      { heading: 'Before your shift' },
      {
        bullets: [
          'Check that the pager notifies your phone.',
          'Read the handover notes from the last shift.',
          'Skim the open incidents.',
        ],
      },
    ],
  },
  {
    key: 'status-page-runbook',
    title: 'Status page runbook',
    entityRef: 'component:default/status-page',
    ownerRef: 'group:default/sre',
    published: true,
    blocks: [
      {
        paragraph:
          'Use this runbook when the status page is down or shows the wrong state during an incident.',
      },
      { heading: 'Steps' },
      {
        bullets: [
          'Check the status page deployment in the cluster.',
          'Restart the renderer if the page is stale.',
          'Post updates by hand in the incident channel until it recovers.',
        ],
      },
    ],
  },
  {
    key: 'planning',
    title: 'Quarterly planning notes',
    ownerRef: 'group:default/sre',
    visibility: 'restricted',
    viewers: ['group:default/sre'],
    published: true,
    blocks: [
      {
        paragraph:
          'Draft priorities for next quarter. Only the SRE team can read this page.',
      },
      {
        bullets: [
          'Cut the on-call page volume in half.',
          'Move the status page to the new renderer.',
        ],
      },
    ],
  },
  {
    key: 'postmortem-template',
    title: 'Postmortem template',
    parent: 'handbook',
    published: false,
    blocks: [
      {
        paragraph: 'Work in progress: the template for blameless postmortems.',
      },
      { heading: 'Summary' },
      { paragraph: 'What happened, who was affected and for how long.' },
    ],
  },
];
