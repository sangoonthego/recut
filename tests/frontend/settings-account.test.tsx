import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SettingsPage } from '@/pages/SettingsPage';

const state = vi.hoisted(() => ({
  auth: { status: 'AUTHENTICATED', subject: 'user-a', logoutPending: false, signOut: vi.fn() },
  me: { data: undefined as undefined | { email: string; fullName: string | null; role: string; status: string }, isPending: false, isError: false, refetch: vi.fn() },
}));
vi.mock('@/app/providers/AppProviders', () => ({ useAuth: () => state.auth }));
vi.mock('@/features/admin', () => ({ useMe: () => state.me }));
function mount() { render(<MemoryRouter initialEntries={['/app/settings']}><Routes>
  <Route path="/app/settings" element={<SettingsPage />} /><Route path="/auth" element={<h1>Sign in destination</h1>} />
</Routes></MemoryRouter>); }
beforeEach(() => { state.auth.logoutPending = false; state.auth.signOut.mockReset().mockResolvedValue(true); state.me.isPending = false; state.me.isError = false;
  state.me.data = { email: 'signed-in@example.test', fullName: 'Test User', role: 'admin', status: 'active' }; });
afterEach(cleanup);
it('shows backend-confirmed account email, role and login status', () => {
  mount(); expect(screen.getByText('signed-in@example.test')).toBeInTheDocument();
  expect(screen.getByText('Quản trị viên')).toBeInTheDocument(); expect(screen.getByText('Đã đăng nhập')).toBeInTheDocument();
});
it('logs out and displays the sign-in destination', async () => {
  mount(); fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất', exact: true }));
  await screen.findByRole('heading', { name: 'Sign in destination' }); expect(state.auth.signOut).toHaveBeenCalledTimes(1);
});
it('keeps settings and reports failed logout', async () => {
  state.auth.signOut.mockResolvedValue(false); mount(); fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất', exact: true }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Không thể đăng xuất'));
  expect(screen.getByText('signed-in@example.test')).toBeInTheDocument();
});
it('does not claim successful login for an unavailable profile and permits retry/logout', () => {
  state.me.isError = true; mount(); expect(screen.queryByText('Đã đăng nhập')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' })); expect(state.me.refetch).toHaveBeenCalled();
});
it('disables duplicate logout while pending', () => {
  state.auth.logoutPending = true; mount(); expect(screen.getByRole('button', { name: 'Đang đăng xuất…' })).toBeDisabled();
});
