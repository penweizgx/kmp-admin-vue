import type { AttendanceScopeGateway } from './useAttendanceScope';

import { getAttendanceAccessScopeApi } from '#/api/attendance';
import { ErrorCode, pickApiResponse } from '#/api/types';

export const attendanceScopeGateway: AttendanceScopeGateway = {
  async load({ campusId }) {
    try {
      return {
        data: await getAttendanceAccessScopeApi(campusId),
        kind: 'ready',
      };
    } catch (error) {
      if (pickApiResponse(error)?.code === ErrorCode.ACCESS_DENIED) {
        return { kind: 'forbidden' };
      }
      throw error;
    }
  },
};
