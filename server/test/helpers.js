import request from 'supertest';
import { createApp } from '../src/app.js';
export const app = createApp();
export const api = () => request(app);
export async function login(email, password) {
  const r = await request(app).post('/api/auth/login').send({ email, password });
  if (r.status !== 200) throw new Error(`login failed ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.accessToken;
}
export const bearer = (t) => ({ Authorization: `Bearer ${t}` });
export const CREDS = {
  super: ['superadmin@mafth.in', 'Super@12345'], admin: ['admin@mafth.in', 'Admin@12345'],
  vendor: ['vendor@mafth.in', 'Vendor@12345'], customer: ['kabir.mehta@mafth.in', 'Customer@12345'], customer2: ['isha@mafth.in', 'Customer@12345'],
};
export const tokenFor = (k) => login(...CREDS[k]);
