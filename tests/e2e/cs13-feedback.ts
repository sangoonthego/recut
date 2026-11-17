export type SaveFeedbackProbe = {
  capture: () => Map<HTMLElement, string>;
  visible: (previous: Map<HTMLElement, string>, cta: string) => boolean;
};

// Self-contained for page.evaluate. Both benchmark consumers use the same oracle.
export function installSaveFeedback() {
  const probe: SaveFeedbackProbe = {
    capture: () => new Map(Array.from(document.querySelectorAll<HTMLElement>('[data-sonner-toast]'))
      .map(node => [node, node.textContent ?? ''])),
    visible(previous, cta) {
      return Array.from(document.querySelectorAll<HTMLElement>('[data-sonner-toast]')).some(node => {
        const description = node.querySelector('[data-description]');
        const fresh = !previous.has(node) || previous.get(node) !== node.textContent;
        // A retained notification must acknowledge this Save's content. Legacy
        // title-only notifications qualify only when they are newly inserted.
        const matching = description ? description.textContent === cta : !previous.has(node);
        return fresh && matching && node.innerText.startsWith('Đã lưu thiết lập creative')
          && node.getClientRects().length > 0 && Number(getComputedStyle(node).opacity) > 0;
      });
    },
  };
  (window as unknown as { __cs13Feedback: SaveFeedbackProbe }).__cs13Feedback = probe;
}
