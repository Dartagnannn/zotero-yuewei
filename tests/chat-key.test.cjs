const { test } = require('node:test');
const assert = require('node:assert/strict');
const { YueweiApp } = require('../src/content/app.js');
const core = require('../src/content/core.js');
const oldURL = 'https://provider.example/a/v1';
const otherURL = 'https://provider.example/b/v1';

function fixture() {
  const prefs = new Map([['extensions.yuewei.endpoint', oldURL]]);
  const rows = [{ hostname: 'chrome://yuewei', httpRealm: 'Yuewei API', password: 'old-fixture' }];
  const store = {
    findLogins(host, _, realm) { return rows.filter(r => r.hostname === host && r.httpRealm === realm); },
    async addLoginAsync(login) { await Promise.resolve(); rows.push(login); },
    modifyLogin(from, to) { rows.splice(rows.indexOf(from), 1, to); },
    removeLogin(row) { rows.splice(rows.indexOf(row), 1); }
  };
  const app = Object.create(YueweiApp.prototype);
  Object.assign(app, { core, views: new Set(), env: {
    Services: { logins: store }, Ci: {}, Cc: {
      '@mozilla.org/login-manager/loginInfo;1': { createInstance: () => ({
        init(hostname, _, httpRealm, username, password) { Object.assign(this, { hostname, httpRealm, username, password }); }
      }) }
    }, Zotero: { Prefs: { get: k => prefs.get(k), set: (k, v) => prefs.set(k, v) } }
  } });
  const http = [];
  const win = { setTimeout, clearTimeout, AbortController, fetch: async (url, req) => {
    http.push({ url, auth: req.headers.Authorization });
    return Response.json(url.endsWith('/models') ? { data: ['fixture'] } : { choices: [{ message: { content: 'OK' } }] });
  } };
  return { app, http, win, rows };
}

test('a draft pointing at a different prefix cannot use the previous provider key', async () => {
  const { app, http, win, rows } = fixture();
  await Promise.all([app.getKey(), app.fetchModels({ endpoint: otherURL }, win), app.test({ endpoint: otherURL, model: 'fixture' }, win)]);
  assert.equal(http.length, 2);
  assert.ok(http.every(r => r.auth === undefined));
  assert.equal(rows.length, 1);
  assert.equal(await app.getKey(app.chatRealm(oldURL + '/chat/completions')), 'old-fixture');
  assert.equal(await app.getKey(app.chatRealm(otherURL)), '');
});

test('changing the saved service preserves old and new keys under their own addresses', async () => {
  const { app } = fixture();
  await app.saveSettings({ endpoint: otherURL, model: 'fixture', apiKey: 'second-fixture' });
  assert.equal(await app.getKey(), 'second-fixture');
  assert.equal(await app.getKey(app.chatRealm(oldURL)), 'old-fixture');
  await app.setKey('');
  assert.equal(await app.getKey(), '');
  assert.equal(await app.getKey(app.chatRealm(oldURL)), 'old-fixture');
});
