import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from '@/pages/SettingsPage';

const STORAGE_KEY = 'recut-app-language';
vi.mock('@/app/providers/AppProviders', () => ({ useAuth: () => ({ status: 'ANONYMOUS', logoutPending: false }) }));
vi.mock('@/features/admin', () => ({ useMe: () => ({ data: undefined, isError: false }) }));

const renderSettings = () =>
  render(
    <MemoryRouter initialEntries={['/app/settings']}>
      <SettingsPage />
    </MemoryRouter>,
  );

const getLanguageTrigger = () =>
  screen.getByRole('button', { name: /^Ngôn ngữ:/ });

describe('SettingsPage language selector', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('defaults to Tiếng Việt and switches language via dropdown select', () => {
    renderSettings();
    const trigger = getLanguageTrigger();
    expect(trigger).toHaveTextContent('Tiếng Việt');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox', { name: 'Chọn ngôn ngữ' });
    expect(within(listbox).getByRole('option', { name: 'Tiếng Việt', selected: true })).toBeInTheDocument();
    const enOption = within(listbox).getByRole('option', { name: 'English', selected: false });

    fireEvent.click(enOption);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveTextContent('English');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('en');
  });

  it('persists selected language across remounts and handles corrupt or blocked storage', () => {
    const view = renderSettings();
    fireEvent.click(getLanguageTrigger());
    fireEvent.click(screen.getByRole('option', { name: 'English' }));
    view.unmount();

    renderSettings();
    expect(getLanguageTrigger()).toHaveTextContent('English');
    cleanup();

    localStorage.setItem(STORAGE_KEY, 'invalid-locale');
    renderSettings();
    expect(getLanguageTrigger()).toHaveTextContent('Tiếng Việt');
    cleanup();

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    renderSettings();
    fireEvent.click(getLanguageTrigger());
    fireEvent.click(screen.getByRole('option', { name: 'English' }));
    expect(getLanguageTrigger()).toHaveTextContent('English');
  });

  it('supports keyboard navigation, Escape dismissal, and outside-click close', () => {
    renderSettings();
    const trigger = getLanguageTrigger();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const enOption = screen.getByRole('option', { name: 'English' });
    expect(enOption).toHaveFocus();

    fireEvent.keyDown(enOption, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'Cài đặt chung' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
