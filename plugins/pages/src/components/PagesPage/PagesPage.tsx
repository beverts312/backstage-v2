import { Route, Routes } from 'react-router-dom';
import { PageEditPage } from '../PageEditPage';
import { PageView } from '../PageView';
import { PagesIndexPage } from '../PagesIndexPage';

/** The pages plugin's routes. */
export const PagesPage = () => (
  <Routes>
    <Route path="/" element={<PagesIndexPage />} />
    <Route path="/:pageId" element={<PageView />} />
    <Route path="/:pageId/edit" element={<PageEditPage />} />
  </Routes>
);
