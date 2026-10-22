import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';
import { AppProviders } from '../providers/AppProviders';

/** The only browser mount; importing features never mounts or starts background work. */
export function startFrontend(container: HTMLElement) {
  createRoot(container).render(<StrictMode><AppProviders><App /></AppProviders></StrictMode>);
}
