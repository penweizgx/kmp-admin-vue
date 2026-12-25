/**
 * `enrollment.ts` 里**就读轨迹客户端**（端点 62）的用例。
 *
 * 这里只钉"客户端这一层该做的事"：URL 拼装（`Long` 原样进路径、空查询不留裸 `?`、
 * **不发 `termId`**）与响应归一的接线。**不连真实后端**——8080 上那个 JVM 跑的是
 * 改动前的旧 jar，62 现在回 404，任何依赖它的用例都会在 CI 里莫名其妙地红。
 *
 * ⚠️ 用例标题不得以大写字母开头（`vitest/prefer-lowercase-title`）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('#/api/request', () => ({ requestClient }));

import { getStudentStudyTimelineApi } from './enrollment';

/** 星光班 2021 学年第一学期的一行（字段口径逐条对齐 `kmp3/docs/API.md` §3.10 端点 62）。 */
const ITEM = {
  campusId: '100000900001',
  campusName: '中心校区',
  clazzId: '10000090000200001',
  clazzName: '星光班',
  clazzType: 'PROMOTION',
  derivedDisplayName: '一年级·星光班',
  derivedGrade: '一年级',
  derivedGradeLevel: 'P1',
  effectiveStatus: 'ENDED',
  graduationWarning: false,
  graduationWarningText: null,
  gradeOverride: null,
  membershipId: '100000900001',
  membershipType: 'PRIMARY',
  noTermCoverage: false,
  ordinalInYear: 1,
  segmentFrom: '2021-09-01',
  segmentTo: '2022-01-15',
  sourceCommandId: 'cmd-1',
  termFromDate: '2021-09-01',
  termId: '10000090000100001',
  termName: '2021-2022学年第一学期',
  termToDate: '2022-01-15',
  validFrom: '2021-09-01',
  validTo: '2027-06-30',
  year: 2021,
};

describe('就读轨迹客户端（端点 62）', () => {
  beforeEach(() => {
    requestClient.get.mockReset();
  });

  it('无查询时路径不带问号，`studentId` 原样透传', async () => {
    requestClient.get.mockResolvedValue({
      asOfDate: '2026-10-22',
      items: [ITEM],
      studentId: '100000900006',
      studentName: '林一鸣',
      studentStatus: 'ACTIVE',
      total: 1,
    });

    const view = await getStudentStudyTimelineApi('100000900006');

    expect(requestClient.get).toHaveBeenCalledWith(
      '/enrollment/students/100000900006/study-timeline',
    );
    // 归一后：`Long` 仍是字符串，`total` 是行数镜像
    expect(view.asOfDate).toBe('2026-10-22');
    expect(view.studentId).toBe('100000900006');
    expect(view.items[0]?.termId).toBe('10000090000100001');
    expect(view.total).toBe(1);
  });

  it('带过滤条件时按 from → to → membershipType → asOfDate 拼查询串', async () => {
    requestClient.get.mockResolvedValue({ items: [] });

    await getStudentStudyTimelineApi('100000900006', {
      asOfDate: '2026-10-22',
      from: '2021-09-01',
      membershipType: 'AUXILIARY',
      to: '2026-06-30',
    });

    expect(requestClient.get).toHaveBeenCalledWith(
      '/enrollment/students/100000900006/study-timeline?from=2021-09-01&to=2026-06-30&membershipType=AUXILIARY&asOfDate=2026-10-22',
    );
  });

  it('空串条件不下发，也不会留下裸 `?`', async () => {
    requestClient.get.mockResolvedValue({ items: [] });

    await getStudentStudyTimelineApi('100000900006', {
      from: '',
      to: undefined,
    });

    expect(requestClient.get).toHaveBeenCalledWith(
      '/enrollment/students/100000900006/study-timeline',
    );
  });

  it('轴外行与越界行的显式 `null` 一路留到页面，不被兜底成 `0` / `""`', async () => {
    requestClient.get.mockResolvedValue({
      asOfDate: '2026-10-22',
      items: [
        {
          ...ITEM,
          campusName: null,
          derivedDisplayName: '星光班',
          derivedGrade: null,
          derivedGradeLevel: null,
          graduationWarning: true,
          graduationWarningText: null,
          noTermCoverage: true,
          ordinalInYear: null,
          termFromDate: null,
          termId: null,
          termName: null,
          termToDate: null,
          year: null,
        },
      ],
    });

    const view = await getStudentStudyTimelineApi('100000900006');
    const row = view.items[0];
    expect(row?.noTermCoverage).toBe(true);
    expect(row?.termId).toBeNull();
    expect(row?.year).toBeNull();
    expect(row?.ordinalInYear).toBeNull();
    expect(row?.campusName).toBeNull();
    expect(row?.graduationWarning).toBe(true);
    expect(row?.graduationWarningText).toBeNull();
    // 轴外行仍带着班级事实
    expect(row?.clazzName).toBe('星光班');
    expect(row?.segmentFrom).toBe('2021-09-01');
  });

  it('响应外壳畸形也不抛错：`items` 回落 `[]`、`total` 回落 `0`', async () => {
    requestClient.get.mockResolvedValue({ items: 'oops' });

    await expect(getStudentStudyTimelineApi('x')).resolves.toMatchObject({
      asOfDate: '',
      items: [],
      studentStatus: 'ACTIVE',
      total: 0,
    });
  });
});
