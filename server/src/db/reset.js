// Drops & recreates the database, migrates and seeds. Refuses to run in production.
import mysql from 'mysql2/promise';
import { execFileSync } from 'node:child_process';
import { config } from '../config.js';
if (config.isProd) { console.error('db:reset refused in production'); process.exit(1); }
const u = new URL(config.databaseUrl); const name = u.pathname.slice(1);
u.pathname = '';
const c = await mysql.createConnection({ uri: u.toString(), allowPublicKeyRetrieval: true });
await c.query(`DROP DATABASE IF EXISTS \`${name}\``);
await c.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await c.end();
for (const s of ['src/db/migrate.js', 'src/db/seed.js']) execFileSync(process.execPath, [s], { stdio: 'inherit', env: process.env });
