import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as vue from 'vue'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import * as typescript from 'typescript'
import { parse, compileScript } from 'vue/compiler-sfc'
import { useApi } from '~/composables/useApi'
import { useApiResource } from '~/composables/useApiResource'
import { useLauncherMods, useLauncherOptionalMods } from '~/composables/useLauncherMods'
import { API_FORMAT_ERROR, type ModFile } from '~/api/types'
import { ApiEndpoint, endpointUrl } from '~/api/endpoints'
import { formatBytes } from '~/utils/format'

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
vi.stubGlobal('useApiResource', useApiResource)
vi.stubGlobal('ref', vue.ref)

const jeiMod = { name: 'jei-1.21.1.jar', size: 2_938_475 }

const fail = (statusCode: number, data?: Record<string, unknown>): Promise<never> =>
  Promise.reject(Object.assign(new Error(`Request failed with ${statusCode}`), { statusCode, data }))

describe('useLauncherMods', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateMock.mockReset()
  })

  it('loads the mod list', async () => {
    fetchMock.mockResolvedValue({ mods: [jeiMod] })

    const { mods, loading, error, fetchMods } = useLauncherMods()
    await fetchMods()

    expect(mods.value).toStrictEqual([jeiMod])
    expect(error.value).toBe('')
    expect(loading.value).toBeFalsy()

    const [[url, opts]] = fetchMock.mock.calls
    expect(url).toBe(`${API}${ApiEndpoint.AdminLauncherMods}`)
    expect(opts.method).toBe('GET')
  })

  it('reports a format error on a malformed list', async () => {
    fetchMock.mockResolvedValue({ mods: 'nope' })

    const { mods, error, fetchMods } = useLauncherMods()
    await fetchMods()

    expect(error.value).toBe(API_FORMAT_ERROR)
    expect(mods.value).toStrictEqual([])
  })

  it('keeps an empty list when the response has no body', async () => {
    fetchMock.mockResolvedValue(null)

    const { mods, error, fetchMods } = useLauncherMods()
    await fetchMods()

    expect(error.value).toBe('')
    expect(mods.value).toStrictEqual([])
  })

  it('shows a server error when the list request fails', async () => {
    fetchMock.mockReturnValue(fail(500, { message: 'Нет доступа к папке модов' }))

    const { error, fetchMods } = useLauncherMods()
    await fetchMods()

    expect(error.value).toBe('Нет доступа к папке модов')
  })

  it('uploads files as multipart and refreshes the list', async () => {
    fetchMock.mockResolvedValueOnce({ uploaded: [jeiMod.name] })
    fetchMock.mockResolvedValueOnce({ mods: [jeiMod] })

    const { mods, uploading, uploadError, uploadSuccess, uploadMods } = useLauncherMods()
    await uploadMods([new File(['jar'], jeiMod.name)])

    expect(uploadSuccess.value).toBe('Моды загружены')
    expect(uploadError.value).toBe('')
    expect(uploading.value).toBeFalsy()
    expect(mods.value).toStrictEqual([jeiMod])

    const [[url, opts]] = fetchMock.mock.calls
    expect(url).toBe(`${API}${ApiEndpoint.AdminLauncherMods}`)
    expect(opts.method).toBe('POST')
    expect(opts.body).toBeInstanceOf(FormData)
    expect((opts.body as FormData).getAll('files')).toHaveLength(1)
  })

  it('does nothing when no files are selected', async () => {
    const { uploading, uploadMods } = useLauncherMods()
    await uploadMods([])

    expect(fetchMock).not.toHaveBeenCalled()
    expect(uploading.value).toBeFalsy()
  })

  it('surfaces an upload error without refreshing the list', async () => {
    fetchMock.mockReturnValue(fail(400, { message: 'Нужен хотя бы один файл мода' }))

    const { uploadError, uploadSuccess, uploadMods } = useLauncherMods()
    await uploadMods([new File(['jar'], 'mod.jar')])

    expect(uploadError.value).toBe('Нужен хотя бы один файл мода')
    expect(uploadSuccess.value).toBe('')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('deletes a mod by name and refreshes the list', async () => {
    fetchMock.mockResolvedValueOnce({ success: true })
    fetchMock.mockResolvedValueOnce({ mods: [] })

    const { mods, deleting, deleteError, deleteMod } = useLauncherMods()
    await deleteMod(jeiMod.name)

    expect(deleteError.value).toBe('')
    expect(deleting.value).toBe('')
    expect(mods.value).toStrictEqual([])

    const [[url, opts]] = fetchMock.mock.calls
    expect(url).toBe(`${API}${endpointUrl(ApiEndpoint.AdminLauncherMod, { name: jeiMod.name })}`)
    expect(opts.method).toBe('DELETE')
  })

  it('surfaces a delete error and keeps the list', async () => {
    fetchMock.mockReturnValue(fail(404, { message: 'Мод не найден: gone.jar' }))

    const { deleteError, deleting, deleteMod } = useLauncherMods()
    await deleteMod('gone.jar')

    expect(deleteError.value).toBe('Мод не найден: gone.jar')
    expect(deleting.value).toBe('')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('clears a stale delete error when an upload starts', async () => {
    fetchMock.mockReturnValueOnce(fail(404, { message: 'Мод не найден: gone.jar' }))
    fetchMock.mockResolvedValueOnce({ uploaded: [jeiMod.name] })
    fetchMock.mockResolvedValueOnce({ mods: [jeiMod] })

    const { uploadError, uploadSuccess, deleteError, uploadMods, deleteMod } = useLauncherMods()
    await deleteMod('gone.jar')
    expect(deleteError.value).toBe('Мод не найден: gone.jar')

    await uploadMods([new File(['jar'], jeiMod.name)])

    expect(deleteError.value).toBe('')
    expect(uploadError.value).toBe('')
    expect(uploadSuccess.value).toBe('Моды загружены')
  })

  it('clears a stale upload error when a delete starts', async () => {
    fetchMock.mockReturnValueOnce(fail(400, { message: 'Нужен хотя бы один файл мода' }))
    fetchMock.mockResolvedValueOnce({ success: true })
    fetchMock.mockResolvedValueOnce({ mods: [] })

    const { uploadError, uploadSuccess, deleteError, uploadMods, deleteMod } = useLauncherMods()
    await uploadMods([new File(['jar'], 'mod.jar')])
    expect(uploadError.value).toBe('Нужен хотя бы один файл мода')

    await deleteMod('mod.jar')

    expect(uploadError.value).toBe('')
    expect(uploadSuccess.value).toBe('')
    expect(deleteError.value).toBe('')
  })

  it('clears a stale upload success when a delete starts', async () => {
    fetchMock.mockResolvedValueOnce({ uploaded: [jeiMod.name] })
    fetchMock.mockResolvedValueOnce({ mods: [jeiMod] })
    fetchMock.mockReturnValueOnce(fail(404, { message: 'Мод не найден: gone.jar' }))

    const { uploadError, uploadSuccess, deleteError, uploadMods, deleteMod } = useLauncherMods()
    await uploadMods([new File(['jar'], jeiMod.name)])
    await deleteMod('gone.jar')

    expect(uploadSuccess.value).toBe('')
    expect(uploadError.value).toBe('')
    expect(deleteError.value).toBe('Мод не найден: gone.jar')
  })
})

describe('useLauncherOptionalMods', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    navigateMock.mockReset()
  })

  it('loads the optional mod list (TC-1)', async () => {
    fetchMock.mockResolvedValue({ mods: [jeiMod] })

    const { mods, loading, error, fetchMods } = useLauncherOptionalMods()
    await fetchMods()

    expect(mods.value).toStrictEqual([jeiMod])
    expect(error.value).toBe('')
    expect(loading.value).toBeFalsy()

    const [[url, opts]] = fetchMock.mock.calls
    expect(url).toBe(`${API}${ApiEndpoint.AdminLauncherOptionalMods}`)
    expect(opts.method).toBe('GET')
  })

  it('uploads two jars as multipart with success text and refetches the list (TC-2)', async () => {
    fetchMock.mockResolvedValueOnce({ uploaded: [jeiMod.name] })
    fetchMock.mockResolvedValueOnce({ mods: [jeiMod] })

    const { mods, uploadError, uploadSuccess, uploadMods } = useLauncherOptionalMods()
    await uploadMods([new File(['jar'], 'a.jar'), new File(['jar'], 'b.jar')])

    expect(uploadSuccess.value).toBe('Необязательные моды загружены')
    expect(uploadError.value).toBe('')
    expect(mods.value).toStrictEqual([jeiMod])

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [[uploadUrl, uploadOpts], [listUrl, listOpts]] = fetchMock.mock.calls
    expect(uploadUrl).toBe(`${API}${ApiEndpoint.AdminLauncherOptionalMods}`)
    expect(uploadOpts.method).toBe('POST')
    expect(uploadOpts.body).toBeInstanceOf(FormData)
    expect((uploadOpts.body as FormData).getAll('files')).toHaveLength(2)
    expect(listUrl).toBe(`${API}${ApiEndpoint.AdminLauncherOptionalMods}`)
    expect(listOpts.method).toBe('GET')
  })

  it('deletes an optional mod with the encoded name and refetches the list (TC-3)', async () => {
    fetchMock.mockResolvedValueOnce({ success: true })
    fetchMock.mockResolvedValueOnce({ mods: [] })

    const { mods, deleteError, deleteMod } = useLauncherOptionalMods()
    await deleteMod('jei 1.jar')

    expect(deleteError.value).toBe('')
    expect(mods.value).toStrictEqual([])

    const [[url, opts]] = fetchMock.mock.calls
    expect(url).toBe(`${API}${endpointUrl(ApiEndpoint.AdminLauncherOptionalMod, { name: 'jei 1.jar' })}`)
    expect(url).toBe(`${API}/v1/panel/launcher/optional-mods/jei%201.jar`)
    expect(opts.method).toBe('DELETE')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('surfaces a 400 upload error without changing the list (TC-4)', async () => {
    fetchMock.mockReturnValue(fail(400, { message: 'Разрешены только .jar файлы' }))

    const { mods, uploadError, uploadSuccess, uploadMods } = useLauncherOptionalMods()
    await uploadMods([new File(['zip'], 'mod.zip')])

    expect(uploadError.value).toBe('Разрешены только .jar файлы')
    expect(uploadSuccess.value).toBe('')
    expect(mods.value).toStrictEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('surfaces a 403 owner error on the list request (TC-5)', async () => {
    fetchMock.mockReturnValue(fail(403, { message: 'Доступно только владельцу' }))

    const { error, fetchMods } = useLauncherOptionalMods()
    await fetchMods()

    expect(error.value).toBe('Доступно только владельцу')
  })

  it('surfaces a 403 owner error on upload (TC-5)', async () => {
    fetchMock.mockReturnValue(fail(403, { message: 'Доступно только владельцу' }))

    const { uploadError, uploadMods } = useLauncherOptionalMods()
    await uploadMods([new File(['jar'], 'mod.jar')])

    expect(uploadError.value).toBe('Доступно только владельцу')
  })

  it('surfaces a 413 payload error without changing the list (TC-6)', async () => {
    fetchMock.mockReturnValue(fail(413, { message: 'Файл больше 50 МБ' }))

    const { mods, uploadError, uploadMods } = useLauncherOptionalMods()
    await uploadMods([new File(['jar'], 'big.jar')])

    expect(uploadError.value).toBe('Файл больше 50 МБ')
    expect(mods.value).toStrictEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('surfaces a 404 delete error and keeps the list (TC-7)', async () => {
    fetchMock.mockResolvedValueOnce({ mods: [jeiMod] })
    fetchMock.mockReturnValue(fail(404, { message: 'Мод не найден: gone.jar' }))

    const { mods, deleteError, fetchMods, deleteMod } = useLauncherOptionalMods()
    await fetchMods()
    await deleteMod('gone.jar')

    expect(deleteError.value).toBe('Мод не найден: gone.jar')
    expect(mods.value).toStrictEqual([jeiMod])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports a format error on a malformed list (TC-8)', async () => {
    fetchMock.mockResolvedValue({ mods: 'nope' })

    const { mods, error, fetchMods } = useLauncherOptionalMods()
    await fetchMods()

    expect(error.value).toBe(API_FORMAT_ERROR)
    expect(mods.value).toStrictEqual([])
  })
})

interface WidgetProps {
  title: string
  emptyText: string
  mods: ModFile[]
  loading: boolean
  error: string
  uploading: boolean
  uploadError: string
  uploadSuccess: string
  deleting: string
  deleteError: string
}

interface MountedWidget {
  props: WidgetProps
  root: HTMLElement
  unmount: () => void
}

const loadSfc = async (name: string): Promise<vue.Component> => {
  const filename = `${process.cwd()}/components/${name}.vue`
  const source = await readFile(filename, 'utf8')
  const { descriptor } = parse(source, { filename })
  const { content } = compileScript(descriptor, { id: `test-${name}`, inlineTemplate: true })
  const compiled = typescript.transpileModule(content, {
    compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022 },
  }).outputText
  const modules: Record<string, unknown> = {
    vue,
    '~/utils/format': { formatBytes },
  }
  const scope: { exports: { default?: vue.Component } } = { exports: {} }
  vm.runInNewContext(compiled, {
    module: scope,
    exports: scope.exports,
    require: (id: string): unknown => modules[id],
    ref: vue.ref,
    computed: vue.computed,
    watch: vue.watch,
  })
  return scope.exports.default as vue.Component
}

const mountModsWidget = async (): Promise<MountedWidget> => {
  const widget = await loadSfc('WidgetLauncherMods')
  const props = vue.reactive<WidgetProps>({
    title: 'Моды лаунчера',
    emptyText: 'В папке модов пусто',
    mods: [],
    loading: false,
    error: '',
    uploading: false,
    uploadError: '',
    uploadSuccess: '',
    deleting: '',
    deleteError: '',
  })
  const host = vue.defineComponent({
    setup: () => () => vue.h(widget, { ...props }),
  })
  const root = document.createElement('div')
  document.body.append(root)
  const app = vue.createApp(host)
  app.component('AppButton', await loadSfc('AppButton'))
  app.component('AppAlert', await loadSfc('AppAlert'))
  app.component('AppConfirm', await loadSfc('AppConfirm'))
  app.component('AppDataState', await loadSfc('AppDataState'))
  app.component('AppSpinner', vue.defineComponent({ setup: () => () => vue.h('span') }))
  app.mount(root)
  return {
    props,
    root,
    unmount: () => {
      app.unmount()
      root.remove()
    },
  }
}

const selectedFilesLabel = (root: HTMLElement): string =>
  root.querySelector('.file-hint')?.textContent ?? ''

const selectFiles = (root: HTMLElement, names: string[]): void => {
  const transfer = new DataTransfer()
  for (const name of names) transfer.items.add(new File(['jar'], name))
  const input = root.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
  input.files = transfer.files
  input.dispatchEvent(new Event('change'))
}

describe('widgetLauncherMods', () => {
  it('keeps the selection when a retry after a success fails', async () => {
    const { props, root, unmount } = await mountModsWidget()

    selectFiles(root, ['first.jar'])
    await vue.nextTick()
    expect(selectedFilesLabel(root)).toBe('first.jar')

    props.uploadSuccess = 'Моды загружены'
    await vue.nextTick()
    expect(selectedFilesLabel(root)).toBe('Файлы не выбраны')

    selectFiles(root, ['second.jar'])
    await vue.nextTick()
    expect(selectedFilesLabel(root)).toBe('second.jar')

    props.uploadSuccess = ''
    await vue.nextTick()
    expect(selectedFilesLabel(root)).toBe('second.jar')

    props.uploadError = 'Нужен хотя бы один файл мода'
    await vue.nextTick()
    expect(selectedFilesLabel(root)).toBe('second.jar')

    unmount()
  })

  it('renders the empty state through AppDataState and the list when mods exist', async () => {
    const { props, root, unmount } = await mountModsWidget()

    const empty = root.querySelector('.mods-card .empty-state')
    expect(empty?.textContent).toContain('В папке модов пусто')
    expect(empty?.className).toBe('card empty-state')
    expect(root.querySelector('.mods-list')).toBeNull()

    props.mods = [{ name: 'jei.jar', size: 2048 }]
    await vue.nextTick()

    expect(root.querySelectorAll('.mod-row')).toHaveLength(1)
    expect(root.querySelector('.empty-state')).toBeNull()

    unmount()
  })
})
