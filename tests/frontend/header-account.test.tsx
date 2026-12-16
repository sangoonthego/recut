import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { RightPanelHeader } from '@/layout/RightPanelHeader';
const state = vi.hoisted(() => ({
  status: 'AUTHENTICATED',
  subject: 'user-1' as string | null,
  logoutPending: false,
  signOut: vi.fn(async () => true),
  data: { fullName: 'Đại Việt', email: 'daiviet081105@gmail.com' } as { fullName: string | null; email: string } | undefined,
  isError: false,
  enabled: false,
}));
vi.mock('@/app/providers/AppProviders', () => ({
  useAuth: () => ({
    status: state.status,
    subject: state.subject,
    logoutPending: state.logoutPending,
    signOut: state.signOut,
  }),
}));
vi.mock('@/features/admin', () => ({ useMe: ({ enabled }: { enabled: boolean }) => { state.enabled = enabled; return { data: state.data, isError: state.isError }; } }));
afterEach(() => {
  cleanup();
  state.status = 'AUTHENTICATED';
  state.subject = 'user-1';
  state.logoutPending = false;
  state.signOut = vi.fn(async () => true);
  state.data = { fullName: 'Đại Việt', email: 'daiviet081105@gmail.com' };
  state.isError = false;
});
function mount(path = '/app') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <RightPanelHeader />
      <Routes>
        <Route path="/app/settings" element={<div data-testid="settings-route" />} />
        <Route path="/auth" element={<div data-testid="auth-route" />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>
  );
}
it('uses the backend name and initials for the profile button', () => { mount(); expect(screen.getByRole('button', { name: 'Hồ sơ người dùng (Đại Việt)' })).toHaveTextContent('ĐV'); });
it('falls back to the account email when fullName is absent', async () => {
  state.data!.fullName = null;
  mount();
  const trigger = screen.getByRole('button', { name: 'Hồ sơ người dùng (daiviet081105@gmail.com)' });
  expect(trigger).toHaveTextContent('DA');
  fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(await screen.findByText('daiviet081105@gmail.com')).toBeInTheDocument();
  expect(screen.queryByText('Phiên riêng tư')).not.toBeInTheDocument();
});
it.each(['', '   '])('falls back to email initials for blank name %j', fullName => { state.data!.fullName = fullName; mount(); expect(screen.getByRole('button', { name: 'Hồ sơ người dùng (daiviet081105@gmail.com)' })).toHaveTextContent('DA'); });
it('does not show stale identity on profile error', () => { state.isError = true; mount(); expect(screen.getByRole('button', { name: 'Hồ sơ người dùng' })).toHaveTextContent('RC'); });
it('does not fetch a profile or expose cached identity on explicit demo routes', () => { mount('/app/projects/demo/product'); expect(state.enabled).toBe(false); expect(screen.getByRole('button', { name: 'Hồ sơ người dùng' })).toHaveTextContent('RC'); });
it('opens the header avatar dropdown with account info, settings navigation, and sign out', async () => {
  mount();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Hồ sơ người dùng (Đại Việt)' }), { key: 'Enter' });
  expect(await screen.findByText('Đại Việt')).toBeInTheDocument();
  expect(screen.getByText('daiviet081105@gmail.com')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Cài đặt tài khoản' }));
  await waitFor(() => expect(screen.getByTestId('settings-route')).toBeInTheDocument());
});
it('signs out from the header avatar dropdown and disables sign out when unauthenticated', async () => {
  mount();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Hồ sơ người dùng (Đại Việt)' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Đăng xuất' }));
  await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId('auth-route')).toBeInTheDocument());

  cleanup();
  state.status = 'UNAUTHENTICATED';
  state.subject = null;
  mount();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Hồ sơ người dùng' }), { key: 'Enter' });
  expect(await screen.findByRole('menuitem', { name: 'Đăng xuất' })).toHaveAttribute('aria-disabled', 'true');
});
