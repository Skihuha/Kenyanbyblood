import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
/** PUBLIC_URL https://…/bms puts every page and file under /bms. Without it the system has an address of its own. */
const base = new URL(process.env.PUBLIC_URL || 'http://x').pathname.replace(/\/*$/, '/');
export default defineConfig({
  base,
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: 'Kenyan By Blood Foundation', short_name: 'KBBF', description: 'Find a blood drive, book your place and follow your donation.', theme_color: '#000000', background_color: '#ffffff', display: 'standalone', start_url: base + 'me', icons: [{ src: base + 'img/emblem-192.png', sizes: '192x192', type: 'image/png' }, { src: base + 'img/emblem-512.png', sizes: '512x512', type: 'image/png' }] },
    // The app shell only. Answers from the server are never put in the browser's cache; offline data is encrypted separately.
    workbox: { globPatterns: ['**/*.{js,css,html,woff2}', 'img/emblem*', 'img/*-480.webp'], globIgnores: ['**/mkenya-*', '**/scene-*'], navigateFallback: base + 'index.html', navigateFallbackDenylist: [/\/api\//, /\/healthz$/, /\/readyz$/], runtimeCaching: [{ urlPattern: /\/img\/.*-1200\.webp$/, handler: 'CacheFirst', options: { cacheName: 'photos', expiration: { maxEntries: 30 } } }] },
  })],
  css: { postcss: {} }, // stops the search in parent folders, where the website keeps its own Tailwind 3 settings
  server: { port: 5173, proxy: { '/api': 'http://localhost:8080' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1000 },
});
