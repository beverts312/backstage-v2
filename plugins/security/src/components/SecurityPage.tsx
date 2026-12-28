import { Route, Routes } from 'react-router-dom';
import { EditPolicyPage, NewPolicyPage } from './PolicyEditorPages';
import { EntitiesPage } from './EntitiesPage';
import { ExemptionsPage } from './ExemptionsPage';
import { FindingsPage } from './FindingsPage';
import { OverviewPage } from './OverviewPage';
import { PoliciesPage } from './PoliciesPage';
import { PolicyPage } from './PolicyPage';

/** The plugin's routes. */
export const SecurityPage = () => (
  <Routes>
    <Route path="/" element={<OverviewPage />} />
    <Route path="/findings" element={<FindingsPage />} />
    <Route path="/entities" element={<EntitiesPage />} />
    <Route path="/policies" element={<PoliciesPage />} />
    <Route path="/policies/:policyId" element={<PolicyPage />} />
    <Route path="/policies/:policyId/edit" element={<EditPolicyPage />} />
    <Route path="/exemptions" element={<ExemptionsPage />} />
    <Route path="/new-policy" element={<NewPolicyPage />} />
  </Routes>
);
