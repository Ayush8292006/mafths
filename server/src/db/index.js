import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import * as schema from './schema.js';
import { config } from '../config.js';

export const pool = mysql.createPool({ uri: config.databaseUrl, connectionLimit: 10, timezone: 'Z', charset: 'utf8mb4', ...(config.isProd ? {} : { allowPublicKeyRetrieval: true }) });
export const db = drizzle(pool, { schema, mode: 'default' });
export * from './schema.js';
