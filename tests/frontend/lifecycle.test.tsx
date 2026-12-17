import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductAnalysisModal } from '@/components/projects/ProductAnalysisModal';
import { MockAdPlayer } from '@/components/media/MockAdPlayer';
import { OnePlaceShowcase } from '@/components/magnific/showcase/OnePlaceShowcase';
import { Carousel } from '@/components/ui/carousel';
import { demoScenes } from '@/data/demoScenes';
import { useReCutStore } from '@/store/useReCutStore';
import { browserStubs, mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

const engine = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn(), canScrollPrev: () => false, canScrollNext: () => false,
  scrollPrev: vi.fn(), scrollNext: vi.fn() }));
// Mock only the external carousel engine, never App/route decisions or ReCut components.
vi.mock('embla-carousel-react', () => ({ default: () => [() => {}, engine] }));
afterEach(resetBaseline);
describe('Timer/listener/object URL ownership', () => {
  it('L06 VERIFIED_PASS analysis modal closes/unmounts cleanly and never treats animation as business completion', async () => {
    browserStubs(); vi.useFakeTimers(); const complete = vi.fn();
    const props = { isOpen: true, onOpenChange: vi.fn(), onComplete: complete,
      product: { id: 'nuvia', name: 'Nuvia', brand: 'Nuvia', type: 'Cream', tags: [], price: 'Demo', image: '/mock-media/generation/nuvia-cream.jpg' } };
    const intervals = vi.spyOn(globalThis, 'setInterval'); const clear = vi.spyOn(globalThis, 'clearInterval');
    const mounted = render(<ProductAnalysisModal {...props} />);
    const ids = intervals.mock.calls.map((call, index) => [call[1], intervals.mock.results[index].value])
      .filter(([delay]) => delay === 100 || delay === 600).map(([, id]) => id);
    expect(ids).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(4800); });
    expect(complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Tiếp tục/ })); expect(complete).toHaveBeenCalledTimes(1);
    mounted.rerender(<ProductAnalysisModal {...props} isOpen={false} />);
    for (const id of ids) expect(clear).toHaveBeenCalledWith(id);
    mounted.rerender(<ProductAnalysisModal {...props} />); mounted.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(complete).toHaveBeenCalledTimes(1);
  });
  it('L07 VERIFIED_PASS player cancels RAF on unmount; selected scene seeks canonical timestamp', () => {
    browserStubs(); const raf = vi.fn(() => 77); const cancel = vi.fn(); const time = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf); vi.stubGlobal('cancelAnimationFrame', cancel);
    const mounted = render(<MockAdPlayer scenes={demoScenes} selectedSceneIndex={3} onTimeUpdate={time} />);
    expect(time).toHaveBeenLastCalledWith(demoScenes[3].startTime);
    fireEvent.click(screen.getByRole('button', { name: 'Phát' })); expect(raf).toHaveBeenCalledTimes(1);
    mounted.unmount(); expect(cancel).toHaveBeenCalledWith(77);
  });
  it('L02 FE-DEFECT-012 clears the Variants preview interval on route removal', async () => {
    vi.useFakeTimers(); mockPublicTransport(); const intervals = vi.spyOn(globalThis, 'setInterval');
    const clear = vi.spyOn(globalThis, 'clearInterval'); const mounted = mountApp('/app/projects/demo/variants');
    await act(async () => { await vi.dynamicImportSettled(); });
    fireEvent.click(screen.getAllByTitle('Xem video preview')[0]);
    const dialog = screen.getByRole('dialog');
    const player = dialog.querySelector('button.absolute.inset-0');
    expect(player).not.toBeNull(); fireEvent.click(player!);
    const index = intervals.mock.calls.findIndex(call => call[1] === 1000);
    expect(index).toBeGreaterThanOrEqual(0);
    const timer = intervals.mock.results[index].value; mounted.unmount();
    expect(clear).toHaveBeenCalledWith(timer);
  });
  it('L03 FE-DEFECT-013 Remake cancels pending generation after unmount', async () => {
    vi.useFakeTimers(); useReCutStore.getState().loadDemo(); useReCutStore.getState().completeAnalysis();
    useReCutStore.setState({ projectMode: 'Optimizer', pipelineStage: 'VARIANTS_READY' });
    mockPublicTransport(); const mounted = mountApp('/app/projects/demo/remake');
    await act(async () => { await vi.dynamicImportSettled(); });
    fireEvent.click(screen.getByRole('button', { name: /Tạo.*biến thể/ })); mounted.unmount();
    expect(useReCutStore.getState().variants).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(1800); });
    expect(useReCutStore.getState().pipelineStage).toBe('VARIANTS_READY');
    expect(useReCutStore.getState().variants).toHaveLength(0);
  });
  it('L04 VERIFIED_PASS Google initiation cannot simulate login after page removal', async () => {
    const signInWithGoogle = vi.fn().mockResolvedValue(undefined);
    const port = {
      signInWithGoogle,
      getSession: async () => null,
      getAccessToken: async () => null,
      refreshSession: async () => null,
      subscribe: () => () => {},
      signOut: async () => {},
    };
    mockPublicTransport(); const mounted = mountApp('/auth', 'unconfigured', port);
    const button = await screen.findByRole('button', { name: 'Continue with Google' });
    expect(button).toBeEnabled();
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(button); await Promise.resolve(); });
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    mounted.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(window.location.pathname).toBe('/auth');
  });
  it('L05 KNOWN_DEFECT FE-DEFECT-015 Showcase transition schedules second timeout after unmount', async () => {
    browserStubs(); vi.useFakeTimers(); const timers = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout'); const mounted = render(<OnePlaceShowcase />);
    fireEvent.click(screen.getByRole('button', { name: /Desktop/ }));
    const index = timers.mock.calls.findIndex(call => call[1] === 140); expect(index).toBeGreaterThanOrEqual(0);
    const pending = timers.mock.results[index].value; mounted.unmount();
    expect(clear).not.toHaveBeenCalledWith(pending);
    await act(async () => { await vi.advanceTimersByTimeAsync(140); });
    expect(timers.mock.calls.some(call => call[1] === 180)).toBe(true);
  });
  it('L08 CURRENT_BEHAVIOR Carousel explicitly removes select only; real Embla destroy clears both subscriptions', () => {
    // External engine is mocked here: this is NOT proof of a production leak.
    // Installed embla-carousel-react destroys the API on unmount; Embla EventHandler.clear removes all events.
    engine.on.mockClear(); engine.off.mockClear();
    const mounted = render(<Carousel><span>Slide</span></Carousel>); mounted.unmount();
    const reinit = engine.on.mock.calls.find(([event]) => event === 'reInit');
    expect(reinit).toBeDefined();
    expect(engine.off).toHaveBeenCalledWith('select', reinit![1]);
    expect(engine.off).not.toHaveBeenCalledWith('reInit', reinit![1]);
  });
  it('L05 VERIFIED_PASS reduced-motion Showcase changes scene immediately without transition timers', () => {
    browserStubs(); vi.useFakeTimers();
    const base = window.matchMedia;
    vi.stubGlobal('matchMedia', (query: string) => ({ ...base(query), matches: query.includes('prefers-reduced-motion') }));
    const timers = vi.spyOn(globalThis, 'setTimeout'); const changed = vi.fn();
    const mounted = render(<OnePlaceShowcase onTabChange={changed} />);
    fireEvent.click(screen.getByRole('button', { name: /Desktop/ }));
    expect(changed).toHaveBeenCalledWith('desktop');
    expect(timers.mock.calls.some(call => call[1] === 140 || call[1] === 180)).toBe(false);
    mounted.unmount();
  });
  it('L09 VERIFIED_PASS Sidebar key subscription is removed; collapse and Ctrl+K work', () => {
    mockPublicTransport(); const add = vi.spyOn(window, 'addEventListener'); const remove = vi.spyOn(window, 'removeEventListener');
    const mounted = mountApp('/app/projects/demo/product');
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' }));
    expect(screen.getByRole('button', { name: 'Mở rộng thanh điều hướng' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true }); expect(screen.getByRole('dialog')).toBeInTheDocument();
    const listeners = add.mock.calls.filter(([name]) => name === 'keydown').map(([, fn]) => fn);
    mounted.unmount();
    for (const listener of listeners) expect(remove).toHaveBeenCalledWith('keydown', listener);
  });
  it('L01 KNOWN_DEFECT FE-DEFECT-017 Upload creates image URL without revoke on replacement/unmount', () => {
    mockPublicTransport(); const create = vi.fn(() => 'blob:fixture'); const revoke = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    const mounted = mountApp('/app/projects/demo/product'); fireEvent.click(screen.getByTestId('product-manual-mode'));
    const fileInput = mounted.container.querySelector('input[type="file"]'); expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, { target: { files: [new File(['image'], 'cream.png', { type: 'image/png' })] } });
    fireEvent.change(fileInput!, { target: { files: [new File(['image2'], 'second.png', { type: 'image/png' })] } });
    expect(create).toHaveBeenCalledTimes(2); mounted.unmount(); expect(revoke).not.toHaveBeenCalled();
  });
  for (const id of ['012', '013', '014', '015', '017'])
    it.todo(`DESIRED_ACCEPTANCE FE-DEFECT-${id} / FE-EFFECT-CLEANUP: remove owned resources on unmount`);
});
