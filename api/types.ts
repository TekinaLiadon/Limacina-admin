export interface AuthTokens {
  access_token: string
  refresh_token: string
}

export interface AuthResponse {
  tokens: AuthTokens
  uuid: string
  username: string
  role: string
}

export interface InitOwnerRequest {
  token: string
  username: string
  password: string
}

export interface Page<TItem> {
  items: TItem[]
  total: number
  limit: number
  offset: number
}

export const isPage = <TItem>(value: unknown): value is Page<TItem> =>
  typeof value === 'object' && value !== null &&
  Array.isArray((value as Page<TItem>).items) &&
  typeof (value as Page<TItem>).total === 'number'

export const API_FORMAT_ERROR = 'API вернул некорректные данные'

export interface UserListItem {
  uuid: string
  username: string
  role: string
  approved: boolean
  banned: boolean
  installIds: string[]
}

export interface DeletedUserListItem {
  username: string
  role: string
  approved: boolean
  banned: boolean
  deletedAt: string
}

export interface LogPage {
  date: string
  offset: number
  limit: number
  total: number
  lines: string[]
}

export interface LogDates {
  dates: string[]
}

export const toLogDates = (value: unknown): string[] => {
  const list: unknown = Array.isArray(value) ? value : (value as Partial<LogDates> | null)?.dates
  if (!Array.isArray(list)) return []
  return list.filter((date): date is string => typeof date === 'string')
}

export interface UpdaterPlatformRelease {
  url: string
  signature: string
}

export interface UpdaterLatest {
  version: string
  pub_date: string
  platforms: Record<string, UpdaterPlatformRelease>
}

export interface UpdaterReleaseInfo {
  version: string
  pubDate: string
  platforms: string[]
}

export interface UpdaterReleasesList {
  releases: UpdaterReleaseInfo[]
}

export const isUpdaterReleasesList = (value: unknown): value is UpdaterReleasesList =>
  typeof value === 'object' && value !== null &&
  Array.isArray((value as UpdaterReleasesList).releases)

export interface LauncherReleasePublished {
  version: string
  published: string[]
}

export interface ModFile {
  name: string
  size: number
}

export interface ModsList {
  mods: ModFile[]
}

export interface ModsUploaded {
  uploaded: string[]
}

const isModFile = (value: unknown): value is ModFile =>
  typeof value === 'object' && value !== null &&
  typeof (value as ModFile).name === 'string' &&
  typeof (value as ModFile).size === 'number'

export const isModsList = (value: unknown): value is ModsList => {
  if (typeof value !== 'object' || value === null) return false
  const { mods } = value as { mods: unknown }
  return Array.isArray(mods) && mods.every((mod) => isModFile(mod))
}

export interface RebuildStatus {
  inProgress: boolean
  lastError: string | null
  revisionBefore: string | null
  revisionAfter: string | null
}

export interface RconStatus {
  enabled: boolean
}

export const isRconStatus = (value: unknown): value is RconStatus =>
  typeof value === 'object' && value !== null &&
  typeof (value as RconStatus).enabled === 'boolean'

export interface RconCommands {
  commands: string[]
}

export const isRconCommands = (value: unknown): value is RconCommands =>
  typeof value === 'object' && value !== null &&
  Array.isArray((value as RconCommands).commands) &&
  (value as RconCommands).commands.every((command) => typeof command === 'string')

export interface RconOutput {
  output: string
}

export const isRconOutput = (value: unknown): value is RconOutput =>
  typeof value === 'object' && value !== null &&
  typeof (value as RconOutput).output === 'string'

export interface LauncherConfig {
  projectName: string
  mcVersion: string
  modLoader: string
  loaderVersion: string
  jvmArgs: string[]
  minMemory: string
  maxMemory: string
  online: boolean
  syncFolders?: string[]
}

export const isLauncherConfig = (value: unknown): value is LauncherConfig =>
  typeof value === 'object' && value !== null &&
  typeof (value as LauncherConfig).projectName === 'string' &&
  typeof (value as LauncherConfig).mcVersion === 'string' &&
  typeof (value as LauncherConfig).modLoader === 'string' &&
  typeof (value as LauncherConfig).loaderVersion === 'string' &&
  typeof (value as LauncherConfig).minMemory === 'string' &&
  typeof (value as LauncherConfig).maxMemory === 'string' &&
  typeof (value as LauncherConfig).online === 'boolean' &&
  Array.isArray((value as LauncherConfig).jvmArgs) &&
  ((value as LauncherConfig).syncFolders === undefined || Array.isArray((value as LauncherConfig).syncFolders))
