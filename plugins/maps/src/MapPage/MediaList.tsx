import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Link } from '@backstage/ui';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { PagedList } from './PagedList';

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
