export function findScheduleConflict(schedules, startDate, endDate, excludeId) {
  return schedules.find(schedule => schedule.id !== excludeId && startDate <= schedule.endDate && endDate >= schedule.startDate);
}
