import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { useApi } from '~/composables/useApi'
import { API_FORMAT_ERROR } from '~/api/types'
import { ApiEndpoint } from '~/api/endpoints'
import type * as RconModule from '~/composables/useRcon'

const API = 'http://api.test'
const STATUS_URL = `${API}${ApiEndpoint.ServerRconStatus}`
const COMMANDS_URL = `${API}${ApiEndpoint.ServerRconCommands}`
const EXECUTE_URL = `${API}${ApiEndpoint.ServerRconExecute}`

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
vi.stubGlobal('ref', ref)

type RconState = ReturnType<typeof RconModule.useRcon>

const loadRcon = async (): Promise<() => RconState> => {
  vi.resetModules()
  const { useRcon } = await import('~/composables/useRcon')
  return () => useRcon()
}

const fail = (statusCode: number, message: string): Promise<never> =>
  Promise.reject(Object.assign(new Error(message), { statusCode, data: { message } }))

const statusHandler = (enabled: boolean, commands: string[]): (url: string) => Promise<unknown> =>
  (url: string) => Promise.resolve(
    url === COMMANDS_URL ? { commands } : { enabled },
  )

const statusPayloadHandler = (payload: unknown): (url: string) => Promise<unknown> =>
  (url: string) => Promise.resolve(url === COMMANDS_URL ? { commands: [] } : payload)

const statusFailureHandler = (message: string): (url: string) => Promise<unknown> =>
  (url: string) => url === COMMANDS_URL ? Promise.resolve({ commands: [] }) : fail(500, message)

const commandsPayloadHandler = (payload: unknown): (url: string) => Promise<unknown> =>
  (url: string) => Promise.resolve(url === COMMANDS_URL ? payload : { enabled: true })

const commandsFailureHandler = (message: string): (url: string) => Promise<unknown> =>
  (url: string) => url === COMMANDS_URL ? fail(500, message) : Promise.resolve({ enabled: true })

const executeHandler = (payload: unknown): (url: string) => Promise<unknown> =>
  (url: string) => Promise.resolve(url === EXECUTE_URL ? payload : {})

describe('useRcon', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateMock.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stops loading when the status is served from the cache', async () => {
    fetchMock.mockImplementation(statusHandler(false, []))
    const newRcon = await loadRcon()

    const first = newRcon()
    await first.fetchStatus()
    expect(first.statusLoading.value).toBeFalsy()

    const second = newRcon()
    expect(second.statusLoading.value).toBeTruthy()
    await second.fetchStatus()

    expect(second.enabled.value).toBeFalsy()
    expect(second.statusLoading.value).toBeFalsy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stops loading on a cached enabled status and loads the missing command hints', async () => {
    fetchMock.mockImplementation(statusHandler(true, ['list', 'say']))
    const newRcon = await loadRcon()

    const first = newRcon()
    await first.fetchStatus()
    expect(first.commands.value).toStrictEqual(['list', 'say'])

    fetchMock.mockClear()

    const second = newRcon()
    await second.fetchStatus()

    expect(second.enabled.value).toBeTruthy()
    expect(second.statusLoading.value).toBeFalsy()
    expect(second.commands.value).toStrictEqual(['list', 'say'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(COMMANDS_URL)
  })

  it('keeps the cached command hints instead of refetching them', async () => {
    fetchMock.mockImplementation(statusHandler(true, ['list']))
    const newRcon = await loadRcon()

    const first = newRcon()
    await first.fetchStatus()

    fetchMock.mockClear()

    const second = newRcon()
    second.commands.value = ['say']
    await second.fetchStatus()

    expect(second.enabled.value).toBeTruthy()
    expect(second.commands.value).toStrictEqual(['say'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refetches the status after the cache expires', async () => {
    fetchMock.mockImplementation(statusHandler(false, []))
    const newRcon = await loadRcon()

    const first = newRcon()
    await first.fetchStatus()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60 * 1000)

    const second = newRcon()
    await second.fetchStatus()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]?.[0]).toBe(STATUS_URL)
  })

  it('reports a status request failure and stops loading', async () => {
    fetchMock.mockImplementation(statusFailureHandler('RCON недоступен'))
    const newRcon = await loadRcon()

    const state = newRcon()
    await state.fetchStatus()

    expect(state.statusError.value).toBe('RCON недоступен')
    expect(state.enabled.value).toBeNull()
    expect(state.statusLoading.value).toBeFalsy()
  })

  it('reports a malformed status payload', async () => {
    fetchMock.mockImplementation(statusPayloadHandler({ enabled: 'yes' }))
    const newRcon = await loadRcon()

    const state = newRcon()
    await state.fetchStatus()

    expect(state.statusError.value).toBe(API_FORMAT_ERROR)
    expect(state.enabled.value).toBeNull()
    expect(state.statusLoading.value).toBeFalsy()
  })

  it('does not request command hints when RCON is disabled', async () => {
    fetchMock.mockImplementation(statusHandler(false, []))
    const newRcon = await loadRcon()

    const state = newRcon()
    await state.fetchStatus()

    expect(state.enabled.value).toBeFalsy()
    expect(state.commands.value).toStrictEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(STATUS_URL)
  })

  it('keeps the hint list empty when the hints request fails', async () => {
    fetchMock.mockImplementation(commandsFailureHandler('Нет связи'))
    const newRcon = await loadRcon()

    const state = newRcon()
    await state.fetchStatus()

    expect(state.enabled.value).toBeTruthy()
    expect(state.statusError.value).toBe('')
    expect(state.commands.value).toStrictEqual([])
    expect(state.statusLoading.value).toBeFalsy()
  })

  it('ignores malformed command hints', async () => {
    fetchMock.mockImplementation(commandsPayloadHandler({ commands: [1] }))
    const newRcon = await loadRcon()

    const state = newRcon()
    await state.fetchStatus()

    expect(state.enabled.value).toBeTruthy()
    expect(state.commands.value).toStrictEqual([])
  })

  it('executes a normalized command and appends the output to the journal', async () => {
    fetchMock.mockImplementation(executeHandler({ output: 'There are 0 players' }))
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = ' /list '
    await state.execute()

    expect(fetchMock.mock.calls[0]?.[0]).toBe(EXECUTE_URL)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: { command: 'list' } })
    expect(state.journal.value).toStrictEqual([{ command: 'list', output: 'There are 0 players' }])
    expect(state.command.value).toBe('')
    expect(state.executing.value).toBeFalsy()
  })

  it('ignores an empty command', async () => {
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = ' / '
    await state.execute()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(state.journal.value).toStrictEqual([])
    expect(state.executing.value).toBeFalsy()
  })

  it('ignores a second execute while the first is still running', async () => {
    const pending = Promise.withResolvers<unknown>()
    fetchMock.mockReturnValue(pending.promise)
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = 'list'
    const first = state.execute()
    expect(state.executing.value).toBeTruthy()
    await state.execute()

    expect(fetchMock).toHaveBeenCalledTimes(1)

    pending.resolve({ output: 'ok' })
    await first

    expect(state.executing.value).toBeFalsy()
    expect(state.journal.value).toStrictEqual([{ command: 'list', output: 'ok' }])
  })

  it('reports an execute failure without journaling the command', async () => {
    fetchMock.mockReturnValue(fail(503, 'RCON недоступен'))
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = 'list'
    await state.execute()

    expect(state.executeError.value).toBe('RCON недоступен')
    expect(state.journal.value).toStrictEqual([])
    expect(state.command.value).toBe('list')
    expect(state.executing.value).toBeFalsy()
  })

  it('reports malformed execute output', async () => {
    fetchMock.mockImplementation(executeHandler({ output: 42 }))
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = 'list'
    await state.execute()

    expect(state.executeError.value).toBe(API_FORMAT_ERROR)
    expect(state.journal.value).toStrictEqual([])
    expect(state.command.value).toBe('list')
    expect(state.executing.value).toBeFalsy()
  })

  it('clears the journal', async () => {
    fetchMock.mockImplementation(executeHandler({ output: 'ok' }))
    const newRcon = await loadRcon()

    const state = newRcon()
    state.command.value = 'list'
    await state.execute()
    expect(state.journal.value).toHaveLength(1)

    state.clearJournal()

    expect(state.journal.value).toStrictEqual([])
  })
})
