import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSemesterId, sameSemesterContent } from '../src/services/semesterIdentity.js';

test('normalizes numeric server IDs and preserves unique string IDs', () => {
  assert.equal(normalizeSemesterId('42'), 42);
  assert.equal(normalizeSemesterId('schedule-42'), 'schedule-42');
  assert.equal(normalizeSemesterId('9007199254740993'), '9007199254740993');
});

test('only identical schedule content can be automatically deduplicated', () => {
  const first = { id: 1, name: 'A', startDate: '2026-01-01', endDate: '2026-06-30', targets: [[480]], updatedAt: 1 };
  assert.equal(sameSemesterContent(first, { ...first, id: '1', updatedAt: 2 }), true);
  assert.equal(sameSemesterContent(first, { ...first, id: '1', targets: [[360]] }), false);
  assert.equal(sameSemesterContent(first, { ...first, id: '1', endDate: '2026-07-01' }), false);
});
