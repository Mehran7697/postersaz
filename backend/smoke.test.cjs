const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('./dist/app');

test('only published versions are public and survive a database restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'postersaz-db-'));
  const token = 'postersaz-test-token';
  let database;
  let app;
  let baseUrl;

  async function start() {
    database = new PGlite(directory);
    app = await createApp(database, token);
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  }

  async function stop() {
    if (app) await app.close();
    if (database) await database.close();
    app = database = undefined;
  }

  const request = (path, method, body, admin = false) => fetch(baseUrl + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(admin ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  try {
    await start();
    const adminPath = '/api/admin/campaigns';
    const initial = { title: 'من کتاب می‌خوانم', template: 'reading' };
    assert.equal((await request(adminPath, 'POST', initial)).status, 401);
    assert.equal((await request(adminPath, 'POST', { ...initial, title: ' ' }, true)).status, 400);

    const draft = await request(adminPath, 'POST', initial, true);
    assert.equal(draft.status, 201);
    const { id } = await draft.json();
    const publicPath = '/api/campaigns/' + id;
    assert.equal((await request(publicPath, 'GET')).status, 404);

    const publishPath = adminPath + '/' + id + '/publish';
    const published = await request(publishPath, 'POST', undefined, true);
    assert.equal(published.status, 201);
    assert.equal((await published.json()).url, publicPath);
    assert.deepEqual((await (await request(publicPath, 'GET')).json()).campaign, initial);

    const edited = { ...initial, title: 'هفتهٔ کتاب' };
    assert.equal((await request(adminPath + '/' + id, 'PUT', edited, true)).status, 200);
    assert.deepEqual((await (await request(publicPath, 'GET')).json()).campaign, initial);

    await stop();
    await start();
    assert.deepEqual((await (await request(publicPath, 'GET')).json()).campaign, initial);
    assert.equal((await request(publishPath, 'POST', undefined, true)).status, 201);
    assert.deepEqual((await (await request(publicPath, 'GET')).json()).campaign, edited);
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
