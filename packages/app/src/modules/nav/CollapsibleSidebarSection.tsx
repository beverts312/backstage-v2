import { ReactNode, useEffect, useRef } from 'react';
import { SidebarItem } from '@backstage/core-components';
import type { IconComponent } from '@backstage/core-plugin-api';
import ExpandLessIcon from '@material-ui/icons/ExpandLess';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { useExpanded } from './useExpanded';

/** A sidebar item that shows or hides the items in it, and remembers which. */
export const CollapsibleSidebarSection = (props: {
  /** What the choice is stored under. */
  id: string;
  title: string;
  icon: IconComponent;
  defaultExpanded?: boolean;
  children: ReactNode;
}) => {
  const { id, title, icon, defaultExpanded = true, children } = props;
  const { expanded, toggle } = useExpanded(id, defaultExpanded);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // SidebarItem drops unknown props when it renders a button, so
  // aria-expanded has to be set on the element.
  useEffect(() => {
    wrapperRef.current
      ?.querySelector('button')
      ?.setAttribute('aria-expanded', String(expanded));
  }, [expanded]);

  return (
    <>
      <div ref={wrapperRef}>
        <SidebarItem icon={icon} text={title} onClick={toggle}>
          {expanded ? (
            <ExpandLessIcon fontSize="small" />
          ) : (
            <ExpandMoreIcon fontSize="small" />
          )}
        </SidebarItem>
      </div>
      {expanded && children}
    </>
  );
};
