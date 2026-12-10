import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { DefaultUrlSerializer, provideRouter, UrlSerializer, UrlTree } from '@angular/router';
import { routes } from './app.routes';

class TrailingSlashUrlSerializer extends DefaultUrlSerializer {
  override serialize(tree: UrlTree): string {
    const url = super.serialize(tree);
    const boundary = url.search(/[?#]/);
    const path = boundary === -1 ? url : url.slice(0, boundary);
    const suffix = boundary === -1 ? '' : url.slice(boundary);
    return (path.endsWith('/') ? path : path + '/') + suffix;
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    provideRouter(routes),
    { provide: UrlSerializer, useClass: TrailingSlashUrlSerializer },
  ],
};
