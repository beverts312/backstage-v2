import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Link } from '@backstage/ui';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { PagedList } from './PagedList';
import { Selection } from './Selection';

/** Media assets, which link to their pages. */
export function MediaList(props: {
  label: string;
  assets: LocatedMedia[];
  /** Without it, there are no buttons for the map. */
  onShow?: (asset: LocatedMedia) => void;
}) {
  const { label, assets, onShow } = props;
  const hrefOf = useEntityRefLink();
  return (
    <PagedList
      label={label}
      items={assets}
      canShow={() => true}
      onShow={onShow}
    >
      {({ entityRef, title }) => <Link href={hrefOf(entityRef)}>{title}</Link>}
    </PagedList>
  );
}

/** The assets in the marker that was chosen. */
export function MediaSelection(props: {
  assets: LocatedMedia[];
  onClose: () => void;
}) {
  const { assets, onClose } = props;
  const id = assets.map(({ entityRef }) => entityRef).join();
  const title =
    assets.length === 1 ? 'Chosen asset' : `${assets.length} chosen assets`;
  return (
    <Selection id={id} title={title} onClose={onClose}>
      <MediaList key={id} label={title} assets={assets} />
    </Selection>
  );
}
