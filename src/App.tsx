import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppShell } from '@/layout/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { UploadPage } from '@/pages/UploadPage';
import { DecomposePage } from '@/pages/DecomposePage';
import { TimelinePage } from '@/pages/TimelinePage';
import { AlignmentPage } from '@/pages/AlignmentPage';
import { HypothesisPage } from '@/pages/HypothesisPage';
import { RemakePage } from '@/pages/RemakePage';
import { TestPage } from '@/pages/TestPage';
import { LearnPage } from '@/pages/LearnPage';
import { ConfidenceMemoryPage } from '@/pages/ConfidenceMemoryPage';
import { SettingsPage } from '@/pages/SettingsPage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/demo/upload" element={<UploadPage />} />
          <Route path="/projects/demo/decompose" element={<DecomposePage />} />
          <Route path="/projects/demo/timeline" element={<TimelinePage />} />
          <Route path="/projects/demo/align" element={<AlignmentPage />} />
          <Route path="/projects/demo/hypothesis" element={<HypothesisPage />} />
          <Route path="/projects/demo/remake" element={<RemakePage />} />
          <Route path="/projects/demo/test" element={<TestPage />} />
          <Route path="/projects/demo/learn" element={<LearnPage />} />
          <Route path="/confidence-memory" element={<ConfidenceMemoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Routes>
      <Toaster position="bottom-right" richColors />
    </BrowserRouter>
  );
}

export default App;
