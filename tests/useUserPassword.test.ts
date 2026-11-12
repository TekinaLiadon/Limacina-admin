import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref, computed } from 'vue'
import { useApi } from '~/composables/useApi'
import { useUserAction } from '~/composables/useUserAction'
import { useUserPassword } from '~/composables/useUserPassword'
import { ApiEndpoint } from '~/api/endpoints'

const API = 'http://api.test'

interface FetchCallOptions {
  method?: string
  headers: Record<string, string>
  body?: unknown
}

const fetchMock = vi.fn<(url: string, opts: FetchCallOptions) => Promise<unknown>>()
const navigateMock = vi.fn<(to: string) => unknown>()

vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('navigateTo', navigateMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: API } }))
vi.stubGlobal('useApi', useApi)
vi.stubGlobal('useUserAction', useUserAction)
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)

describe('useUserPassword', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateMock.mockReset()
  })

  it('accepts a password of 128 characters and sends it intact', async () => {
    fetchMock.mockResolvedValue({ success: true })
    const state = useUserPassword()

    state.username.value = 'john'
    state.password.value = 'a'.repeat(128)

    expect(state.valid.value).toBeTruthy()

    await state.submit()

    expect(fetchMock.mock.calls[0][0]).toBe(`${API}${ApiEndpoint.AdminUserPassword}`)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'PATCH',
      body: { username: 'john', password: 'a'.repeat(128) },
    })
  })

  it('rejects a 129-character password without sending it', async () => {
    const state = useUserPassword()

    state.username.value = 'john'
    state.password.value = 'a'.repeat(129)

    expect(state.valid.value).toBeFalsy()

    await state.submit()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the 6-character minimum boundary', () => {
    const state = useUserPassword()

    state.username.value = 'john'
    state.password.value = 'a'.repeat(5)
    expect(state.valid.value).toBeFalsy()

    state.password.value = 'a'.repeat(6)
    expect(state.valid.value).toBeTruthy()
  })
})
