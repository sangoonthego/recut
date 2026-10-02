import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { UploadPage } from './UploadPage';
import { AnalyzePage } from './AnalyzePage';

/** Input and persisted AI product review are two states of the same visible stage. */
export function ProductStagePage() {
  const { projectId = 'demo' } = useParams();
  const [search] = useSearchParams();
  return (
    <section data-testid="product-stage">
      {search.get('review') === 'legacy' ? <AnalyzePage key={projectId} /> : <UploadPage />}
    </section>
  );
}

export function ProductStageRedirect() {
  const { projectId = 'demo' } = useParams();
  return <Navigate replace to={`/app/projects/${projectId}/product`} />;
}
