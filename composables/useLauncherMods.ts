import { ApiEndpoint, endpointUrl } from '~/api/endpoints'
import { API_FORMAT_ERROR, isModsList, type ModFile, type ModsList, type ModsUploaded } from '~/api/types'

interface LauncherModsState {
  mods: Ref<ModFile[]>
  loading: Ref<boolean>
  error: Ref<string>
  uploading: Ref<boolean>
  uploadError: Ref<string>
  uploadSuccess: Ref<string>
  deleting: Ref<string>
  deleteError: Ref<string>
  fetchMods: () => Promise<void>
  uploadMods: (files: File[]) => Promise<void>
  deleteMod: (name: string) => Promise<void>
}

interface LauncherModsOptions {
  listEndpoint: ApiEndpoint
  itemEndpoint: ApiEndpoint
  uploadSuccessText: string
}

const useLauncherModsState = ({
  listEndpoint,
  itemEndpoint,
  uploadSuccessText,
}: LauncherModsOptions): LauncherModsState => {
  const { post, del } = useApi()

  const mods = ref<ModFile[]>([])
  const loading = ref(true)
  const error = ref('')
  const uploading = ref(false)
  const uploadError = ref('')
  const uploadSuccess = ref('')
  const deleting = ref('')
  const deleteError = ref('')

  const fetchMods = useApiResource<ModsList>({
    endpoint: listEndpoint,
    loading,
    error,
    handle: ({ data }) => {
      if (isModsList(data.value)) {
        mods.value = data.value.mods
        return
      }
      if (data.value) error.value = API_FORMAT_ERROR
    },
  })

  const uploadMods = async (files: File[]): Promise<void> => {
    if (files.length === 0) return

    uploading.value = true
    uploadError.value = ''
    uploadSuccess.value = ''
    deleteError.value = ''

    const body = new FormData()
    for (const file of files) body.append('files', file)

    try {
      const res = await post<ModsUploaded>(listEndpoint, body)

      if (res.error.value) {
        uploadError.value = res.error.value
        return
      }

      uploadSuccess.value = uploadSuccessText
      await fetchMods(true)
    } finally {
      uploading.value = false
    }
  }

  const deleteMod = async (name: string): Promise<void> => {
    deleting.value = name
    deleteError.value = ''
    uploadError.value = ''
    uploadSuccess.value = ''

    try {
      const res = await del(endpointUrl(itemEndpoint, { name }))

      if (res.error.value) {
        deleteError.value = res.error.value
        return
      }

      await fetchMods(true)
    } finally {
      deleting.value = ''
    }
  }

  return {
    mods, loading, error,
    uploading, uploadError, uploadSuccess,
    deleting, deleteError,
    fetchMods, uploadMods, deleteMod,
  }
}

export const useLauncherMods = (): LauncherModsState =>
  useLauncherModsState({
    listEndpoint: ApiEndpoint.AdminLauncherMods,
    itemEndpoint: ApiEndpoint.AdminLauncherMod,
    uploadSuccessText: 'Моды загружены',
  })

export const useLauncherOptionalMods = (): LauncherModsState =>
  useLauncherModsState({
    listEndpoint: ApiEndpoint.AdminLauncherOptionalMods,
    itemEndpoint: ApiEndpoint.AdminLauncherOptionalMod,
    uploadSuccessText: 'Необязательные моды загружены',
  })
