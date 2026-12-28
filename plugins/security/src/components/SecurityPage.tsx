import { Navigate, Route, Routes } from 'react-router-dom';
import { EditPolicyPage, NewPolicyPage } from './PolicyEditorPages';
import { ExemptionsPage } from './ExemptionsPage';
import { PoliciesPage } from './PoliciesPage';
import { PolicyPage } from './PolicyPage';

/** The plugin's routes. */
export const SecurityPage = () => (
  <Routes>
    <Route path="/" element={<Navigate to="policies" replace />} />
    <Route path="/policies" element={<PoliciesPage />} />
    <Route path="/policies/:policyId" element={<PolicyPage />} />
    <Route path="/policies/:policyId/edit" element={<EditPolicyPage />} />
    <Route path="/exemptions" element={<ExemptionsPage />} />
    <Route path="/new-policy" element={<NewPolicyPage />} />
  </Routes>
);
