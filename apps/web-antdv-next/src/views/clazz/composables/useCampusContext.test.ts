import { describe, expect, it } from 'vitest';

import { useCampusContext } from './useCampusContext';

const campusA = {
  campusId: '100000900002',
  fullPath: '城北幼儿园',
  name: '城北幼儿园',
  stage: 'KINDERGARTEN',
} as const;
const campusB = {
  campusId: '100000900003',
  fullPath: null,
  name: '城南培训',
  stage: 'TRAINING',
} as const;
const campusWithoutStage = {
  campusId: '100000900004',
  fullPath: '老校区',
  name: '老校区',
  stage: null,
};

describe('校区上下文（campusId + stage）', () => {
  it('同一 scope 内共享当前校区并记录最近使用', () => {
    const first = useCampusContext('shared');
    first.rememberCampus(campusA);

    const second = useCampusContext('shared');
    expect(second.campusId.value).toBe(campusA.campusId);
    expect(second.campus.value?.name).toBe(campusA.name);
    expect(second.recentCampuses.value).toEqual([campusA]);
  });

  it('stage 随所选校区透出，供年级域渲染', () => {
    const context = useCampusContext('stage');

    context.rememberCampus(campusA);
    expect(context.stage.value).toBe('KINDERGARTEN');

    context.rememberCampus(campusB);
    expect(context.stage.value).toBe('TRAINING');

    // 未设学段的校区：stage 为 null，调用方据此禁用提交
    context.rememberCampus(campusWithoutStage);
    expect(context.campus.value?.stage).toBeNull();
    expect(context.stage.value).toBeNull();
  });

  it('不同 scope 互不影响且可清空', () => {
    const left = useCampusContext('left');
    const right = useCampusContext('right');

    left.rememberCampus(campusA);
    right.rememberCampus(campusB);

    expect(left.campusId.value).toBe(campusA.campusId);
    expect(right.campusId.value).toBe(campusB.campusId);

    left.clearCampus();
    expect(left.campusId.value).toBeNull();
    expect(left.campus.value).toBeNull();
    expect(left.stage.value).toBeNull();
    expect(right.campusId.value).toBe(campusB.campusId);
  });

  it('直接写 campusId 为 null 会连带清掉已解析的校区', () => {
    const context = useCampusContext('reset');
    context.rememberCampus(campusA);
    expect(context.campus.value).not.toBeNull();

    context.campusId.value = null;
    expect(context.campus.value).toBeNull();
    expect(context.stage.value).toBeNull();
  });

  it('最近使用按最新优先去重并限制数量', () => {
    const context = useCampusContext('recent');
    context.rememberCampus(campusA);
    context.rememberCampus(campusB);
    context.rememberCampus(campusA);

    expect(context.recentCampuses.value.map((item) => item.campusId)).toEqual([
      campusA.campusId,
      campusB.campusId,
    ]);
  });
});
