import type { LocationQuery } from 'vue-router';

export function billingSettingsFromCampus(campusId: string) {
  return {
    name: 'BillingSettings',
    query: { campus: campusId, fromCampusConfig: campusId },
  };
}

export function billingSettingsReturnRoute(
  query: LocationQuery,
  currentCampusId: string,
) {
  const campusId = query.fromCampusConfig;
  if (
    campusId !== currentCampusId ||
    query.campus !== currentCampusId ||
    typeof campusId !== 'string' ||
    !/^\d+$/.test(campusId)
  )
    return undefined;
  return { name: 'CampusConfig', params: { campusId } };
}
