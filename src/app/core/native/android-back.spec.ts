import { chooseBackAction, dismissModal, getCurrentModal, isHomeRoute } from './android-back';

const base = { fullscreen: false, editing: false, modal: false, home: false, canGoBack: true };
describe('Android Back', () => {
  it('unwinds fullscreen, keyboard and modal before router history', () => {
    expect(chooseBackAction({ ...base, fullscreen: true, editing: true, modal: true })).toBe('fullscreen');
    expect(chooseBackAction({ ...base, editing: true, modal: true })).toBe('keyboard');
    expect(chooseBackAction({ ...base, modal: true, home: true })).toBe('dialog');
    expect(chooseBackAction(base)).toBe('history');
  });
  it('returns a direct deep link to home and minimizes only from the root', () => {
    expect(chooseBackAction({ ...base, canGoBack: false })).toBe('home');
    expect(chooseBackAction({ ...base, home: true })).toBe('minimize');
    expect(isHomeRoute('/')).toBe(true);
    expect(isHomeRoute('/?search=abc')).toBe(true);
    expect(isHomeRoute('/blog/monumento-lucho-herrera/')).toBe(false);
  });
  it('closes the uppermost accessible modal through its real close button', () => {
    const host = document.createElement('div');
    host.innerHTML = '<tui-modal role="dialog"><button atrDialogClose>Story</button></tui-modal><tui-modal role="dialog"><button class="atr-image-preview-panel__close">Image</button></tui-modal><tui-modal role="dialog" aria-hidden="true"></tui-modal>';
    document.body.append(host);
    try {
      const modal = getCurrentModal(document)!;
      const clicked = vi.fn();
      modal.querySelector('button')!.addEventListener('click', clicked);
      dismissModal(modal);
      expect(clicked).toHaveBeenCalledTimes(1);
      expect(modal.textContent).toBe('Image');
    } finally {
      host.remove();
    }
  });
});
