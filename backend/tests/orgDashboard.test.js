// The org dashboard used to build its `usage` payload from shorthand
// properties whose variables had different names (`storageUsedBytes` /
// `storageUsedGB`), so `#/org/dashboard` crashed with
// "storageBytesUsed is not defined". The storage view is now built in one
// place and reused by both the warnings and the API response.
import test from 'node:test';
import assert from 'node:assert/strict';

import { dashboardStorageUsage } from '../routes/crm/org.js';

const GIGABYTE = 1024 * 1024 * 1024;

test('dashboard storage usage exposes every field the CRM reads', () => {
  const usage = dashboardStorageUsage(
    { storageBytesUsed: 2 * GIGABYTE },
    { storageLimitBytes: 5 * GIGABYTE, storageLimitGB: 5 },
  );

  assert.deepEqual(usage, {
    storageBytesUsed: 2 * GIGABYTE,
    storageLimitBytes: 5 * GIGABYTE,
    storageLimitGB: 5,
    storageGBUsed: 2,
  });
  for (const [field, value] of Object.entries(usage)) {
    assert.notEqual(value, undefined, `${field} must never be undefined`);
  }
});

test('dashboard storage usage falls back to the default 5 GB quota', () => {
  const usage = dashboardStorageUsage({}, {});
  assert.deepEqual(usage, {
    storageBytesUsed: 0,
    storageLimitBytes: 5 * GIGABYTE,
    storageLimitGB: 5,
    storageGBUsed: 0,
  });
});
