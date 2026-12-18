import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MagnificLandingPage } from '@/pages/magnific/MagnificLandingPage';
import { LandingLanguageProvider, LandingLanguageSwitcher } from '@/features/landing-language';

const key = 'recut-landing-language';
const renderPage = () => render(<MemoryRouter><MagnificLandingPage /></MemoryRouter>);
const getLanguageTriggers = () =>
  screen.getAllByRole('button', { name: /^(Interface language|Ngôn ngữ giao diện):/ });
const changeLanguage = (name: 'English' | 'Tiếng Việt', triggerIndex = 0) => {
  const trigger = getLanguageTriggers()[triggerIndex];
  fireEvent.click(trigger);
  const listbox = screen.getByRole('listbox');
  fireEvent.click(within(listbox).getByRole('option', { name, exact: true }));
};

describe('existing landing English-Vietnamese localization', { timeout: 20_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'fr';
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('preserves the English page by default and synchronizes both language selectors', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('From product insight to');
    expect(document.documentElement.lang).toBe('en');
    const triggers = getLanguageTriggers();
    expect(triggers).toHaveLength(2);
    triggers.forEach((trigger) => {
      expect(trigger).toHaveTextContent('English');
      expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    // Opening header dropdown shows both native language options with active highlight.
    fireEvent.click(triggers[0]);
    expect(triggers[0]).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'English', selected: true })).toBeInTheDocument();
    const viOption = within(listbox).getByRole('option', { name: 'Tiếng Việt', selected: false });
    fireEvent.click(viOption);

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Từ insight sản phẩm đến');
    expect(screen.getByRole('heading', { name: 'Gói dịch vụ phù hợp nhu cầu' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Đầy đủ các mô hình mới nhất' })).toBeInTheDocument();
    getLanguageTriggers().forEach((trigger) => {
      expect(trigger).toHaveTextContent('Tiếng Việt');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
    expect(screen.getByRole('button', { name: 'Mở điều hướng' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('vi');

    // The footer must control the same provider, not an independent locale.
    changeLanguage('English', 1);
    getLanguageTriggers().forEach((trigger) => {
      expect(trigger).toHaveTextContent('English');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });

  it('supports keyboard navigation, Escape dismissal, and outside-click close', () => {
    render(
      <div>
        <button type="button">Outside target</button>
        <LandingLanguageProvider>
          <LandingLanguageSwitcher />
        </LandingLanguageProvider>
      </div>,
    );
    const trigger = getLanguageTriggers()[0];
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox');
    const viOption = within(listbox).getByRole('option', { name: 'Tiếng Việt' });
    expect(viOption).toHaveFocus();

    fireEvent.keyDown(viOption, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside target' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('restores the preference after remount and restores host document language on exit', () => {
    const view = renderPage();
    changeLanguage('Tiếng Việt');
    expect(localStorage.getItem(key)).toBe('vi');
    view.unmount();
    expect(document.documentElement.lang).toBe('fr');
    renderPage();
    expect(document.documentElement.lang).toBe('vi');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Từ insight sản phẩm đến');
  });

  it('falls back to English for corrupt preferences', () => {
    localStorage.setItem(key, 'not-a-locale');
    render(<LandingLanguageProvider><LandingLanguageSwitcher /></LandingLanguageProvider>);
    expect(getLanguageTriggers()[0]).toHaveTextContent('English');
  });

  it('switches in memory when browser storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    render(<LandingLanguageProvider><LandingLanguageSwitcher /></LandingLanguageProvider>);
    changeLanguage('Tiếng Việt');
    expect(getLanguageTriggers()[0]).toHaveTextContent('Tiếng Việt');
    expect(document.documentElement.lang).toBe('vi');
  });

  it('preserves billing, FAQ and tool selection when changing language', () => {
    renderPage();
    const pricing = document.getElementById('pricing')!;
    fireEvent.click(within(pricing).getByRole('button', { name: 'Monthly', exact: true }));
    fireEvent.click(within(pricing).getByRole('button', { name: 'Does ReCut guarantee better CTR, CVR, or ROAS?' }));
    const tools = document.getElementById('tool-selector')!;
    fireEvent.click(within(tools).getByRole('button', { name: /^Voiceover Studio/ }));
    changeLanguage('Tiếng Việt');
    expect(within(pricing).getAllByText('Thanh toán hàng tháng')).toHaveLength(3);
    expect(within(pricing).getByText('$19')).toBeInTheDocument();
    expect(within(pricing).getByRole('button', { name: 'ReCut có đảm bảo CTR, CVR hoặc ROAS tốt hơn không?' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(tools).getByRole('heading', { name: 'Studio lồng tiếng' })).toBeInTheDocument();
    expect(within(tools).getByRole('img', { name: 'Studio lồng tiếng' })).toBeInTheDocument();
  });

  it('translates all six showcase scenes without changing the active scene on language switch', () => {
    renderPage();
    const showcase = document.getElementById('one-place')!;
    const scenes = [
      ['Desktop New', 'ReCut, ngay trên máy tính của bạn'],
      ['MCP & API Mới', 'Mô hình, tư liệu và quy trình vận hành ReCut, nay dành cho bạn'],
      ['Agent Mới', 'Thiết kế agent. Định hướng công việc.'],
      ['Tiện ích tích hợp Mới', 'ReCut, ngay nơi bạn sáng tạo.'],
      ['Kho tư liệu', 'Thư viện sáng tạo toàn cầu. Sẵn sàng sử dụng.'],
      ['Bộ công cụ sáng tạo', 'Sản xuất chuyên nghiệp từ đầu đến cuối'],
    ];
    for (const [tab, heading] of scenes) {
      fireEvent.click(within(showcase).getByRole('button', { name: tab, exact: true }));
      if (tab === 'Desktop New') changeLanguage('Tiếng Việt');
      expect(within(showcase).getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(within(showcase).getByRole('button', { name: 'Tạo biến thể' })).toBeInTheDocument();
  });

  it('preserves an in-progress showcase transition across a language switch', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    renderPage();
    const showcase = document.getElementById('one-place')!;
    fireEvent.click(within(showcase).getByRole('button', { name: 'Agents New', exact: true }));
    changeLanguage('Tiếng Việt');
    act(() => { vi.advanceTimersByTime(350); });
    expect(within(showcase).getByRole('heading', { name: 'Thiết kế agent. Định hướng công việc.' })).toBeInTheDocument();
  });

  it('keeps source-language anchors and model names stable', () => {
    renderPage();
    const hrefs = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    changeLanguage('Tiếng Việt');
    expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(hrefs);
    expect(screen.getByRole('heading', { name: 'CogVideoX' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stable Video Diffusion' })).toBeInTheDocument();
  });
});
