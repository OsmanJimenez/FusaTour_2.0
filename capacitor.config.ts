import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.osmanjimenez.fusatour',
  appName: 'FusaTour',
  webDir: 'dist/fusatour-android/browser',
  // The catalog, photos and 360° views are bundled. No remote server.url.
  plugins: {
    SystemBars: {
      // Keep the existing layout within system bars even on recent WebViews.
      insetsHandling: 'native',
      initialViewportFitValueHint: 'contain',
    },
    CapacitorHttp: { disabled: true },
    CapacitorCookies: { disabled: true },
  },
};

export default config;
