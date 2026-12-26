import type { SupportedLanguagesType } from '@vben-core/typings';

export type Locale = SupportedLanguagesType;

export const messages: Partial<Record<Locale, Record<string, string>>> = {
  'en-US': {
    cancel: 'Cancel',
    collapse: 'Collapse',
    confirm: 'Confirm',
    expand: 'Expand',
    prompt: 'Prompt',
    reset: 'Reset',
    submit: 'Submit',
    toggleSidebar: 'Toggle sidebar',
    confirmTitle: 'Please Confirm',
  },
  'ko-KR': {
    cancel: '취소',
    collapse: '접기',
    confirm: '확인',
    expand: '펼치기',
    prompt: '안내',
    reset: '초기화',
    submit: '제출',
    toggleSidebar: '사이드바 전환',
    confirmTitle: '확인해 주세요',
  },
  'zh-CN': {
    cancel: '取消',
    collapse: '收起',
    confirm: '确认',
    expand: '展开',
    prompt: '提示',
    reset: '重置',
    submit: '提交',
    toggleSidebar: '切换侧边栏',
    confirmTitle: '请确认',
  },
};

export const getMessages = (locale: Locale) =>
  messages[locale] ?? messages['en-US'] ?? {};
