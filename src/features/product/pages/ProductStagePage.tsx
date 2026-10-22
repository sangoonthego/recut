import { useState } from 'react';
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useProductRoute } from '../queries/use-product-route';
import { UploadPage } from './UploadPage';
import { AnalyzePage } from './AnalyzePage';

/** Input and persisted AI product review are two states of the same visible stage. */
export function ProductStagePage() {
  const { projectId = 'demo' } = useParams();
  return <ProductWorkspace key={projectId} projectId={projectId} />;
}

function ProductWorkspace({ projectId }: { projectId: string }) {
  const [search] = useSearchParams();
  // Only a navigation reference is retained; all business evidence is restored from Query.
  const [recovery] = useState(() => projectId === 'new' ? search.get('pending') : null);
  const route = useProductRoute(projectId);
  if (recovery && recovery !== 'new' && recovery !== 'demo') {
    return <Navigate replace to={`/app/projects/${encodeURIComponent(recovery)}/product?review=legacy`} />;
  }
  if (route.pending) return <div role="status" className="rounded-3xl border border-border bg-card p-8 text-center"><Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin" />Đang khôi phục sản phẩm…</div>;
  return (
    <section data-testid="product-stage">
      {projectId === 'demo' ? search.get('review') === 'legacy' ? <AnalyzePage /> : <UploadPage />
        : route.input ? <UploadPage /> : <AnalyzePage />}
    </section>
  );
}

export function ProductStageRedirect() {
  const { projectId = 'demo' } = useParams();
  const { search } = useLocation();
  return <Navigate replace to={`/app/projects/${encodeURIComponent(projectId)}/product${search}`} />;
}
