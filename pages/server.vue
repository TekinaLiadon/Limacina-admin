<template>
  <div>
    <div class="card">
      <h2 class="widget-title">Перезапуск сервера</h2>
      <div class="restart-actions">
        <AppButton
          variant="danger"
          :loading="restarting && restartMode === 'restart'"
          :disabled="restarting || polling"
          @click="askRestart(false)"
        >
          Перезапустить сервер
        </AppButton>
        <AppButton
          variant="ghost"
          :loading="(restarting || polling) && restartMode === 'rebuild'"
          :disabled="restarting || polling"
          @click="askRestart(true)"
        >
          С пересборкой
        </AppButton>
      </div>
      <AppAlert v-if="polling" message="Пересборка идёт — статус обновляется автоматически" type="success" />
      <AppAlert v-if="restarted" :message="restartedMessage" type="success" />
      <AppAlert v-if="restartError" :message="restartError" type="error" />
    </div>

    <WidgetRcon
      v-model:command="rconCommand"
      :status-loading="rconStatusLoading"
      :status-error="rconStatusError"
      :enabled="rconEnabled"
      :commands="rconCommands"
      :executing="rconExecuting"
      :execute-error="rconExecuteError"
      :journal="rconJournal"
      @execute="executeRconCommand"
      @select-hint="rconCommand = $event"
      @clear-journal="clearRconJournal"
    />

    <div class="card">
      <h2 class="widget-title">Смена пароля пользователя</h2>
      <div class="inline-form">
        <div class="form-group">
          <label for="password-username">Имя пользователя</label>
          <input
            id="password-username"
            v-model="username"
            type="text"
            class="input"
            placeholder="john"
          >
        </div>
        <div class="form-group">
          <label for="password-value">Новый пароль</label>
          <input
            id="password-value"
            v-model="password"
            type="password"
            class="input"
            :maxlength="PASSWORD_MAX_LENGTH"
            placeholder="Минимум 6 символов"
            autocomplete="new-password"
            @keyup.enter="submit"
          >
        </div>
        <AppButton variant="primary" :loading="saving" :disabled="!valid" @click="submit">
          Сменить пароль
        </AppButton>
      </div>
      <AppAlert v-if="error" :message="error" type="error" />
      <AppAlert v-if="changed" message="Пароль изменён" type="success" />
    </div>

    <div class="card">
      <h2 class="widget-title">Назначить владельца</h2>
      <div class="inline-form">
        <div class="form-group">
          <label for="owner-username">Имя пользователя</label>
          <input
            id="owner-username"
            v-model="ownerUsername"
            type="text"
            class="input"
            placeholder="john"
            @keyup.enter="askSetOwner"
          >
        </div>
        <AppButton variant="danger" :loading="granting" :disabled="!ownerValid" @click="askSetOwner">
          Назначить владельцем
        </AppButton>
      </div>
      <AppAlert v-if="ownerError" :message="ownerError" type="error" />
      <AppAlert v-if="ownerGranted" message="Пользователь назначен владельцем" type="success" />
    </div>

    <AppConfirm
      v-model="showRestartConfirm"
      :message="restartConfirmMessage"
      @confirm="restartServer(pendingRebuild)"
    />

    <AppConfirm
      v-model="showOwnerConfirm"
      :message="`Назначить пользователя ${ownerUsername} владельцем?`"
      @confirm="setOwner"
    />
  </div>
</template>

<script setup lang="ts">
import { PASSWORD_MAX_LENGTH } from '~/composables/useUserPassword'

definePageMeta({
  layout: 'admin',
  middleware: 'owner',
})

const { restarting, polling, restartMode, error: restartError, restarted, restartServer } = useServerControl()
const { username, password, saving, error, changed, valid, submit } = useUserPassword()
const {
  username: ownerUsername, granting, error: ownerError, granted: ownerGranted,
  valid: ownerValid, setOwner,
} = useSetOwner()
const {
  statusLoading: rconStatusLoading, statusError: rconStatusError,
  enabled: rconEnabled, commands: rconCommands, command: rconCommand,
  executing: rconExecuting, executeError: rconExecuteError, journal: rconJournal,
  fetchStatus: fetchRconStatus, execute: executeRconCommand, clearJournal: clearRconJournal,
} = useRcon()

onMounted(fetchRconStatus)

const showRestartConfirm = ref(false)
const pendingRebuild = ref(false)

const restartConfirmMessage = computed(() => pendingRebuild.value
  ? 'Пересобрать бинарник и перезапустить сервер? Пересборка может занять пару минут.'
  : 'Вы уверены что хотите перезапустить сервер?')

const askRestart = (rebuild: boolean): void => {
  pendingRebuild.value = rebuild
  showRestartConfirm.value = true
}

const restartedMessage = computed(() =>
  restartMode.value === 'rebuild'
    ? 'Бинарник пересобран, сервер перезапускается'
    : 'Команда на перезапуск отправлена — сервер вернётся через несколько секунд')

const showOwnerConfirm = ref(false)

const askSetOwner = (): void => {
  if (!ownerValid.value) return
  showOwnerConfirm.value = true
}
</script>

<style lang="scss" scoped>
@use '~/assets/css/mixins' as *;

.restart-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.inline-form {
  display: flex;
  align-items: flex-end;
  gap: 16px;

  .form-group {
    flex: 1;
    max-width: 280px;
  }

  @include mobile {
    flex-direction: column;
    align-items: stretch;

    .form-group {
      max-width: none;
    }
  }
}

.alert {
  margin-top: 16px;
  margin-bottom: 0;
}
</style>
