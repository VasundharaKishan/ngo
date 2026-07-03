import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import viteCompression from 'vite-plugin-compression'
import { visualizer } from 'rollup-plugin-visualizer'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt', 'apple-touch-icon.png'],
      manifest: {
        name: 'Foundation NGO',
        short_name: 'Foundation',
        description: 'Support meaningful causes through our foundation',
        theme_color: '#4CAF50',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // 3MB
        runtimeCaching: [
          {
            // Same-origin public read-only endpoints only. The old pattern
            // (^https://api.*) matched a hostname that never exists here, so the
            // rule was dead. Donation/checkout/admin APIs are deliberately NOT
            // cached — stale responses there are worse than a network error.
            urlPattern: ({ url, request, sameOrigin }: { url: URL; request: Request; sameOrigin: boolean }) =>
              request.method === 'GET' &&
              sameOrigin &&
              url.pathname.startsWith('/api/public/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 5 // 5 minutes
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'images-cache',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30 // 30 days
              }
            }
          }
        ]
      }
    }),
    viteCompression({
      algorithm: 'gzip',
      ext: '.gz',
      threshold: 10240
    }),
    viteCompression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 10240
    }),
    visualizer({
      filename: './stats.html',
      open: false,
      gzipSize: true,
      brotliSize: true
    })
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    // On Vercel, build to a local `dist/` so Vercel's static deploy can
    // pick it up. Locally and in the Spring Boot package step, build into
    // the backend's resources/static so `mvn package` ships the SPA in
    // the JAR. Vercel sets VERCEL=1 in the build environment.
    outDir: process.env.VERCEL
      ? 'dist'
      : '../foundation-backend/src/main/resources/static',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Function form: the object form's bare-specifier matching missed
        // react-dom/client, leaving ~93KB gzip of react-dom in the entry chunk
        // where it busts the cache on every deploy. @sentry/* is deliberately
        // NOT assigned a chunk — it is only ever imported dynamically, so
        // Rollup emits it as an async chunk loaded off the critical path.
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) {
              return 'react-vendor'
            }
            return undefined
          }
          // Pages are all lazy() routes — letting Rollup chunk them naturally
          // avoids a chunk-graph edge that made the entry modulepreload the
          // whole admin bundle on the public homepage (measured in Lighthouse).
          return undefined
        }
      }
    },
    chunkSizeWarningLimit: 600,
    minify: 'esbuild',
    sourcemap: false,
    cssCodeSplit: true
  }
})
