import { ProductStagePage, ProductStageRedirect } from '@/features/product';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AppShell } from '../layouts/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { MagnificLandingPage } from '@/pages/magnific/MagnificLandingPage';
import { GenerationUnavailablePage } from '@/features/generation-workflow';
import { AdminLoadingState, AdminRouteGuard } from '@/features/admin';
import { useReCutStore, getHighestUnlockedStep } from '@/store/useReCutStore';
import { useAuth } from '../providers/AppProviders';

const HomePage = lazy(() =>
  import('@/pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const DesignGenerationPage = lazy(() =>
  import('@/features/design-generation').then((m) => ({ default: m.DesignGenerationPage })),
);
const CreativeSettingsPage = lazy(() =>
  import('@/features/creative-setup').then((m) => ({ default: m.CreativeSettingsPage })),
);
const ContentAnglesPage = lazy(() =>
  import('@/pages/ContentAnglesPage').then((m) => ({ default: m.ContentAnglesPage })),
);
const CreativeAnglePage = lazy(() =>
  import('@/features/creative-angle').then((m) => ({ default: m.CreativeAnglePage })),
);
const ControlScriptPage = lazy(() =>
  import('@/features/control-script').then((m) => ({ default: m.ControlScriptPage })),
);
const ScriptPage = lazy(() =>
  import('@/pages/ScriptPage').then((m) => ({ default: m.ScriptPage })),
);
const VariantsPage = lazy(() =>
  import('@/pages/VariantsPage').then((m) => ({ default: m.VariantsPage })),
);
const DecomposePage = lazy(() =>
  import('@/pages/DecomposePage').then((m) => ({ default: m.DecomposePage })),
);
const TimelinePage = lazy(() =>
  import('@/pages/TimelinePage').then((m) => ({ default: m.TimelinePage })),
);
const AlignmentPage = lazy(() =>
  import('@/pages/AlignmentPage').then((m) => ({ default: m.AlignmentPage })),
);
const HypothesisPage = lazy(() =>
  import('@/pages/HypothesisPage').then((m) => ({ default: m.HypothesisPage })),
);
const RemakePage = lazy(() =>
  import('@/pages/RemakePage').then((m) => ({ default: m.RemakePage })),
);
const TestPage = lazy(() =>
  import('@/pages/TestPage').then((m) => ({ default: m.TestPage })),
);
const LearnPage = lazy(() =>
  import('@/pages/LearnPage').then((m) => ({ default: m.LearnPage })),
);
const ConfidenceMemoryPage = lazy(() =>
  import('@/pages/ConfidenceMemoryPage').then((m) => ({ default: m.ConfidenceMemoryPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const AdminOverviewPage = lazy(() =>
  import('@/features/admin/pages/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })),
);
const AdminUsersPage = lazy(() =>
  import('@/features/admin/pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminUserDetailPage = lazy(() =>
  import('@/features/admin/pages/AdminUserDetailPage').then((m) => ({ default: m.AdminUserDetailPage })),
);
const AdminOperationsPage = lazy(() =>
  import('@/features/admin/pages/AdminOperationsPage').then((m) => ({ default: m.AdminOperationsPage })),
);
const AdminAuditLogPage = lazy(() =>
  import('@/features/admin/pages/AdminAuditLogPage').then((m) => ({ default: m.AdminAuditLogPage })),
);
const AdminAiProvidersPage = lazy(() =>
  import('@/features/admin/pages/AdminAiProvidersPage').then((m) => ({ default: m.AdminAiProvidersPage })),
);
const AdminAiProjectsPage = lazy(() =>
  import('@/features/admin/pages/AdminAiProjectsPage').then((m) => ({ default: m.AdminAiProjectsPage })),
);
const AdminAiConnectionsPage = lazy(() =>
  import('@/features/admin/pages/AdminAiConnectionsPage').then(m => ({ default: m.AdminAiConnectionsPage })),
);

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
  const { status, backendStatus, error, retrySession, retryBackend } = useAuth();
  const isExplicitDemo = /^\/app\/projects\/demo(?:\/|$)/.test(location.pathname);
  if (isExplicitDemo) return <AppShell />;
  if (status === 'INITIALIZING') return <div role="status" className="p-8 text-foreground">Đang khôi phục phiên đăng nhập…</div>;
  if (status === 'ANONYMOUS' || backendStatus === 'REJECTED') {
    const returnPath = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/auth?return=${encodeURIComponent(returnPath)}`} replace />;
  }
  if (status === 'UNAVAILABLE' || backendStatus === 'UNAVAILABLE') {
    const retry = status === 'UNAVAILABLE' ? retrySession : retryBackend;
    const fallback = status === 'UNAVAILABLE' ? 'Đăng nhập hiện chưa sẵn sàng.' : 'Máy chủ tạm thời chưa sẵn sàng.';
    return <div role="alert" className="p-8 text-foreground">
      <p>{error ?? fallback}</p>
      {retry && <button type="button" onClick={retry} className="mt-3 rounded-lg bg-primary px-4 py-2 text-primary-foreground">Thử lại</button>}
    </div>;
  }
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

function UnavailableWorkspacePage({ title }: { title: string }) {
  return <section className="mx-auto w-full max-w-3xl px-6 py-10">
    <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
    <p className="mt-3 text-muted-foreground">Tính năng chưa khả dụng.</p>
    <p className="mt-2 text-sm text-muted-foreground">Bạn có thể tiếp tục làm việc bằng các mục khác trong thanh điều hướng.</p>
  </section>;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Public landing page — outside AppShell */}
        <Route path="/" element={<MagnificLandingPage />} />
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
          <Route path="creative-library" element={<UnavailableWorkspacePage title="Creative Library" />} />
          <Route path="experiments" element={<UnavailableWorkspacePage title="Thử nghiệm" />} />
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
          <Route path="admin" element={<AdminRouteGuard />}>
            <Route index element={<Suspense fallback={<AdminLoadingState />}><AdminOverviewPage /></Suspense>} />
            <Route path="users" element={<Suspense fallback={<AdminLoadingState />}><AdminUsersPage /></Suspense>} />
            <Route path="users/:userId" element={<Suspense fallback={<AdminLoadingState />}><AdminUserDetailPage /></Suspense>} />
            <Route path="operations" element={<Suspense fallback={<AdminLoadingState />}><AdminOperationsPage /></Suspense>} />
            <Route path="audit" element={<Suspense fallback={<AdminLoadingState />}><AdminAuditLogPage /></Suspense>} />
            <Route path="ai/providers" element={<Suspense fallback={<AdminLoadingState />}><AdminAiProvidersPage /></Suspense>} />
            <Route path="ai/projects" element={<Suspense fallback={<AdminLoadingState />}><AdminAiProjectsPage /></Suspense>} />
            <Route path="ai/connections" element={<Suspense fallback={<AdminLoadingState />}><AdminAiConnectionsPage /></Suspense>} />
            <Route path="ai/projects/:projectId" element={<Suspense fallback={<AdminLoadingState />}><AdminAiProjectsPage /></Suspense>} />
          </Route>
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
