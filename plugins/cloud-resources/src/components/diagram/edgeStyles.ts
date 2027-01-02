import { GraphEdgeKind } from '../../graph/resourceGraph';

export interface EdgeStyle {
  /** In the legend and the filter. */
  label: string;
  /** From the source to the target, as in "the CDN *routes to* the bucket". */
  outgoing: string;
  /** From the target to the source. */
  incoming: string;
  color: string;
  /** The pattern of the line, so that color isn't all that tells it apart. */
  dash?: string;
  /** Peering has no direction. */
  hasArrow: boolean;
}

const TRAFFIC = 'var(--bui-fg-announcement)';
const EVENTS = 'var(--bui-fg-positive)';
const SECURITY = 'var(--bui-fg-warning)';
const FAILURE = 'var(--bui-fg-negative)';
const STRUCTURE = 'var(--bui-fg-secondary)';

const DASHED = '8 4';
const DOTTED = '2 4';
const DASH_DOT = '10 4 2 4';

const style = (
  label: string,
  outgoing: string,
  incoming: string,
  color: string,
  dash?: string,
): EdgeStyle => ({ label, outgoing, incoming, color, dash, hasArrow: true });

/** How each kind of edge is drawn and named, in the order of the legend. */
export const EDGE_STYLES: Record<GraphEdgeKind, EdgeStyle> = {
  'routes-to': style(
    'Routes to',
    'Routes to',
    'Receives traffic from',
    TRAFFIC,
  ),
  'peers-with': {
    ...style('Peers with', 'Peers with', 'Peers with', TRAFFIC, DASHED),
    hasArrow: false,
  },
  triggers: style('Triggers', 'Triggers', 'Triggered by', EVENTS),
  'publishes-to': style(
    'Publishes to',
    'Publishes to',
    'Subscribed to',
    EVENTS,
    DASHED,
  ),
  'dead-letters-to': style(
    'Dead letters to',
    'Sends dead letters to',
    'Receives dead letters from',
    FAILURE,
    DASHED,
  ),
  protects: style('Protects', 'Protects', 'Protected by', SECURITY),
  'encrypted-by': style(
    'Encrypted by',
    'Encrypted by',
    'Encrypts',
    SECURITY,
    DOTTED,
  ),
  'runs-as': style('Runs as', 'Runs as', 'Identity of', SECURITY, DASH_DOT),
  'can-access': style(
    'Can access',
    'Can access',
    'Accessible to',
    SECURITY,
    DASHED,
  ),
  'attached-to': style(
    'Attached to',
    'Attached to',
    'Has attached',
    STRUCTURE,
    DASHED,
  ),
  mounts: style('Mounts', 'Mounts', 'Mounted by', TRAFFIC, DOTTED),
  contains: style('Contains', 'Contains', 'Contained in', STRUCTURE, DASH_DOT),
  'has-part': style('Has part', 'Has part', 'Part of', STRUCTURE, DOTTED),
  'depends-on': style('Depends on', 'Depends on', 'Used by', STRUCTURE),
};

export const EDGE_KINDS_IN_ORDER = Object.keys(EDGE_STYLES) as GraphEdgeKind[];
