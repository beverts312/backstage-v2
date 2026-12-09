import { Route, Routes } from 'react-router-dom';
import { GlossaryIndexPage } from '../GlossaryIndexPage';
import { TermPage } from '../TermPage';

/** The glossary's routes: the index, and a page for each term. */
export const GlossaryPage = () => (
  <Routes>
    <Route path="/" element={<GlossaryIndexPage />} />
    <Route path="/:slug" element={<TermPage />} />
  </Routes>
);
