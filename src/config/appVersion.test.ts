import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSemver, isRemoteVersionNewer } from './appVersion';

test('compareSemver handles v-prefix and numeric segments properly', () => {
  assert.equal(compareSemver('1.2.0', '1.1.0') > 0, true);
  assert.equal(compareSemver('v1.10.0', '1.2.0') > 0, true);
  assert.equal(compareSemver('1.1.0', 'v1.1.0'), 0);
  assert.equal(compareSemver('1.0.9', '1.1.0') < 0, true);
  assert.equal(compareSemver('2.0', '1.9.9') > 0, true);
});

test('isRemoteVersionNewer detects newer semver or higher versionCode', () => {
  assert.equal(
    isRemoteVersionNewer({ versionName: '1.1.0', versionCode: 2 }, { versionName: '1.2.0', versionCode: 3 }),
    true
  );
  assert.equal(
    isRemoteVersionNewer({ versionName: '1.1.0', versionCode: 2 }, { versionName: '1.1.0', versionCode: 3 }),
    true
  );
  assert.equal(
    isRemoteVersionNewer({ versionName: '1.1.0', versionCode: 2 }, { versionName: '1.1.0', versionCode: 2 }),
    false
  );
  assert.equal(
    isRemoteVersionNewer({ versionName: '1.2.0', versionCode: 3 }, { versionName: '1.1.0', versionCode: 2 }),
    false
  );
  assert.equal(
    isRemoteVersionNewer({ versionName: '1.1.0', versionCode: 2 }, { versionName: '1.1.1' }),
    true
  );
});
