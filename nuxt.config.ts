import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { casePacketEnv } from './lib/casepacket-env.mjs'
import { documentPolicy, inlineScriptHashes } from './scripts/document-policy.mjs'
import { discoveryHeaders, NO_INDEX } from './scripts/discovery.mjs'
import {
  renderLlmsIndex,
  renderProductMarkdown,
  renderSitemap,
} from './scripts/generate-content.mjs'
import { loadSiteConfig, publicPages, publicRedirects } from './scripts/site-config.mjs'

const settings = loadSiteConfig(
  casePacketEnv('LOCAL_TRIAL_BUILD_DIR') ? { env: { ...process.env } } : undefined,
)
const staticExport = process.env.NITRO_PRESET === 'static'
const seoHeaders = discoveryHeaders(settings)
const publicPagePaths: string[] = publicPages(settings).map(({ path }) => path)
const { googleTagManagerId } = settings
function sourcePath(path: string) {
  const nativePath = fileURLToPath(new URL(path, import.meta.url))
  return process.platform === 'win32' ? nativePath.replaceAll('\\', '/') : nativePath
}

export default defineNuxtConfig({
  buildDir: casePacketEnv('LOCAL_TRIAL_BUILD_DIR') || '.nuxt',
  compatibilityDate: '2026-10-30',
  devtools: { enabled: false },
  telemetry: false,
  ssr: true,
  // Public pages use document links to the Nuxt server for sign-in and registration.
  // Keep the routes available to link checks, but ship their layout and media only with the server.
  ignore: staticExport ? ['app/layouts/account-access.vue'] : [],
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
    // Bundle the ESM icons so Netlify never requires Nuxt's ESM Vue runtime from CommonJS.
    ssr: { noExternal: ['@lucide/vue'] },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              // Let Vite split form, menu and dialog code by the routes that use it.
              codeSplitting: {
                groups: [
                  { name: 'app-entry', tags: ['$initial'], priority: 10 },
                  {
                    name: 'icons',
                    test: /[\\/]node_modules[\\/]@lucide[\\/]vue[\\/]/,
                    includeDependenciesRecursively: false,
                  },
                ],
              },
            },
          },
        },
      },
    },
  },
  typescript: { strict: true, typeCheck: false },
  sourcemap: { server: false, client: false },
  runtimeConfig: {
    seoBlogApiBaseUrl: '',
    seoBlogApiKey: '',
    guideDiscovery: {
      sitemap: renderSitemap(settings),
      index: renderLlmsIndex(settings),
      full: renderProductMarkdown(settings),
    },
    publicPagePaths,
    googleTagManagerId,
    publicPageRedirects: publicRedirects(settings),
    public: {
      casepacket: {
        siteUrl: settings.siteUrl,
        indexable: settings.indexable,
        earlyAccessEnabled: settings.earlyAccessEnabled,
      },
    },
  },
  appConfig: {
    publicPagePaths,
    guidesEnabled: !staticExport,
    publicSeo: { siteUrl: settings.siteUrl, indexable: settings.indexable },
  },
  app: {
    head: {
      title: settings.facts.name,
      htmlAttrs: { lang: settings.facts.language },
      charset: 'utf-8',
      viewport: 'width=device-width, initial-scale=1',
      meta: [
        { name: 'robots', content: NO_INDEX },
        { name: 'theme-color', content: '#070b1b' },
        { name: 'color-scheme', content: 'light dark' },
        { name: 'format-detection', content: 'telephone=no' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
        {
          key: 'body-font',
          rel: 'preload',
          href: '/fonts/plus-jakarta-sans-latin-variable.woff2',
          as: 'font',
          type: 'font/woff2',
          crossorigin: '',
        },
      ],
      script: [
        { key: 'casepacket-theme-init', src: '/theme-init.js' },
        { key: 'casepacket-motion-init', src: '/motion-init.js', defer: true },
      ],
    },
    pageTransition: false,
    viewTransition: true,
  },
  // Component traces in the browser can contain private session route parameters.
  features: { inlineStyles: false, devLogs: false },
  experimental: { payloadExtraction: true, viewTransition: true },
  hooks: {
    'build:manifest'(manifest) {
      // Nuxt otherwise speculates on every layout, even fetching the background
      // MP4 a second time. Keep active module preloads and NuxtLink navigation.
      for (const asset of Object.values(manifest)) asset.prefetch = false
    },
    'nitro:init'(nitro) {
      // The export script and Netlify handle compression for their own targets.
      if (nitro.options.preset === 'node-server' && !nitro.options.dev) {
        nitro.options.compressPublicAssets = true
      }
      nitro.hooks.hook('prerender:config', (config) => {
        // Render from the current build, even when a prior context left HTML in .output.
        config.serveStatic = false
      })
      nitro.hooks.hook('prerender:generate', async (page) => {
        const route = page.route?.replace(/\/?$/, '/')
        if (!route || !page.contents || page.error) return
        if (nitro.options.preset === 'netlify' && publicPagePaths.includes(route)) {
          // Netlify serves prerendered assets directly, so copy their CSP to _headers.
          const rule = (nitro.options.routeRules[route] ??= {})
          const headers = (rule.headers ??= {})
          headers['Content-Security-Policy'] = documentPolicy(
            inlineScriptHashes(page.contents),
            Boolean(googleTagManagerId),
          )
        }
        const homepage = route === settings.facts.homepage.path
        if (!homepage && !settings.features.some(({ path }: { path: string }) => path === route))
          return

        const assets = nitro.options.publicAssets.find(
          ({ baseURL }) => baseURL?.replace(/\/$/, '') === '/_nuxt',
        )
        if (!assets) return

        // Keep link previews within a short range request, after the hero preload.
        const firstStylesheet = page.contents.indexOf('<link rel="stylesheet"')
        if (firstStylesheet !== -1) {
          const previews: string[] = []
          const tail = page.contents
            .slice(firstStylesheet)
            .replace(/<meta (?:property="og:|name="twitter:)[^>]*>/g, (tag) => {
              previews.push(tag)
              return ''
            })
          page.contents = page.contents.slice(0, firstStylesheet) + previews.join('') + tail
        }

        const stylesheets = page.contents.matchAll(
          /<link rel="stylesheet" href="(\/_nuxt\/[\w.-]+\.css)"[^>]*>/g,
        )
        for (const [tag, href] of stylesheets) {
          if (!href) continue
          // Keep the homepage route stylesheet visible to Vite's hydration loader.
          if (homepage && !href.startsWith('/_nuxt/entry.')) continue
          const css = await readFile(join(assets.dir, href.slice('/_nuxt/'.length)), 'utf8')
          const attribute = homepage ? 'data-homepage-styles' : 'data-prerendered-styles'
          page.contents = page.contents.replace(
            tag,
            () => `<style ${attribute}="${href}">${css.replace(/<\/style/gi, '<\\/style')}</style>`,
          )
        }
      })
    },
    'pages:extend'(pages) {
      // The public static export cannot serve the guide API or authenticated
      // staff reports. Keep both sets of routes in the normal server build.
      if (staticExport) {
        for (const page of [...pages]) {
          if (/^\/(?:guides|internal)(?:\/|$)/.test(page.path)) pages.splice(pages.indexOf(page), 1)
        }
      }
      for (const { path } of settings.features) {
        pages.push({
          name: path.slice(1, -1),
          path,
          file: sourcePath('./app/components/landing/FeaturePage.vue'),
          meta: { key: path },
        })
      }
    },
  },
  prerender: {
    crawlLinks: false,
    routes: publicPagePaths,
  },
  nitro: {
    externals: {
      inline: [
        /\/lib\/casepacket-env\.mjs$/,
        /\/scripts\/(?:discovery|document-policy|static-response|xml)\.mjs$/,
        /\/shared\/public-document-path\.mjs$/,
      ],
    },
    prerender: { failOnError: true, concurrency: 4 },
  },
  serverHandlers: [
    {
      route: '/.netlify/functions/early-access',
      handler: sourcePath('./server/handlers/early-access.ts'),
    },
  ],
  routeRules: {
    '/internal/downloads': { redirect: '/internal/customers' },
    ...Object.fromEntries(Object.entries(seoHeaders).map(([path, headers]) => [path, { headers }])),
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        ...seoHeaders['/**'],
      },
    },
    '/_nuxt/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    '/_nuxt/builds/latest.json': { headers: { 'Cache-Control': 'no-cache' } },
    '/fonts/**': {
      headers: { 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' },
    },
    '/brand/**': { headers: { 'Cache-Control': 'public, max-age=86400' } },
    '/og/**': { headers: { 'Cache-Control': 'public, max-age=86400' } },
  },
})
