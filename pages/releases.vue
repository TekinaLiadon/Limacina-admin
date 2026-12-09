<template>
  <div>
    <div v-if="hasLoadError" class="toolbar">
      <AppButton variant="ghost" size="sm" @click="fetchPageData">Повторить загрузку данных</AppButton>
    </div>

    <AppDataState :loading="latestLoading" :error="latestError">
      <WidgetVersionInfo
        :latest="latest"
        :preview="preview"
        :preview-version="previewVersion"
        :preview-loading="previewLoading"
        :preview-error="previewError"
        @clear-preview="clearPreview"
      />
    </AppDataState>

    <WidgetReleaseUpload
      :form="publishForm"
      :form-error="formError"
      :publishing="publishing"
      :publish-error="publishError"
      :publish-success="publishSuccess"
      @publish="handlePublish"
    />

    <WidgetReleaseHistory
      :releases="releases"
      :latest-version="latest?.version ?? ''"
      :preview-version="previewVersion"
      :loading="historyLoading"
      :error="historyError"
      @select="viewVersion"
    />

    <WidgetLauncherMods
      :mods="mods"
      :loading="modsLoading"
      :error="modsError"
      :uploading="uploading"
      :upload-error="uploadError"
      :upload-success="uploadSuccess"
      :deleting="modDeleting"
      :delete-error="deleteError"
      title="Моды лаунчера"
      empty-text="В папке модов пусто"
      @upload="uploadMods"
      @delete="deleteMod"
    />

    <WidgetLauncherMods
      :mods="optionalMods"
      :loading="optionalModsLoading"
      :error="optionalModsError"
      :uploading="optionalUploading"
      :upload-error="optionalUploadError"
      :upload-success="optionalUploadSuccess"
      :deleting="optionalDeleting"
      :delete-error="optionalDeleteError"
      title="Необязательные моды"
      empty-text="В папке необязательных модов пусто"
      @upload="uploadOptionalMods"
      @delete="deleteOptionalMod"
    />

    <AppDataState :loading="configLoading" :error="configError">
      <WidgetLauncherConfig
        :is-new="isNew"
        :form="configForm"
        :saving="saving"
        :save-error="saveError"
        :save-success="saveSuccess"
        @save="saveConfig"
        @add-sync-folder="addSyncFolder"
        @remove-sync-folder="removeSyncFolder"
      />
    </AppDataState>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: 'owner',
})

const {
  latest, preview, previewVersion,
  loading: latestLoading, error: latestError,
  previewLoading, previewError,
  fetchLatest, viewVersion, clearPreview,
} = useLauncherLatest()

const {
  releases, loading: historyLoading, error: historyError, fetchReleases,
} = useLauncherReleases()

const {
  form: publishForm, formError, publishing, publishError, publishSuccess, publishRelease,
} = useLauncherReleasePublish()

const {
  isNew, form: configForm, loading: configLoading, error: configError,
  saving, saveError, saveSuccess, fetchConfig, saveConfig,
  addSyncFolder, removeSyncFolder,
} = useLauncherConfig()

const {
  mods, loading: modsLoading, error: modsError,
  uploading, uploadError, uploadSuccess,
  deleting: modDeleting, deleteError,
  fetchMods, uploadMods, deleteMod,
} = useLauncherMods()

const {
  mods: optionalMods, loading: optionalModsLoading, error: optionalModsError,
  uploading: optionalUploading, uploadError: optionalUploadError, uploadSuccess: optionalUploadSuccess,
  deleting: optionalDeleting, deleteError: optionalDeleteError,
  fetchMods: fetchOptionalMods, uploadMods: uploadOptionalMods, deleteMod: deleteOptionalMod,
} = useLauncherOptionalMods()

const hasLoadError = computed(() =>
  Boolean(latestError.value || historyError.value || configError.value || modsError.value || optionalModsError.value))

const fetchPageData = async (): Promise<void> => {
  await Promise.all([fetchLatest(), fetchReleases(), fetchConfig(), fetchMods(), fetchOptionalMods()])
}

const handlePublish = (): void => {
  publishRelease(() => {
    fetchLatest(true)
    fetchReleases(true)
  })
}

onMounted(fetchPageData)
</script>
