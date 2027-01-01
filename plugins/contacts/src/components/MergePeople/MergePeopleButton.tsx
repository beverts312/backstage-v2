import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Button } from '@backstage/ui';
import { getPersonRef } from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MergePeopleDialog } from './MergePeopleDialog';

/**
 * Combines two people who are the same one, and goes to the one who is left.
 * Only for those who may change people.
 */
export function MergePeopleButton(props: {
  /** The `metadata.name` of the person of the page, who is then one of them. */
  name?: string;
  /** If that is the one who is left. */
  onChanged?: () => void;
}) {
  const { name, onChanged } = props;
  const [isOpen, setIsOpen] = useState(false);
  const linkTo = useEntityRefLink();
  const navigate = useNavigate();
  return (
    <>
      <Button
        size={name ? 'small' : undefined}
        variant="secondary"
        aria-label={name ? 'Merge with another person' : undefined}
        onPress={() => setIsOpen(true)}
      >
        {name ? 'Merge' : 'Merge duplicates'}
      </Button>
      {isOpen && (
        <MergePeopleDialog
          name={name}
          onClose={() => setIsOpen(false)}
          onMerged={kept => {
            setIsOpen(false);
            if (kept === name) {
              onChanged?.();
            } else {
              navigate(linkTo(getPersonRef(kept)));
            }
          }}
        />
      )}
    </>
  );
}
