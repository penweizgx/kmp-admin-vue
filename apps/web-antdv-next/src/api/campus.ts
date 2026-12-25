/**
 * 校区管理与校区扩展配置 HTTP 契约。
 *
 * 本文件承载 org 模块的校区写操作与校区配置端点：
 *
 * | # | 方法 | 路径 |
 * |---|---|---|
 * | T5 | GET | `/api/org/campuses` |
 * | T12 | POST | `/api/org/nodes/campuses` |
 * | T13 | POST | `/api/org/campuses/{campusId}/stage/revise` |
 * | T14 | GET | `/api/org/campus-config/keys` |
 * | T15 | GET | `/api/org/campuses/{campusId}/config` |
 * | T16 | POST | `/api/org/campuses/{campusId}/config/revise` |
 *
 * 类型口径：
 * - `campusId` / `aggregateId` 都是后端 `Long`，前端一律使用 `string`，禁止数值化。
 * - `recordedEvents` 是后端 `Int`，前端使用 `number`。
 * - 配置值类型由 T14 的描述符决定：TEXT/SELECT 为 string、INT 为 number、BOOL 为 boolean。
 * - 租户请求头由全局拦截器附加，本文件不手写 `X-Tenant-Id`。
 */
import type { CampusListQuery, CampusView } from './clazz';
import type { SchoolStage } from './constants/school-stage';

import { requestClient } from '#/api/request';

import { listCampusesApi as listCampusesFromClazz } from './clazz';
import { parseSchoolStage } from './constants/school-stage';

export type { CampusListQuery } from './clazz';

/** 校区配置项支持的 JSON 值类型。 */
export type CampusConfigKeyType = 'BOOL' | 'INT' | 'SELECT' | 'TEXT';

/** SELECT 配置项的候选项。 */
export interface CampusConfigOption {
  label: string;
  value: string;
}

/** T14 下发的配置项描述符。 */
export interface CampusConfigKeyDescriptor {
  /** INT 上下界，均为闭区间。 */
  max?: number;
  maxLength?: number;
  min?: number;
  key: string;
  label: string;
  /** SELECT 候选项；其它类型不传。 */
  options?: CampusConfigOption[];
  required: boolean;
  /** 保留键只能走专用命令维护，当前只有 `stage`。 */
  reserved?: boolean;
  type: CampusConfigKeyType;
}

/** T15 中的配置值。 */
export type CampusConfigValue = boolean | number | string;

/** T15 校区配置视图；`values` 为稀疏映射，未配置的可选键直接缺席。 */
export interface CampusConfigView {
  campusId: string;
  values: Record<string, CampusConfigValue>;
}

/** T16 偏量修订请求：出现即设置，`null` 即清空，未出现不动。 */
export interface CampusConfigReviseRequest {
  reason?: string;
  values: Record<string, CampusConfigValue | null>;
}

/** 校区列表行（T5）。 */
export interface CampusListItem {
  campusId: string;
  fullPath: string;
  name: string;
  stage: null | SchoolStage;
}

/** T12 建校区请求；校区是顶层节点，没有 parentId。 */
export interface OpenCampusRequest {
  address?: null | string;
  name: string;
  stage: SchoolStage;
}

/** T13 修改校区学段请求。 */
export interface ReviseCampusStageRequest {
  reason?: string;
  stage: SchoolStage;
}

/** org 族写命令回执，和班级 V4 的版本型回执不是同一形状。 */
export interface CommandAcceptedResponse {
  aggregateId: string;
  recordedEvents: number;
}

/** T5. 校区列表；复用既有 `clazz.ts` 请求并按本模块契约收窄 `fullPath`。 */
export async function listCampusesApi(
  query: CampusListQuery = {},
): Promise<CampusListItem[]> {
  const items: CampusView[] = await listCampusesFromClazz(query);
  return items.map((item) => ({
    campusId: item.campusId,
    fullPath: item.fullPath ?? item.name,
    name: item.name,
    stage: parseSchoolStage(item.stage),
  }));
}

/** T12. 新建校区。 */
export async function openCampusApi(
  body: OpenCampusRequest,
): Promise<CommandAcceptedResponse> {
  return requestClient.post<CommandAcceptedResponse>(
    '/org/nodes/campuses',
    body,
  );
}

/** T13. 修改校区学段；仅当校区尚无任何班级时允许。 */
export async function reviseCampusStageApi(
  campusId: string,
  body: ReviseCampusStageRequest,
): Promise<CommandAcceptedResponse> {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/campuses/${encodeURIComponent(campusId)}/stage/revise`,
    body,
  );
}

/** T14. 校区配置项描述符。 */
export async function listCampusConfigKeysApi(): Promise<
  CampusConfigKeyDescriptor[]
> {
  return requestClient.get<CampusConfigKeyDescriptor[]>(
    '/org/campus-config/keys',
  );
}

/** T15. 读取校区配置。 */
export async function getCampusConfigApi(
  campusId: string,
): Promise<CampusConfigView> {
  return requestClient.get<CampusConfigView>(
    `/org/campuses/${encodeURIComponent(campusId)}/config`,
  );
}

/** T16. 偏量修订校区配置。 */
export async function reviseCampusConfigApi(
  campusId: string,
  body: CampusConfigReviseRequest,
): Promise<CommandAcceptedResponse> {
  return requestClient.post<CommandAcceptedResponse>(
    `/org/campuses/${encodeURIComponent(campusId)}/config/revise`,
    body,
  );
}
