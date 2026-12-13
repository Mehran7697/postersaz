import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { createApp } from './app';

async function main() {
  const envFile = join(__dirname, '..', '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const token = process.env.POSTERSAZ_ADMIN_TOKEN;
  if (!token) throw new Error('Set POSTERSAZ_ADMIN_TOKEN first');

  const database = new Pool({
    connectionString: process.env.DATABASE_URL ??
      'postgresql://postersaz:local-dev-only@127.0.0.1:55432/postersaz',
    connectionTimeoutMillis: 5000,
    max: 5,
  });

  try {
    const app = await createApp(database, token);
    await app.listen(Number(process.env.PORT ?? 3001), '127.0.0.1');
    console.log('PosterSaz API at ' + await app.getUrl());
  } catch (error) {
    await database.end();
    throw error;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
