import { Route, Routes } from 'react-router-dom';
import { ChangeRequestPage } from '../ChangeRequestPage';
import { GlossaryIndexPage } from '../GlossaryIndexPage';
import { ImportTermsPage } from '../ImportTermsPage';
import { NewTermPage } from '../NewTermPage';
import { ReviewsPage } from '../ReviewsPage';
import { TermEditPage } from '../TermEditPage';
import { TermPage } from '../TermPage';

/**
 * The glossary's routes. `new`, `import`, `reviews` and `change-requests` are reserved
 * slugs in the backend, so they never hide a term.
 */
export const GlossaryPage = () => (
  <Routes>
    <Route path="/" element={<GlossaryIndexPage />} />
    <Route path="/new" element={<NewTermPage />} />
    <Route path="/import" element={<ImportTermsPage />} />
    <Route path="/reviews" element={<ReviewsPage />} />
    <Route path="/change-requests/:id" element={<ChangeRequestPage />} />
    <Route path="/:slug" element={<TermPage />} />
    <Route path="/:slug/edit" element={<TermEditPage />} />
  </Routes>
);
