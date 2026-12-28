import { SignInPage } from '@backstage/core-components';
import { googleAuthApiRef } from '@backstage/core-plugin-api';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import { LegalLinks } from './LegalLinks';

const signInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props =>
      (
        <>
          <SignInPage
            {...props}
            auto
            provider={{
              id: 'google-auth-provider',
              title: 'Google',
              message: 'Sign in using Google',
              apiRef: googleAuthApiRef,
            }}
          />
          <LegalLinks />
        </>
      ),
  },
});

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [signInPage],
});
