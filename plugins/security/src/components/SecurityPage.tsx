import { Navigate, Route, Routes } from 'react-router-dom';
import { PoliciesPage } from './PoliciesPage';

/** The plugin's routes. */
export const SecurityPage = () => (
  <Routes>
    <Route path="/" element={<Navigate to="policies" replace />} />
    <Route path="/policies" element={<PoliciesPage />} />
  </Routes>
);
