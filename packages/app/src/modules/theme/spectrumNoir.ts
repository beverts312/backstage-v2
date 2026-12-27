import { createUnifiedTheme, genPageTheme, palettes } from '@backstage/theme';

// The spectrum of the logo, from top to bottom
const RAINBOW = '#FD0704, #FD8A03, #F5E90A, #30D506, #0A48F5, #6D15D5, #B305B8';

const charcoalPage = genPageTheme({
  colors: ['#121312'],
  shape: 'none',
  options: { fontColor: '#F4F4F5' },
});

// Colors here have counterparts in spectrumNoir.css, which themes the
// components from @backstage/ui. Keep the two in sync.
export const spectrumNoirTheme = createUnifiedTheme({
  palette: {
    ...palettes.dark,
    background: { default: '#070808', paper: '#121312' },
    text: { primary: '#F4F4F5', secondary: '#A1A1AA' },
    divider: '#27272A',
    border: '#27272A',
    primary: {
      main: '#8B5CF6',
      light: '#A78BFA',
      dark: '#7C4DEF',
      contrastText: '#070808',
    },
    secondary: { main: '#A78BFA' },
    textContrast: '#F4F4F5',
    textSubtle: '#A1A1AA',
    textVerySubtle: '#52525B',
    link: '#A78BFA',
    linkHover: '#C4B5FD',
    navigation: {
      background: '#040505',
      indicator: '#8B5CF6',
      color: '#A1A1AA',
      selectedColor: '#FFFFFF',
      navItem: { hoverBackground: '#1C1D1C' },
      submenu: { background: '#121312' },
    },
    tabbar: { indicator: '#8B5CF6' },
  },
  defaultPageTheme: 'other',
  pageTheme: Object.fromEntries(
    [
      'home',
      'documentation',
      'tool',
      'service',
      'website',
      'library',
      'other',
      'app',
      'apis',
      'card',
    ].map(type => [type, charcoalPage]),
  ),
  components: {
    BackstageHeader: {
      styleOverrides: {
        header: {
          boxShadow: 'none',
          borderBottom: '2px solid transparent',
          borderImage: `linear-gradient(90deg, ${RAINBOW}) 1`,
        },
      },
    },
    // Material UI draws links in the primary color, which is for buttons here
    MuiLink: {
      styleOverrides: {
        root: {
          '&.MuiTypography-colorPrimary': { color: '#A78BFA' },
          '&.MuiTypography-colorPrimary:hover': { color: '#C4B5FD' },
        },
      },
    },
    BackstageTableHeader: {
      styleOverrides: {
        header: { borderTopColor: '#27272A', borderBottomColor: '#27272A' },
      },
    },
    BackstageSelectInputBase: {
      styleOverrides: { input: { borderColor: '#52525B' } },
    },
    BackstageSidebarItem: {
      styleOverrides: {
        selected: {
          '&$root': {
            borderImage: `linear-gradient(180deg, ${RAINBOW}) 1`,
          },
        },
      },
    },
  },
});
