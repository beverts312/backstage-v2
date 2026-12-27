import {
  Link,
  sidebarConfig,
  useSidebarOpenState,
} from '@backstage/core-components';
import { makeStyles } from '@material-ui/core';
import { LogoFull } from './LogoFull';
import { LogoIcon } from './LogoIcon';

const root = {
  height: 3 * sidebarConfig.logoHeight,
  display: 'flex',
  flexFlow: 'row nowrap',
  alignItems: 'center',
  marginBottom: -14,
};

const useSidebarLogoStyles = makeStyles({
  root: {
    ...root,
    width: sidebarConfig.drawerWidthClosed,
  },
  rootOpen: {
    ...root,
    width: sidebarConfig.drawerWidthOpen,
  },
  link: {
    display: 'flex',
    flex: 1,
    minWidth: 0,
    marginLeft: 22,
    marginRight: 8,
  },
});

export const SidebarLogo = () => {
  const classes = useSidebarLogoStyles();
  const { isOpen } = useSidebarOpenState();

  return (
    <div className={isOpen ? classes.rootOpen : classes.root}>
      <Link to="/" underline="none" className={classes.link} aria-label="Home">
        {isOpen ? <LogoFull /> : <LogoIcon />}
      </Link>
    </div>
  );
};
