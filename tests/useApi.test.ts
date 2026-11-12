import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useApi } from '~/composables/useApi'
import { useAuth } from '~/composables/useAuth'
import { readCookie, writeCookie } from '~/utils/authCookies'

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
vi.stubGlobal('ref', ref)
vi.stubGlobal('useApi', useApi)

const ok = <TData>(data: TData): Promise<TData> => Promise.resolve(data)

const fail = (statusCode: number, data?: Record<string, unknown>): Promise<never> =>
  Promise.reject(Object.assign(new Error(`Request failed with ${statusCode}`), { statusCode, data }))

const tokens = (access_token: string, refresh_token: string, role = 'admin', username = 'john'): {
  tokens: { access_token: string, refresh_token: string }
  role: string
  username: string
} => ({
  tokens: { access_token, refresh_token },
  role,
  username,
})

const routeByUrl = (
  routes: Record<string, () => Promise<unknown>>,
  fallback: () => Promise<unknown>,
): ((url: string) => Promise<unknown>) =>
  (url) => {
    const handler = routes[url] ?? fallback
    return handler()
  }

const failOnce = (success: () => Promise<unknown>): (() => Promise<unknown>) => {
  let calls = 0
  return () => {
    calls += 1
    return calls === 1 ? fail(401) : success()
  }
}

const resetState = (): void => {
  fetchMock.mockReset()
  navigateMock.mockReset()
  writeCookie('auth_token', null)
  writeCookie('refresh_token', null)
  writeCookie('user_role', null)
  writeCookie('user_name', null)
}

describe('useApi', () => {
  beforeEach(resetState)

  describe('successful requests', () => {
    it('returns data on success', async () => {
      fetchMock.mockReturnValue(ok({ value: 42 }))

      const { data, error, pending } = await useApi().get<{ value: number }>('/v1/panel/users')

      expect(data.value).toStrictEqual({ value: 42 })
      expect(error.value).toBeNull()
      expect(pending.value).toBeFalsy()
    })

    it('attaches Authorization header from auth_token cookie', async () => {
      writeCookie('auth_token', 'access-1')
      fetchMock.mockReturnValue(ok({}))

      await useApi().get('/v1/panel/users')

      expect(fetchMock.mock.calls[0][1].headers).toStrictEqual({ Authorization: 'Bearer access-1' })
    })

    it('sends no Authorization header without cookie', async () => {
      fetchMock.mockReturnValue(ok({}))

      await useApi().get('/v1/panel/users')

      expect(fetchMock.mock.calls[0][1].headers).toStrictEqual({})
    })

    it('serializes query params', async () => {
      fetchMock.mockReturnValue(ok({}))

      await useApi().get('/v1/panel/logs', { date: '2026-01-01', limit: 100 })

      expect(fetchMock.mock.calls[0][0]).toBe(`${API}/v1/panel/logs?date=2026-01-01&limit=100`)
    })

    it('passes method and body for post, patch and del', async () => {
      fetchMock.mockReturnValue(ok({ success: true }))
      const { post, patch, del } = useApi()

      await post('/v1/panel/users', { username: 'john' })
      await patch('/v1/panel/users/approve', { username: 'john', approved: true })
      await del('/v1/panel/users/john')

      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', body: { username: 'john' } })
      expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PATCH', body: { username: 'john', approved: true } })
      expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'DELETE' })
    })
  })

  describe('errors', () => {
    it('sets error from response message', async () => {
      fetchMock.mockReturnValue(fail(500, { message: 'Внутренняя ошибка' }))

      const { data, error } = await useApi().get('/v1/panel/users')

      expect(data.value).toBeNull()
      expect(error.value).toBe('Внутренняя ошибка')
    })

    it('takes the first message from validation errors array', async () => {
      fetchMock.mockReturnValue(fail(400, { message: ['limit must be an integer', 'limit must be positive'] }))

      const { error } = await useApi().get('/v1/panel/users')

      expect(error.value).toBe('limit must be an integer')
    })

    it('falls back to error message when no message in response', async () => {
      fetchMock.mockReturnValue(fail(503))

      const { error, cause } = await useApi().get('/v1/panel/users')

      expect(error.value).toBe('Request failed with 503')
      expect(cause.value).toBeTruthy()
    })

    it('falls back to a generic message', async () => {
      fetchMock.mockRejectedValue({ statusCode: 503 })

      const { error } = await useApi().get('/v1/panel/users')

      expect(error.value).toBe('Request failed')
    })
  })

  describe('session invalidation', () => {
    it('sends invalidate request with refresh token', async () => {
      writeCookie('refresh_token', 'r-1')
      fetchMock.mockReturnValue(ok({ success: true }))

      useApi().invalidateSession()
      await Promise.resolve()

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/invalidate`, {
        method: 'POST',
        body: { refresh_token: 'r-1' },
      })
    })

    it('does nothing without refresh token cookie', async () => {
      fetchMock.mockReturnValue(ok({ success: true }))

      useApi().invalidateSession()
      await Promise.resolve()

      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('swallows invalidate errors', async () => {
      writeCookie('refresh_token', 'r-1')
      fetchMock.mockReturnValue(fail(400))

      useApi().invalidateSession()
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    })

    it('invalidates session when refresh fails', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'dead-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/invalidate`]: () => ok({ success: true }),
      }, () => fail(401)))

      await useApi().get('/v1/panel/users')

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/invalidate`, {
        method: 'POST',
        body: { refresh_token: 'dead-refresh' },
      })
    })

    it('invalidates new session when retried request fails with 401 again', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'old-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/refresh`]: () => ok(tokens('new-access', 'new-refresh')),
        [`${API}/v1/common/auth/invalidate`]: () => ok({ success: true }),
      }, () => fail(401)))

      await useApi().get('/v1/panel/users')

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/invalidate`, {
        method: 'POST',
        body: { refresh_token: 'new-refresh' },
      })
    })
  })

  describe('token refresh on 401', () => {
    it('refreshes tokens and retries the request', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'old-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/refresh`]: () => ok(tokens('new-access', 'new-refresh')),
      }, failOnce(() => ok([{ uuid: 'u1' }]))))

      const { data, error } = await useApi().get('/v1/panel/users')

      expect(data.value).toStrictEqual([{ uuid: 'u1' }])
      expect(error.value).toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(3)

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/refresh`, {
        method: 'POST',
        body: { refresh_token: 'old-refresh' },
      })

      expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new-access')
      expect(readCookie('auth_token')).toBe('new-access')
      expect(readCookie('refresh_token')).toBe('new-refresh')
      expect(readCookie('user_role')).toBe('admin')
      expect(readCookie('user_name')).toBe('john')
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('logs out when refresh fails', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'dead-refresh')

      fetchMock.mockReturnValue(fail(401))

      const { data, error } = await useApi().get('/v1/panel/users')

      expect(data.value).toBeNull()
      expect(error.value).toBe('Сессия истекла, войдите заново')
      expect(readCookie('auth_token')).toBeNull()
      expect(readCookie('refresh_token')).toBeNull()
      expect(readCookie('user_role')).toBeNull()
      expect(readCookie('user_name')).toBeNull()
      expect(navigateMock).toHaveBeenCalledWith('/login')
    })

    it('does not attempt refresh without refresh_token cookie', async () => {
      writeCookie('auth_token', 'old-access')
      fetchMock.mockReturnValue(fail(401))

      const { error } = await useApi().get('/v1/panel/users')

      expect(error.value).toBe('Сессия истекла, войдите заново')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(navigateMock).toHaveBeenCalledWith('/login')
    })

    it('logs out when the retried request fails with 401 again', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'old-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/refresh`]: () => ok(tokens('new-access', 'new-refresh')),
      }, () => fail(401)))

      const { data, error } = await useApi().get('/v1/panel/users')

      expect(data.value).toBeNull()
      expect(error.value).toBe('Сессия истекла, войдите заново')
      expect(readCookie('auth_token')).toBeNull()
      expect(readCookie('refresh_token')).toBeNull()
      expect(navigateMock).toHaveBeenCalledWith('/login')
    })

    it('shares a single refresh request between parallel 401s', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'old-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/refresh`]: () => ok(tokens('new-access', 'new-refresh')),
        [`${API}/page/a`]: failOnce(() => ok({ ok: true })),
        [`${API}/page/b`]: failOnce(() => ok({ ok: true })),
      }, () => ok({})))

      const { get } = useApi()
      const [resA, resB] = await Promise.all([get('/page/a'), get('/page/b')])

      expect(resA.data.value).toStrictEqual({ ok: true })
      expect(resB.data.value).toStrictEqual({ ok: true })

      const refreshCalls = fetchMock.mock.calls.filter((call) => call[0] === `${API}/v1/common/auth/refresh`)
      expect(refreshCalls).toHaveLength(1)
    })

    it('skips role and username cookies when the refresh response lacks them', async () => {
      writeCookie('auth_token', 'old-access')
      writeCookie('refresh_token', 'old-refresh')

      fetchMock.mockImplementation(routeByUrl({
        [`${API}/v1/common/auth/refresh`]: () => ok({ tokens: { access_token: 'new-access', refresh_token: 'new-refresh' } }),
      }, failOnce(() => ok([{ uuid: 'u1' }]))))

      const { data } = await useApi().get('/v1/panel/users')

      expect(data.value).toStrictEqual([{ uuid: 'u1' }])
      expect(readCookie('auth_token')).toBe('new-access')
      expect(readCookie('refresh_token')).toBe('new-refresh')
      expect(readCookie('user_role')).toBeNull()
      expect(readCookie('user_name')).toBeNull()
    })
  })
})

describe('useApi session race with an in-flight refresh', () => {
  beforeEach(resetState)

  it('does not revive the session when cookies are cleared while the refresh is in flight', async () => {
    writeCookie('auth_token', 'old-access')
    writeCookie('refresh_token', 'old-refresh')

    const refreshResponse = Promise.withResolvers<unknown>()
    fetchMock.mockImplementation(routeByUrl({
      [`${API}/v1/common/auth/refresh`]: () => refreshResponse.promise,
      [`${API}/v1/common/auth/invalidate`]: () => ok({ success: true }),
    }, failOnce(() => ok({ ok: true }))))

    const request = useApi().get('/v1/panel/users')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/refresh`, {
      method: 'POST',
      body: { refresh_token: 'old-refresh' },
    }))

    useAuth().logout()
    refreshResponse.resolve(tokens('new-access', 'new-refresh'))

    const { data, error } = await request

    expect(data.value).toBeNull()
    expect(error.value).toBe('Сессия истекла, войдите заново')
    expect(readCookie('auth_token')).toBeNull()
    expect(readCookie('refresh_token')).toBeNull()
    expect(readCookie('user_role')).toBeNull()
    expect(readCookie('user_name')).toBeNull()
    expect(fetchMock.mock.calls.filter((call) => call[0] === `${API}/v1/panel/users`)).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/invalidate`, {
      method: 'POST',
      body: { refresh_token: 'old-refresh' },
    })
    expect(navigateMock).toHaveBeenCalledWith('/login')
  })

  it('does not overwrite a new session created while the refresh is in flight', async () => {
    writeCookie('auth_token', 'old-access')
    writeCookie('refresh_token', 'old-refresh')

    const refreshResponse = Promise.withResolvers<unknown>()
    fetchMock.mockImplementation(routeByUrl({
      [`${API}/v1/common/auth/refresh`]: () => refreshResponse.promise,
    }, failOnce(() => ok({ ok: true }))))

    const request = useApi().get('/v1/panel/users')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/refresh`, {
      method: 'POST',
      body: { refresh_token: 'old-refresh' },
    }))

    writeCookie('auth_token', 'login-access')
    writeCookie('refresh_token', 'login-refresh')
    refreshResponse.resolve(tokens('new-access', 'new-refresh'))

    await request

    expect(readCookie('auth_token')).toBe('login-access')
    expect(readCookie('refresh_token')).toBe('login-refresh')
  })

  it('keeps a new session when the refresh for the old one is rejected', async () => {
    writeCookie('auth_token', 'old-access')
    writeCookie('refresh_token', 'old-refresh')

    const refreshResponse = Promise.withResolvers<unknown>()
    fetchMock.mockImplementation(routeByUrl({
      [`${API}/v1/common/auth/refresh`]: () => refreshResponse.promise,
    }, failOnce(() => ok({ ok: true }))))

    const request = useApi().get('/v1/panel/users')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/refresh`, {
      method: 'POST',
      body: { refresh_token: 'old-refresh' },
    }))

    writeCookie('auth_token', 'login-access')
    writeCookie('refresh_token', 'login-refresh')
    refreshResponse.reject(new Error('refresh rejected'))

    const { data, error } = await request

    expect(data.value).toStrictEqual({ ok: true })
    expect(error.value).toBeNull()
    expect(readCookie('auth_token')).toBe('login-access')
    expect(readCookie('refresh_token')).toBe('login-refresh')
    expect(navigateMock).not.toHaveBeenCalled()
  })
})
