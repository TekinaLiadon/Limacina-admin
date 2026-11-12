import { describe, it, expect, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const runtimeConfig = vi.hoisted(() => ({ apiBase: '' }))

vi.mock(import('nuxt/kit'), () => ({
  useRuntimeConfig: () => ({ public: { apiBase: runtimeConfig.apiBase } }),
}))

interface ReadyHookHost {
  options: { _prepare: boolean }
}

interface NuxtConfigModule {
  hooks: { ready: (nuxt: ReadyHookHost) => void }
}

const runReady = async (apiBase: string, prepare: boolean): Promise<void> => {
  runtimeConfig.apiBase = apiBase
  vi.stubGlobal('defineNuxtConfig', (config: unknown) => config)
  const module = await import('../nuxt.config')
  const nuxtConfig = module.default as unknown as NuxtConfigModule
  nuxtConfig.hooks.ready({ options: { _prepare: prepare } })
}

describe('api base guard', () => {
  it('fails the build when the api base is empty', async () => {
    await expect(runReady('', false)).rejects.toThrow('NUXT_PUBLIC_API_BASE')
  })

  it('fails the build when the api base is blank', async () => {
    await expect(runReady('   ', false)).rejects.toThrow('NUXT_PUBLIC_API_BASE')
  })

  it('fails the build when the api base is relative and would resolve under /panel', async () => {
    await expect(runReady('/v1', false)).rejects.toThrow('NUXT_PUBLIC_API_BASE')
  })

  it('fails the build when the api base ends with a slash and would produce a double slash', async () => {
    await expect(runReady('http://localhost:3005/', false)).rejects.toThrow('NUXT_PUBLIC_API_BASE')
  })

  it('passes the build when the api base is an absolute http(s) url', async () => {
    await expect(runReady('http://localhost:3005', false)).resolves.toBeUndefined()
    await expect(runReady('https://panel.example.com', false)).resolves.toBeUndefined()
  })

  it('skips the guard for type generation and postinstall prepare', async () => {
    await expect(runReady('', true)).resolves.toBeUndefined()
  })
})

describe('env example', () => {
  it('documents an absolute NUXT_PUBLIC_API_BASE', async () => {
    const content = await readFile(path.resolve(import.meta.dirname, '../.env.example'), 'utf8')

    expect(content).toMatch(/^NUXT_PUBLIC_API_BASE=https?:\/\/\S+$/mu)
  })
})
