import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AppShell } from '../layouts/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { LandingPage } from '@/pages/landing/LandingPage';
import { MagnificLandingPage } from '@/pages/magnific/MagnificLandingPage';
import { HomePage } from '@/pages/HomePage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ProductStagePage, ProductStageRedirect } from '@/features/product';
import { CreativeSettingsPage } from '@/features/creative-setup';
import { ContentAnglesPage } from '@/pages/ContentAnglesPage';
import { CreativeAnglePage } from '@/features/creative-angle';
import { ControlScriptPage } from '@/features/control-script';
import { GenerationUnavailablePage } from '@/features/generation-workflow';
import { DesignGenerationPage } from '@/features/design-generation';
import { ScriptPage } from '@/pages/ScriptPage';
import { VariantsPage } from '@/pages/VariantsPage';
import { DecomposePage } from '@/pages/DecomposePage';
import { TimelinePage } from '@/pages/TimelinePage';
import { AlignmentPage } from '@/pages/AlignmentPage';
import { HypothesisPage } from '@/pages/HypothesisPage';
import { RemakePage } from '@/pages/RemakePage';
import { TestPage } from '@/pages/TestPage';
import { LearnPage } from '@/pages/LearnPage';
import { ConfidenceMemoryPage } from '@/pages/ConfidenceMemoryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { useReCutStore, getHighestUnlockedStep } from '@/store/useReCutStore';
import { useEffect } from 'react';
import { useAuth } from '../providers/AppProviders';

/* ------------------------------------------------------------------ */
/*  Route guard — redirect to highest valid stage if future locked     */
/* ------------------------------------------------------------------ */

const STAGE_PATHS = [
  { step: 1, path: '/app/projects/demo/upload' },
  { step: 2, path: '/app/projects/demo/analyze' },
  { step: 2, path: '/app/projects/demo/decompose' },
  { step: 3, path: '/app/projects/demo/creative-settings' },
  { step: 3, path: '/app/projects/demo/dna' },
  { step: 3, path: '/app/projects/demo/timeline' },
  { step: 4, path: '/app/projects/demo/angles' },
  { step: 4, path: '/app/projects/demo/strategy' },
  { step: 4, path: '/app/projects/demo/align' },
  { step: 5, path: '/app/projects/demo/script' },
  { step: 5, path: '/app/projects/demo/content' },
  { step: 5, path: '/app/projects/demo/hypothesis' },
  { step: 6, path: '/app/projects/demo/variants' },
  { step: 6, path: '/app/projects/demo/remake' },
  { step: 7, path: '/app/projects/demo/test-gen' },
  { step: 7, path: '/app/projects/demo/test' },
  { step: 8, path: '/app/projects/demo/learn' },
];

function RouteGuard({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const pipelineStage = useReCutStore((s) => s.pipelineStage);
  const projectMode = useReCutStore((s) => s.projectMode);

  if (projectMode === 'Generation') {
    return <>{children}</>;
  }

  const highestStep = getHighestUnlockedStep(pipelineStage);
  const matchedStage = STAGE_PATHS.find((s) => location.pathname === s.path);

  if (matchedStage && matchedStage.step > highestStep) {
    const fallback = STAGE_PATHS.find((s) => s.step === highestStep);
    if (fallback) {
      return <Navigate to={fallback.path} replace />;
    }
  }

  return <>{children}</>;
}

/** Authentication gates real workspace routes; demo readiness remains a separate guard. */
export function AuthenticatedAppShell() {
  const location = useLocation();
  const { status, backendStatus, error, retryBackend } = useAuth();
  const isExplicitDemo = /^\/app\/projects\/demo(?:\/|$)/.test(location.pathname);
  if (isExplicitDemo) return <AppShell />;
  if (status === 'INITIALIZING') return <div role="status" className="p-8 text-foreground">Đang khôi phục phiên đăng nhập…</div>;
  if (status === 'ANONYMOUS') {
    const returnPath = `${location.pathname}${location.search}`;
    return <Navigate to={`/auth?return=${encodeURIComponent(returnPath)}`} replace />;
  }
  if (status === 'UNAVAILABLE') return <div role="alert" className="p-8 text-foreground">{error ?? 'Đăng nhập hiện chưa sẵn sàng. Vui lòng thử lại sau.'}</div>;
  if (backendStatus === 'REJECTED') return <Navigate to="/auth" replace />;
  if (backendStatus === 'UNAVAILABLE') return <div role="alert" className="p-8 text-foreground">
    <p>{error ?? 'Máy chủ tạm thời chưa sẵn sàng.'}</p>
    <button type="button" onClick={retryBackend} className="mt-3 rounded-lg bg-primary px-4 py-2 text-primary-foreground">Thử lại</button>
  </div>;
  return <AppShell />;
}

/* ------------------------------------------------------------------ */
/*  Legacy route redirects                                             */
/* ------------------------------------------------------------------ */

function LegacyRedirects() {
  return (
    <>
      <Route path="/projects/demo/upload" element={<Navigate to="/app/projects/demo/upload" replace />} />
      <Route path="/projects/demo/analyze" element={<Navigate to="/app/projects/demo/analyze" replace />} />
      <Route path="/projects/demo/decompose" element={<Navigate to="/app/projects/demo/decompose" replace />} />
      <Route path="/projects/demo/timeline" element={<Navigate to="/app/projects/demo/timeline" replace />} />
      <Route path="/projects/demo/align" element={<Navigate to="/app/projects/demo/align" replace />} />
      <Route path="/projects/demo/hypothesis" element={<Navigate to="/app/projects/demo/hypothesis" replace />} />
      <Route path="/projects/demo/remake" element={<Navigate to="/app/projects/demo/remake" replace />} />
      <Route path="/projects/demo/test" element={<Navigate to="/app/projects/demo/test" replace />} />
      <Route path="/projects/demo/learn" element={<Navigate to="/app/projects/demo/learn" replace />} />
      <Route path="/projects" element={<Navigate to="/app/projects" replace />} />
      <Route path="/confidence-memory" element={<Navigate to="/app/confidence-memory" replace />} />
      <Route path="/settings" element={<Navigate to="/app/settings" replace />} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Scroll to top on route change                                      */
/* ------------------------------------------------------------------ */

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    // Also support the app's independently scrollable workspace panel.
    const workspace = document.querySelector('main');
    if (workspace) workspace.scrollTop = 0;
  }, [pathname]);
  return null;
}

/* ------------------------------------------------------------------ */
/*  App                                                                */
/* ------------------------------------------------------------------ */

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Public landing page — outside AppShell */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/magnific" element={<MagnificLandingPage />} />

        {/* Auth page — outside AppShell */}
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/login" element={<Navigate to="/auth" replace />} />

        {/* App workspace — inside AppShell */}
        <Route path="/app" element={<AuthenticatedAppShell />}>
          <Route index element={<HomePage />} />
          <Route path="overview" element={<DashboardPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="design-generation" element={<DesignGenerationPage />} />
          <Route path="design-generation/:step" element={<DesignGenerationPage />} />
          <Route path="projects/demo/upload" element={<Navigate to="/app/projects/demo/product" replace />} />
          <Route path="projects/:projectId/product" element={<ProductStagePage />} />
          <Route path="projects/:projectId/analyze" element={<ProductStageRedirect />} />
          <Route path="projects/demo/creative-settings" element={<RouteGuard><CreativeSettingsPage /></RouteGuard>} />
          <Route path="projects/:projectId/creative-settings" element={<RouteGuard><CreativeSettingsPage /></RouteGuard>} />
          <Route path="projects/demo/angles" element={<RouteGuard><ContentAnglesPage /></RouteGuard>} />
          <Route path="projects/:projectId/angles" element={<CreativeAnglePage />} />
          <Route path="projects/demo/script" element={<RouteGuard><ScriptPage /></RouteGuard>} />
          <Route path="projects/:projectId/script" element={<ControlScriptPage />} />
          <Route path="projects/demo/variants" element={<RouteGuard><VariantsPage /></RouteGuard>} />
          <Route path="projects/:projectId/variants" element={<GenerationUnavailablePage />} />
          <Route path="projects/demo/decompose" element={<RouteGuard><DecomposePage /></RouteGuard>} />
          <Route path="projects/demo/timeline" element={<RouteGuard><TimelinePage /></RouteGuard>} />
          <Route path="projects/demo/align" element={<RouteGuard><AlignmentPage /></RouteGuard>} />
          <Route path="projects/demo/hypothesis" element={<RouteGuard><HypothesisPage /></RouteGuard>} />
          <Route path="projects/demo/remake" element={<RouteGuard><RemakePage /></RouteGuard>} />
          <Route path="projects/demo/test" element={<RouteGuard><TestPage /></RouteGuard>} />
          <Route path="projects/demo/learn" element={<RouteGuard><LearnPage /></RouteGuard>} />
          <Route path="confidence-memory" element={<ConfidenceMemoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        {/* Legacy redirects */}
        {LegacyRedirects()}

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-right" closeButton richColors />
    </BrowserRouter>
  );
}
