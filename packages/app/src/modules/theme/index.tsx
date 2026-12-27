import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { ThemeBlueprint } from '@backstage/plugin-app-react';
import { UnifiedThemeProvider } from '@backstage/theme';
import PaletteIcon from '@material-ui/icons/Palette';
import { spectrumNoirTheme } from './spectrumNoir';
import './spectrumNoir.css';

const SpectrumNoir = ThemeBlueprint.make({
  name: 'spectrum-noir',
  params: {
    theme: {
      id: 'spectrum-noir',
      title: 'Spectrum Noir',
      variant: 'dark',
      icon: <PaletteIcon />,
      Provider: ({ children }) => (
        <UnifiedThemeProvider
          theme={spectrumNoirTheme}
          themeName="spectrum-noir"
        >
          {children}
        </UnifiedThemeProvider>
      ),
    },
  },
});

export const themeModule = createFrontendModule({
  pluginId: 'app',
  extensions: [SpectrumNoir],
});
