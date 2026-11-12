import { useRuntimeConfig } from 'nuxt/kit'

const API_BASE_ENV = 'NUXT_PUBLIC_API_BASE'
const PREPARE_OPTION = '_prepare'

const isHttpUrl = (value: string): boolean => {
  if (value.endsWith('/')) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const assertApiBase = (apiBase: unknown, prepare: boolean): void => {
  if (prepare) return
  if (typeof apiBase === 'string' && isHttpUrl(apiBase.trim())) return
  throw new Error(
    `${API_BASE_ENV} не задан, не является абсолютным http(s) URL или содержит завершающий слэш: ${JSON.stringify(apiBase)}. ` +
      `Скопируйте .env.example в .env и укажите ${API_BASE_ENV} либо задайте переменную окружения.`,
  )
}

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  nitro: {
    static: true,
  },
  devtools: { enabled: true },
  css: ['~/assets/css/main.scss'],
  runtimeConfig: {
    public: {
      apiBase: "",
    }
  },
  app: {
    baseURL: '/panel',
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'Limacina',
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/panel/icon.svg' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400&family=JetBrains+Mono:wght@400&display=swap',
        },
      ],
    },
  },
  hooks: {
    ready(nuxt) {
      const options = nuxt.options as unknown as Record<string, boolean | undefined>
      const publicConfig = useRuntimeConfig().public as { apiBase?: unknown }
      assertApiBase(publicConfig.apiBase, options[PREPARE_OPTION] === true)
    },
    'vite:extendConfig'(config, { isClient }) {
      if (!isClient) return
      interface ViteEnvironments { environments?: Record<string, object> }
      const mutable = config as unknown as ViteEnvironments
      if (!mutable.environments) mutable.environments = {}
      if (!mutable.environments.ssr) {
        mutable.environments.ssr = {
          build: {
            rollupOptions: {
              input: 'virtual:nuxt/spa-mock',
            },
          },
        }
      }
    },
  },
})
