<template>
  <div class="card">
    <h2 class="widget-title">Конфиг лаунчера</h2>
    <div>
      <div class="config-edit-grid">
        <div v-for="field in fields" :key="field.key" class="form-group">
          <label :for="`config-${field.key}`">{{ field.label }}</label>
          <select
            v-if="field.type === 'select'"
            :id="`config-${field.key}`"
            v-model="form[field.key]"
            class="input"
          >
            <option :value="null">Неизвестно</option>
            <option :value="true">Да</option>
            <option :value="false">Нет</option>
          </select>
          <input
            v-else
            :id="`config-${field.key}`"
            v-model="form[field.key]"
            type="text"
            class="input"
            :placeholder="field.placeholder ?? ''"
          />
        </div>
      </div>
      <div class="form-group jvm-args">
        <label for="config-jvm-args">JVM аргументы</label>
        <input id="config-jvm-args" v-model="form.jvmArgs" type="text" class="input" placeholder="-Xmx4G -Xms2G" />
      </div>
      <div class="form-group sync-folders">
        <label>Папки синхронизации</label>
        <div v-if="form.syncFolders.length" class="sync-folder-list">
          <div v-for="(folder, index) in form.syncFolders" :key="index" class="sync-folder-row">
            <input
              :id="`config-sync-folder-${index}`"
              v-model="form.syncFolders[index]"
              type="text"
              class="input"
              placeholder="mods"
            />
            <AppButton variant="danger" size="sm" @click="$emit('remove-sync-folder', index)">Удалить</AppButton>
          </div>
        </div>
        <p v-else class="sync-folder-empty">Папок синхронизации нет</p>
        <div class="sync-folder-actions">
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="form.syncFolders.length >= SYNC_FOLDERS_MAX"
            @click="$emit('add-sync-folder')"
          >
            Добавить папку
          </AppButton>
          <span class="sync-folder-count">{{ form.syncFolders.length }}/{{ SYNC_FOLDERS_MAX }}</span>
        </div>
      </div>
      <AppAlert v-if="saveSuccess" :message="saveSuccess" type="success" />
      <AppAlert v-if="saveError" :message="saveError" type="error" />
      <AppButton variant="primary" :loading="saving" :disabled="form.online === null" @click="$emit('save')">
        {{ isNew ? 'Создать конфиг' : 'Сохранить' }}
      </AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { SYNC_FOLDERS_MAX, type LauncherConfigForm } from '~/composables/useLauncherConfig'

defineProps<{
  isNew: boolean
  form: LauncherConfigForm
  saving: boolean
  saveError: string
  saveSuccess: string
}>()

defineEmits<{
  save: []
  'add-sync-folder': []
  'remove-sync-folder': [index: number]
}>()

type FieldKey = keyof Omit<LauncherConfigForm, 'jvmArgs'>

const fields: { key: FieldKey; label: string; placeholder?: string; type?: 'select' }[] = [
  { key: 'projectName', label: 'Проект' },
  { key: 'mcVersion', label: 'Версия MC' },
  { key: 'modLoader', label: 'Загрузчик модов' },
  { key: 'loaderVersion', label: 'Версия загрузчика' },
  { key: 'minMemory', label: 'Мин. память', placeholder: '2G' },
  { key: 'maxMemory', label: 'Макс. память', placeholder: '4G' },
  { key: 'online', label: 'Онлайн', type: 'select' },
]
</script>

<style lang="scss" scoped>
@use '~/assets/css/mixins' as *;

.config-edit-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
  margin-bottom: 16px;

  @include mobile {
    grid-template-columns: 1fr;
  }
}

.jvm-args {
  margin-bottom: 16px;
}

.sync-folders {
  margin-bottom: 16px;
}

.sync-folder-list {
  max-height: 320px;
  overflow-y: auto;
  padding-right: 4px;
}

.sync-folder-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;

  .input {
    flex: 1;
  }
}

.sync-folder-empty {
  margin: 0 0 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
}

.sync-folder-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.sync-folder-count {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.053em;
}
</style>
