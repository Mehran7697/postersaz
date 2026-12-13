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
    const basic = { Authorization: 'Basic ' + Buffer.from('admin:' + token).toString('base64') };
    for (const path of ['/', '/admin/']) {
      const anonymous = await fetch(baseUrl + path);
      assert.equal(anonymous.status, 401);
      assert.match(anonymous.headers.get('www-authenticate'), /^Basic /);
      assert.ok(!(await anonymous.text()).includes(token));
      const authenticated = await fetch(baseUrl + path, { headers: basic });
      assert.equal(authenticated.status, 200);
      const html = await authenticated.text();
      assert.match(html, /window.posterAdmin/);
      assert.ok(!html.includes(token));
    }
    assert.equal((await fetch(baseUrl + '/api/admin/campaigns', { headers: basic })).status, 200);
    assert.equal((await fetch(baseUrl + '/api/admin/campaigns', { headers: { ...basic, Origin: 'https://other.invalid' } })).status, 401);
    const adminPath = '/api/admin/campaigns';
    const initial = { title: 'پویش نمونه', template: 'reading', layout: { order: ['intro','questions','write','design','result'], pages: [{ id: 'notes', type: 'text', title: 'یادداشت', body: 'متن' }], transitions: { intro: 'fade' }, backgrounds: {}, elements: {} } };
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

    const edited = { ...initial, title: 'نسخه جدید', layout: { ...initial.layout, order: ['intro','questions','notes','write','design','result'], transitions: { intro: 'slide' }, elements: { intro: { 'layer-example': { kind: 'text', text: 'پیش‌نویس', size: 31, font: 'Tahoma', color: '#224466', width: 40 } } } } };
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
