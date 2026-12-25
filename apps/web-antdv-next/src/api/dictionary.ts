import { requestClient } from './request';

export type DictKind = 'BUSINESS' | 'SYSTEM';

export type TenantDictItemSource = 'CUSTOM' | 'OVERRIDE' | 'PLATFORM';

export interface DictTypeI18nText {
  description?: null | string;
  name: string;
}

export interface ResolvedDictItem {
  code: string;
  enabled: boolean;
  extra?: null | Record<string, unknown>;
  label: string;
  sortOrder: number;
  tagColor?: null | string;
}

export interface DictionarySnapshotView {
  dictionaries: Record<string, ResolvedDictItem[]>;
  locale: string;
  supportedLocales: string[];
  tenantId?: null | string;
}

export interface PlatformDictTypeSummary {
  defaultName: string;
  description?: null | string;
  dictCode: string;
  enabled: boolean;
  i18n: Record<string, DictTypeI18nText>;
  itemCount: number;
  kind: DictKind;
  version: string;
}

export interface PlatformDictItemRecord {
  createdAt: string;
  defaultLabel: string;
  dictCode: string;
  enabled: boolean;
  extra?: null | Record<string, unknown>;
  i18n: Record<string, string>;
  id: string;
  itemCode: string;
  sortOrder: number;
  tagColor?: null | string;
  updatedAt: string;
  version: string;
}

export interface PlatformDictDetailView {
  defaultName: string;
  description?: null | string;
  dictCode: string;
  enabled: boolean;
  i18n: Record<string, DictTypeI18nText>;
  items: PlatformDictItemRecord[];
  kind: DictKind;
  supportedLocales: string[];
}

export interface TenantDictTypeSummary {
  customCount: number;
  description?: null | string;
  dictCode: string;
  itemCount: number;
  kind: DictKind;
  name: string;
  overrideCount: number;
}

export interface EffectiveDictItemValues {
  defaultLabel: string;
  enabled: boolean;
  extra?: null | Record<string, unknown>;
  i18n: Record<string, string>;
  sortOrder: number;
  tagColor?: null | string;
}

export interface TenantOverrideValues {
  defaultLabel?: null | string;
  enabled?: boolean | null;
  extra?: null | Record<string, unknown>;
  i18n: Record<string, string>;
  sortOrder?: null | number;
  tagColor?: null | string;
  version: string;
}

export interface TenantManagedDictItem {
  effective: EffectiveDictItemValues;
  itemCode: string;
  override?: null | TenantOverrideValues;
  platformBaseline?: EffectiveDictItemValues | null;
  source: TenantDictItemSource;
}

export interface TenantDictDetailView {
  dictCode: string;
  items: TenantManagedDictItem[];
  kind: DictKind;
  name: string;
  supportedLocales: string[];
}

export interface CreatePlatformDictTypePayload {
  defaultName: string;
  description?: null | string;
  dictCode: string;
  i18n?: Record<string, DictTypeI18nText>;
}

export interface UpdatePlatformDictTypePayload {
  defaultName: string;
  description?: null | string;
  enabled: boolean;
  i18n?: Record<string, DictTypeI18nText>;
  version?: string;
}

export interface CreatePlatformDictItemPayload {
  defaultLabel: string;
  enabled?: boolean;
  extra?: null | Record<string, unknown>;
  i18n?: Record<string, string>;
  itemCode: string;
  sortOrder?: number;
  tagColor?: null | string;
}

export interface UpdatePlatformDictItemPayload {
  defaultLabel: string;
  enabled: boolean;
  extra?: null | Record<string, unknown>;
  i18n?: Record<string, string>;
  sortOrder: number;
  tagColor?: null | string;
  version?: string;
}

export interface OverrideTenantDictItemPayload {
  defaultLabel?: null | string;
  enabled?: boolean | null;
  extra?: null | Record<string, unknown>;
  i18n?: Record<string, string>;
  sortOrder?: null | number;
  tagColor?: null | string;
}

export interface CreateTenantCustomItemPayload {
  defaultLabel: string;
  enabled?: boolean;
  extra?: null | Record<string, unknown>;
  i18n?: Record<string, string>;
  itemCode: string;
  sortOrder?: number;
  tagColor?: null | string;
}

export interface UpdateTenantCustomItemPayload {
  defaultLabel: string;
  enabled: boolean;
  extra?: null | Record<string, unknown>;
  i18n?: Record<string, string>;
  sortOrder: number;
  tagColor?: null | string;
  version?: string;
}

// ── D1 ~ D2: 业务快照 ─────────────────────────────────────────────────────────

export async function fetchDictionarySnapshotApi() {
  return requestClient.get<DictionarySnapshotView>('/dictionaries/snapshot');
}

export async function fetchSingleDictionaryItemsApi(dictCode: string) {
  return requestClient.get<ResolvedDictItem[]>(
    `/dictionaries/${encodeURIComponent(dictCode)}/items`,
  );
}

// ── D3 ~ D8: 平台字典基线管理 ──────────────────────────────────────────────────

export async function listPlatformDictTypesApi(params?: {
  enabled?: boolean;
  keyword?: string;
  kind?: DictKind;
}) {
  return requestClient.get<PlatformDictTypeSummary[]>(
    '/platform/dictionaries',
    { params },
  );
}

export async function createPlatformDictTypeApi(
  payload: CreatePlatformDictTypePayload,
) {
  return requestClient.post('/platform/dictionaries', payload);
}

export async function updatePlatformDictTypeApi(
  dictCode: string,
  payload: UpdatePlatformDictTypePayload,
) {
  return requestClient.post(
    `/platform/dictionaries/${encodeURIComponent(dictCode)}/update`,
    payload,
  );
}

export async function getPlatformDictDetailApi(dictCode: string) {
  return requestClient.get<PlatformDictDetailView>(
    `/platform/dictionaries/${encodeURIComponent(dictCode)}/items`,
  );
}

export async function createPlatformDictItemApi(
  dictCode: string,
  payload: CreatePlatformDictItemPayload,
) {
  return requestClient.post<PlatformDictItemRecord>(
    `/platform/dictionaries/${encodeURIComponent(dictCode)}/items`,
    payload,
  );
}

export async function updatePlatformDictItemApi(
  dictCode: string,
  itemCode: string,
  payload: UpdatePlatformDictItemPayload,
) {
  return requestClient.post<PlatformDictItemRecord>(
    `/platform/dictionaries/${encodeURIComponent(dictCode)}/items/${encodeURIComponent(itemCode)}/update`,
    payload,
  );
}

// ── D9 ~ D14: 租户字典配置 ────────────────────────────────────────────────────

export async function listTenantDictTypesApi() {
  return requestClient.get<TenantDictTypeSummary[]>('/dictionaries/tenant');
}

export async function getTenantDictDetailApi(dictCode: string) {
  return requestClient.get<TenantDictDetailView>(
    `/dictionaries/tenant/${encodeURIComponent(dictCode)}/items`,
  );
}

export async function overrideTenantDictItemApi(
  dictCode: string,
  itemCode: string,
  payload: OverrideTenantDictItemPayload,
) {
  return requestClient.post(
    `/dictionaries/tenant/${encodeURIComponent(dictCode)}/items/${encodeURIComponent(itemCode)}/override`,
    payload,
  );
}

export async function restoreTenantDictOverrideApi(
  dictCode: string,
  itemCode: string,
) {
  return requestClient.post(
    `/dictionaries/tenant/${encodeURIComponent(dictCode)}/items/${encodeURIComponent(itemCode)}/override/restore`,
  );
}

export async function createTenantCustomDictItemApi(
  dictCode: string,
  payload: CreateTenantCustomItemPayload,
) {
  return requestClient.post(
    `/dictionaries/tenant/${encodeURIComponent(dictCode)}/items/custom`,
    payload,
  );
}

export async function updateTenantCustomDictItemApi(
  dictCode: string,
  itemCode: string,
  payload: UpdateTenantCustomItemPayload,
) {
  return requestClient.post(
    `/dictionaries/tenant/${encodeURIComponent(dictCode)}/items/custom/${encodeURIComponent(itemCode)}/update`,
    payload,
  );
}
