import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMysqlConfig, safeDatabaseName } from './dbConfig';

test('safeDatabaseName sanitizes unsafe characters and applies fallback', () => {
  assert.equal(safeDatabaseName('razi_robotic_studio'), 'razi_robotic_studio');
  assert.equal(safeDatabaseName('db; DROP TABLE users;--'), 'dbDROPTABLEusers');
  assert.equal(safeDatabaseName(''), 'razi_robotic_studio');
  assert.equal(safeDatabaseName('a'.repeat(80)).length, 64);
});

test('parseMysqlConfig parses MYSQL_URL with SSL and custom port', () => {
  const config = parseMysqlConfig({
    MYSQL_URL: 'mysql://bot_user:s%40cret@db.example.com:3307/razi_prod?ssl=true',
  });
  assert.deepEqual(config, {
    host: 'db.example.com',
    port: 3307,
    user: 'bot_user',
    password: 's@cret',
    database: 'razi_prod',
    ssl: { rejectUnauthorized: true },
  });
});

test('parseMysqlConfig supports discrete MYSQL_* env vars and rejects incomplete configs', () => {
  assert.equal(parseMysqlConfig({}), null);
  assert.equal(parseMysqlConfig({ MYSQL_HOST: 'localhost', MYSQL_USER: 'root' }), null);

  const config = parseMysqlConfig({
    MYSQL_HOST: '127.0.0.1',
    MYSQL_USER: 'razi',
    MYSQL_PASSWORD: 'pw',
    MYSQL_DATABASE: 'razi-db!',
  });
  assert.deepEqual(config, {
    host: '127.0.0.1',
    port: 3306,
    user: 'razi',
    password: 'pw',
    database: 'razidb',
  });
});

test('parseMysqlConfig ignores non-mysql URLs cleanly', () => {
  assert.equal(parseMysqlConfig({ DATABASE_URL: 'postgres://user:pass@host/db' }), null);
});
