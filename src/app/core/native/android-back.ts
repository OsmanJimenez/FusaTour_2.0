export type BackAction = 'fullscreen' | 'keyboard' | 'dialog' | 'history' | 'home' | 'minimize';

/** The native Back gesture always unwinds UI chrome before routes. */
export function chooseBackAction(state: {
  fullscreen: boolean;
  editing: boolean;
  modal: boolean;
  home: boolean;
  canGoBack: boolean;
}): BackAction {
  if (state.fullscreen) return 'fullscreen';
  if (state.editing) return 'keyboard';
  if (state.modal) return 'dialog';
  if (state.home) return 'minimize';
  return state.canGoBack ? 'history' : 'home';
}

export function isHomeRoute(url: string): boolean {
  return url.split(/[?#]/, 1)[0] === '/';
}

export function getCurrentModal(document: Document): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>('tui-modal[role="dialog"], tui-modal[role="alertdialog"]'))
    .filter((modal) => !modal.hidden && modal.getAttribute('aria-hidden') !== 'true')
    .at(-1);
}

export function dismissModal(modal: HTMLElement): void {
  // Both the story dialog and Atralume gallery expose a real dismiss control.
  const close = modal.querySelector<HTMLButtonElement>(
    'button[atrDialogClose], button.atr-image-preview-panel__close, button[tuiButtonX]',
  );
  if (close) {
    close.click();
  } else {
    // Respect the dialog's own dismissal policy; do not remove DOM nodes.
    (modal.querySelector(':focus') ?? modal).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }),
    );
  }
}
