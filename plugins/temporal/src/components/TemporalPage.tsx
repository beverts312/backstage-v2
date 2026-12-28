import { Navigate, Route, Routes } from 'react-router-dom';
import { NamespacePage } from './NamespacePage';
import { NamespacesPage } from './NamespacesPage';
import { RunPage } from './RunPage';
import { SchedulePage } from './SchedulePage';
import { SchedulesTab } from './SchedulesTab';
import { WorkflowsTab } from './WorkflowsTab';

/** The plugin's routes. */
export const TemporalPage = () => (
  <Routes>
    <Route path="/" element={<NamespacesPage />} />
    <Route
      path="/:namespace/workflows/:workflowId/:runId"
      element={<RunPage />}
    />
    <Route
      path="/:namespace/schedules/:scheduleId"
      element={<SchedulePage />}
    />
    <Route path="/:namespace" element={<NamespacePage />}>
      <Route index element={<Navigate to="workflows" replace />} />
      <Route path="workflows" element={<WorkflowsTab />} />
      <Route path="schedules" element={<SchedulesTab />} />
    </Route>
  </Routes>
);
