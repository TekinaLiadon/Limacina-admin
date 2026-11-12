import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useAuth } from '~/composables/useAuth'
import { readCookie, writeCookie, ACCESS_COOKIE, REFRESH_COOKIE, ROLE_COOKIE, USER_NAME_COOKIE } from '~/utils/authCookies'

const API = 'http://api.test'

interface FetchCallOptions {
  method?: string
  body?: unknown
}

const fetchMock = vi.fn<(url: string, opts: FetchCallOptions) => Promise<unknown>>()
const navigateMock = vi.fn<(to: string) => unknown>()
const invalidateMock = vi.fn<() => void>()

vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('navigateTo', navigateMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: API } }))
vi.stubGlobal('useApi', () => ({ invalidateSession: invalidateMock }))

const authResponse = (role: string, username = 'john'): {
  tokens: { access_token: string; refresh_token: string }
  uuid: string
  username: string
  role: string
} => ({
  tokens: { access_token: `access-${role}`, refresh_token: `refresh-${role}` },
  uuid: 'uuid-1',
  username,
  role,
})

const expectNoSession = (): void => {
  expect(readCookie(ACCESS_COOKIE)).toBeNull()
  expect(readCookie(REFRESH_COOKIE)).toBeNull()
  expect(readCookie(ROLE_COOKIE)).toBeNull()
  expect(readCookie(USER_NAME_COOKIE)).toBeNull()
}

describe('useAuth', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateMock.mockReset()
    invalidateMock.mockReset()
    writeCookie(ACCESS_COOKIE, null)
    writeCookie(REFRESH_COOKIE, null)
    writeCookie(ROLE_COOKIE, null)
    writeCookie(USER_NAME_COOKIE, null)
  })

  describe('login', () => {
    it('stores tokens and opens the panel for an admin', async () => {
      fetchMock.mockResolvedValue(authResponse('admin'))

      await useAuth().login('john', 'secret-1')

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/common/auth/login`, {
        method: 'POST',
        body: { username: 'john', password: 'secret-1' },
      })
      expect(readCookie(ACCESS_COOKIE)).toBe('access-admin')
      expect(readCookie(REFRESH_COOKIE)).toBe('refresh-admin')
      expect(readCookie(ROLE_COOKIE)).toBe('admin')
      expect(readCookie(USER_NAME_COOKIE)).toBe('john')
      expect(navigateMock).toHaveBeenCalledWith('/unapproved')
    })

    it('stores tokens and opens the panel for an owner', async () => {
      fetchMock.mockResolvedValue(authResponse('owner'))

      await useAuth().login('john', 'secret-1')

      expect(readCookie(ROLE_COOKIE)).toBe('owner')
      expect(navigateMock).toHaveBeenCalledWith('/unapproved')
    })

    it('rejects a plain user without starting a session', async () => {
      fetchMock.mockResolvedValue(authResponse('user'))

      await expect(useAuth().login('john', 'secret-1')).rejects.toThrow('Доступ только для администраторов')

      expectNoSession()
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('rejects a moderator without starting a session', async () => {
      fetchMock.mockResolvedValue(authResponse('moderator'))

      await expect(useAuth().login('john', 'secret-1')).rejects.toThrow('Доступ только для администраторов')

      expectNoSession()
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('rejects an unknown role without starting a session', async () => {
      fetchMock.mockResolvedValue(authResponse('superadmin'))

      await expect(useAuth().login('john', 'secret-1')).rejects.toThrow('Доступ только для администраторов')

      expectNoSession()
      expect(navigateMock).not.toHaveBeenCalled()
    })
  })

  describe('register', () => {
    it('initializes the owner with the bootstrap token', async () => {
      fetchMock.mockResolvedValue({ uuid: 'uuid-1', username: 'john', role: 'owner' })

      await useAuth().register('john', 'secret-1', 'bootstrap-token')

      expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/panel/users/init-owner`, {
        method: 'POST',
        body: { token: 'bootstrap-token', username: 'john', password: 'secret-1' },
      })
      expectNoSession()
      expect(navigateMock).not.toHaveBeenCalled()
    })

    it('propagates a registration failure', async () => {
      fetchMock.mockRejectedValue(Object.assign(new Error('Request failed with 403'), { statusCode: 403 }))

      await expect(useAuth().register('john', 'secret-1', 'used-token')).rejects.toThrow('Request failed with 403')

      expectNoSession()
      expect(navigateMock).not.toHaveBeenCalled()
    })
  })

  describe('logout', () => {
    it('invalidates the session, clears cookies and returns to login', () => {
      writeCookie(ACCESS_COOKIE, 'access-1')
      writeCookie(REFRESH_COOKIE, 'refresh-1')
      writeCookie(ROLE_COOKIE, 'admin')
      writeCookie(USER_NAME_COOKIE, 'john')

      useAuth().logout()

      expect(invalidateMock).toHaveBeenCalledTimes(1)
      expectNoSession()
      expect(navigateMock).toHaveBeenCalledWith('/login')
    })
  })
})
