import type { DailyAttendanceGateway } from './daily-roster/useDailyAttendanceRoster';
import type { StudentAttendanceGateway } from './student-month/useStudentMonthAttendance';

import {
  batchChangeAttendanceApi,
  getAttendanceDailyRosterApi,
  getAttendanceStudentMonthApi,
} from '#/api/attendance';
import { ErrorCode, pickApiResponse } from '#/api/types';
import { $t } from '#/locales';

import {
  attendanceBatchModel,
  attendanceDailyModel,
  attendanceStudentMonthModel,
} from './attendance-adapters';

function reasonLabel() {
  return $t('attendance.page.actionUnavailable');
}

export const dailyAttendanceGateway: DailyAttendanceGateway = {
  async checkIn(query, commands) {
    const result = await batchChangeAttendanceApi(
      query.clazzId,
      query.date,
      query.campusId,
      commands.map((command) => ({
        action: 'SIGN_IN',
        commandId: command.commandId,
        expectedVersion: command.expectedVersion ?? null,
        reason: null,
        remark: null,
        studentId: command.studentId,
      })),
    );
    return attendanceBatchModel(result);
  },
  async load(query) {
    try {
      const dto = await getAttendanceDailyRosterApi(
        query.clazzId,
        query.campusId,
        query.date,
      );
      const data = attendanceDailyModel(dto, reasonLabel);
      data.calendarLabel = [
        $t(`attendance.calendar.${dto.calendarDay.type}`),
        dto.calendarDay.remark,
      ]
        .filter(Boolean)
        .join(' · ');
      return { data, kind: 'ready' };
    } catch (error) {
      if (pickApiResponse(error)?.code === ErrorCode.ACCESS_DENIED)
        return { kind: 'forbidden' };
      throw error;
    }
  },
};

export const studentAttendanceGateway: StudentAttendanceGateway = {
  async load(query) {
    try {
      return attendanceStudentMonthModel(
        await getAttendanceStudentMonthApi(
          query.studentId,
          query.month,
          query.campusId,
          query.clazzId,
          query.archiveVersion,
        ),
      );
    } catch (error) {
      if (pickApiResponse(error)?.code === ErrorCode.ACCESS_DENIED)
        return { kind: 'forbidden' };
      throw error;
    }
  },
};
