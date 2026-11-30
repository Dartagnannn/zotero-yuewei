const { test } = require('node:test');
const assert = require('node:assert/strict');
const { YueweiApp } = require('../src/content/app.js');

const migrationPref = 'extensions.yuewei.nativeUpdateMigrationDone';
const DISABLE = 0, DEFAULT = 1, ENABLE = 2;

function fixture(policy, { upgraded = true, migrated = false } = {}) {
  const prefs = new Map();
  if (migrated) prefs.set(migrationPref, true);
  const addon = {
    applyBackgroundUpdates: policy,
    installDate: new Date('2026-11-01'),
    updateDate: new Date(upgraded ? '2026-11-30' : '2026-11-01')
  };
  let available = true;
  const AddonManager = {
    AUTOUPDATE_DISABLE: DISABLE,
    AUTOUPDATE_DEFAULT: DEFAULT,
    AUTOUPDATE_ENABLE: ENABLE,
    async getAddonByID(id) {
      assert.equal(id, 'yuewei@paper.local');
      return available ? addon : null;
    }
  };
  const app = Object.create(YueweiApp.prototype);
  app.pluginID = 'yuewei@paper.local';
  app.env = {
    Zotero: { Prefs: {
      get(key, global) { assert.equal(global, true); return prefs.get(key); },
      set(key, value, global) { assert.equal(global, true); prefs.set(key, value); }
    } },
    ChromeUtils: { importESModule() { return { AddonManager }; } }
  };
  return { app, addon, prefs, setAvailable(value) { available = value; } };
}

test('restores the Zotero default once on an upgraded install from a preview version', async () => {
  const { app, addon, prefs } = fixture(DISABLE);
  await app.migrateAutomaticUpdates();
  assert.equal(addon.applyBackgroundUpdates, DEFAULT);
  assert.equal(prefs.get(migrationPref), true);

  addon.applyBackgroundUpdates = DISABLE;
  await app.migrateAutomaticUpdates();
  assert.equal(addon.applyBackgroundUpdates, DISABLE);
});

test('respects the native policy on a fresh install, including an explicit opt-out', async () => {
  for (const policy of [DEFAULT, ENABLE, DISABLE]) {
    const { app, addon, prefs } = fixture(policy, { upgraded: false });
    await app.migrateAutomaticUpdates();
    assert.equal(addon.applyBackgroundUpdates, policy);
    assert.equal(prefs.get(migrationPref), true);
  }
});

test('does not override an existing enabled or default policy', async () => {
  for (const policy of [DEFAULT, ENABLE]) {
    const { app, addon, prefs } = fixture(policy);
    await app.migrateAutomaticUpdates();
    assert.equal(addon.applyBackgroundUpdates, policy);
    assert.equal(prefs.get(migrationPref), true);
  }
});

test('retries the migration if the add-on was temporarily unavailable at startup', async () => {
  const { app, addon, prefs, setAvailable } = fixture(DISABLE);
  setAvailable(false);
  await app.migrateAutomaticUpdates();
  assert.equal(prefs.has(migrationPref), false);
  setAvailable(true);
  await app.migrateAutomaticUpdates();
  assert.equal(addon.applyBackgroundUpdates, DEFAULT);
  assert.equal(prefs.get(migrationPref), true);
});
