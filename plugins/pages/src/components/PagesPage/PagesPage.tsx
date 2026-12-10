import { Route, Routes } from 'react-router-dom';
import { PageView } from '../PageView';
import { PagesIndexPage } from '../PagesIndexPage';

/** The pages plugin's routes. */
export const PagesPage = () => (
  <Routes>
    <Route path="/" element={<PagesIndexPage />} />
    <Route path="/:pageId" element={<PageView />} />
  </Routes>
);
