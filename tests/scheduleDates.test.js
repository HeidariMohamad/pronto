import test from 'node:test';
import assert from 'node:assert/strict';
import { findScheduleConflict } from '../src/services/scheduleDates.js';

test('schedule dates are inclusive and detect containment and shared endpoints', () => {
  const schedules = [{ id: 1, startDate: '2026-03-01', endDate: '2026-06-30' }];
  assert.equal(findScheduleConflict(schedules, '2026-06-30', '2026-07-10')?.id, 1);
  assert.equal(findScheduleConflict(schedules, '2026-01-01', '2026-12-31')?.id, 1);
  assert.equal(findScheduleConflict(schedules, '2026-04-01', '2026-04-15')?.id, 1);
  assert.equal(findScheduleConflict(schedules, '2026-07-01', '2026-08-01'), undefined);
  assert.equal(findScheduleConflict(schedules, '2026-03-01', '2026-06-30', 1), undefined);
});
