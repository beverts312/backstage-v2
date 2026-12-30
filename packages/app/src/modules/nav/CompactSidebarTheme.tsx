import { ReactNode } from 'react';
import { Theme, ThemeProvider } from '@material-ui/core/styles';

/** Makes the sidebar items in it smaller than Backstage's, in every theme. */
const compact = (outer: Theme): Theme => {
  const overrides = outer.overrides as Record<string, object> | undefined;
  return {
    ...outer,
    overrides: {
      ...overrides,
      BackstageSidebarItem: {
        ...overrides?.BackstageSidebarItem,
        root: { height: 34 }, // from 48
        label: { fontSize: 13 }, // from 14
        itemIcon: { fontSize: 12 }, // from 14. Icons are 1.5 times this
      },
    } as Theme['overrides'],
  };
};

export const CompactSidebarTheme = ({ children }: { children: ReactNode }) => (
  <ThemeProvider theme={compact}>{children}</ThemeProvider>
);
