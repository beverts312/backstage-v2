import { ReactNode, useEffect, useRef, useState } from 'react';
import { SidebarItem } from '@backstage/core-components';
import type { IconComponent } from '@backstage/core-plugin-api';
import ExpandLessIcon from '@material-ui/icons/ExpandLess';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';

/** A sidebar item that shows or hides the items in it. Starts collapsed. */
export const CollapsibleSidebarSection = (props: {
  title: string;
  icon: IconComponent;
  children: ReactNode;
}) => {
  const { title, icon, children } = props;
  const [expanded, setExpanded] = useState(false);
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
        <SidebarItem
          icon={icon}
          text={title}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        </SidebarItem>
      </div>
      {expanded && children}
    </>
  );
};
