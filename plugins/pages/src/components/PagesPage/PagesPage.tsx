import { Route, Routes } from 'react-router-dom';
import { PageEditPage } from '../PageEditPage';
import { PageHistoryPage } from '../PageHistoryPage';
import { PageView } from '../PageView';
import { PagesIndexPage } from '../PagesIndexPage';

/** The pages plugin's routes. */
export const PagesPage = () => (
  <Routes>
    <Route path="/" element={<PagesIndexPage />} />
    <Route path="/:pageId" element={<PageView />} />
    <Route path="/:pageId/edit" element={<PageEditPage />} />
    <Route path="/:pageId/history" element={<PageHistoryPage />} />
    <Route path="/:pageId/history/:revisionId" element={<PageHistoryPage />} />
  </Routes>
);
