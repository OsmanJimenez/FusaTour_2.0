import { bootstrapApplication } from '@angular/platform-browser';
import { ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { Router } from '@angular/router';
import { App as CapacitorApp } from '@capacitor/app';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { provideAtralume } from '@osmanjimenez/atralume';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { chooseBackAction, dismissModal, getCurrentModal, isHomeRoute } from './app/core/native/android-back';
import { FusaOtaService } from './app/core/native/fusa-ota.service';

document.documentElement.classList.add('native-android');
const browserConfig: ApplicationConfig = { providers: [provideAtralume()] };

bootstrapApplication(App, mergeApplicationConfig(appConfig, browserConfig))
  .then(async (application) => {
    const router = application.injector.get(Router);
    const ota=application.injector.get(FusaOtaService);
    const applyBars = () => {
      const dark = document.documentElement.classList.contains('dark');
      void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
    };
    const themeObserver = new MutationObserver(applyBars);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    applyBars();

    const listener = await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if(ota.restartLocked())return;
      const focused = document.activeElement;
      const modal = getCurrentModal(document);
      const editing = focused instanceof HTMLElement && focused.matches('input:not([readonly]), textarea:not([readonly]), [contenteditable="true"]');
      switch (chooseBackAction({ fullscreen: !!document.fullscreenElement, editing, modal: !!modal, home: isHomeRoute(router.url), canGoBack })) {
        case 'fullscreen': void document.exitFullscreen().catch(() => undefined); break;
        case 'keyboard': (focused as HTMLElement).blur(); break;
        case 'dialog': dismissModal(modal!); break;
        case 'history': window.history.back(); break;
        case 'home': void router.navigateByUrl('/', { replaceUrl: true }); break;
        case 'minimize': void CapacitorApp.minimizeApp(); break;
      }
    });
    application.onDestroy(() => {
      themeObserver.disconnect();
      void listener.remove();
    });
  })
  .catch((err) => console.error(err));
