import type { TermPickerTerm } from '../period/page-logic';

import { $t } from '#/locales';

import { groupTermsForPicker } from '../period/page-logic';

/** 学期下拉的分组渲染：升级型按学年成组，自由型单独一组。 */
export function toTermGroups(terms: readonly TermPickerTerm[]) {
  return groupTermsForPicker(terms).map((group) => ({
    label:
      group.year === null
        ? $t('page.clazz.common.termGroupFree')
        : $t('page.clazz.common.termGroupYear', { year: group.year }),
    options: group.terms.map((term) => ({
      label: term.name,
      value: term.termId,
    })),
  }));
}
