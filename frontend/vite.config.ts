import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Service worker próprio (src/sw.ts) para suportar notificações push
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Só o subconjunto latino da fonte vai para a cache offline (os outros são carregados se forem precisos)
        globIgnores: ['**/open-sans-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,hebrew,math,symbols}-*.woff2'],
      },
      devOptions: { enabled: false },
      manifest: {
        id: '/',
        name: 'YME APP - Plataforma Interna de Membros',
        short_name: 'YME APP',
        description: 'Carteira, avaliações SAD, calendário e pedidos dos membros da Young Minho Enterprise.',
        lang: 'pt-PT',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fafbfc',
        theme_color: '#151e33',
        categories: ['business', 'productivity'],
        icons: [
          { src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Carteira', short_name: 'Carteira', url: '/wallet', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Calendário', short_name: 'Calendário', url: '/calendar', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Avaliações SAD', short_name: 'SAD', url: '/sad', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Bibliotecas grandes em ficheiros separados (melhor cache entre versões)
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query', 'axios'],
          charts: ['recharts'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true, secure: false },
      '/uploads': { target: 'http://localhost:3001', changeOrigin: true, secure: false },
    },
  },
});
