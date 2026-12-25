/**
 * 家长联系查询页（端点 61）纯逻辑用例。
 *
 * ⚠️ 用例标题不得以大写字母开头（`vitest/prefer-lowercase-title`）；
 * 本文件不得 `import '#/...'` 运行时导入（根 `vitest.config.ts` 没有 `#/` 映射）。
 */
import { describe, expect, it } from 'vitest';

import {
  guardianContactText,
  guardianSearchIssue,
  primaryClazzCell,
  resolveGuardianSearchState,
  studentStatusKey,
} from './page-logic';

describe('手机号本地校验', () => {
  it('缺号与纯空白都归 phoneRequired', () => {
    expect(guardianSearchIssue('')).toBe('phoneRequired');
    expect(guardianSearchIssue('   ')).toBe('phoneRequired');
  });

  it('格式不对归 phoneInvalid（固话、+86、带分隔符、位数不对）', () => {
    for (const value of [
      '01088886666',
      '+8613800000001',
      '138-0000-0001',
      '1380000001',
      '138000000012',
      '12800000001',
    ]) {
      expect(guardianSearchIssue(value), value).toBe('phoneInvalid');
    }
  });

  it('合法号码（含前后空格）通过', () => {
    expect(guardianSearchIssue('13800000001')).toBeNull();
    expect(guardianSearchIssue(' 13800000001 ')).toBeNull();
  });
});

describe('结果区状态机', () => {
  it('没点过查询就一律是 idle，哪怕列表为空', () => {
    expect(
      resolveGuardianSearchState({
        failed: false,
        itemCount: 0,
        loading: false,
        submitted: false,
      }),
    ).toBe('idle');
  });

  it('查询中优先于其它状态', () => {
    expect(
      resolveGuardianSearchState({
        failed: true,
        itemCount: 3,
        loading: true,
        submitted: true,
      }),
    ).toBe('loading');
  });

  it('失败优先于空/有数据', () => {
    expect(
      resolveGuardianSearchState({
        failed: true,
        itemCount: 3,
        loading: false,
        submitted: true,
      }),
    ).toBe('failed');
  });

  it('查过且确实没有关联才是 empty；有数据是 ready', () => {
    expect(
      resolveGuardianSearchState({
        failed: false,
        itemCount: 0,
        loading: false,
        submitted: true,
      }),
    ).toBe('empty');
    expect(
      resolveGuardianSearchState({
        failed: false,
        itemCount: 1,
        loading: false,
        submitted: true,
      }),
    ).toBe('ready');
  });
});

describe('主班列不做兜底猜测', () => {
  it('两个字段都为空（未分班 / 主班不唯一在后端都是 null）时不产出任何文案', () => {
    expect(
      primaryClazzCell({ primaryClazzDisplayName: null, primaryClazzId: null }),
    ).toEqual({});
  });

  it('有 id 有展示名时两项都给（页面据此渲染可点击的展示名）', () => {
    expect(
      primaryClazzCell({
        primaryClazzDisplayName: '七年级1班',
        primaryClazzId: '900080100007',
      }),
    ).toEqual({ clazzId: '900080100007', text: '七年级1班' });
  });

  it('只有 id 没有展示名时只给 id（不本地拼名字）', () => {
    expect(
      primaryClazzCell({ primaryClazzDisplayName: null, primaryClazzId: '7' }),
    ).toEqual({ clazzId: '7' });
  });
});

describe('家长姓名与关系列', () => {
  it('两项都缺（只填了电话）时都给不出文案', () => {
    expect(guardianContactText({ contactName: null, relation: null })).toEqual(
      {},
    );
    expect(guardianContactText({ contactName: '', relation: '  ' })).toEqual({
      relation: '  ',
    });
  });

  it('只有姓名、只有关系、两者都有', () => {
    expect(
      guardianContactText({ contactName: '王女士', relation: null }),
    ).toEqual({ name: '王女士' });
    expect(
      guardianContactText({ contactName: null, relation: '妈妈' }),
    ).toEqual({ relation: '妈妈' });
    expect(
      guardianContactText({ contactName: '王女士', relation: '妈妈' }),
    ).toEqual({ name: '王女士', relation: '妈妈' });
  });
});

describe('学籍状态文案键', () => {
  it('LEFT 用 statusLeft，其余用 statusActive', () => {
    expect(studentStatusKey('LEFT')).toBe('statusLeft');
    expect(studentStatusKey('ACTIVE')).toBe('statusActive');
  });
});
