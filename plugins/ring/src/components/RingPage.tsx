import { Content } from '@backstage/core-components';
import { Route, Routes } from 'react-router-dom';
import { AccountPage } from './AccountPage';
import { LinkPage } from './LinkPage';

/** The plugin's routes. */
export const RingPage = () => (
  <Content>
    <Routes>
      <Route path="/" element={<AccountPage />} />
      <Route path="/link" element={<LinkPage />} />
    </Routes>
  </Content>
);
