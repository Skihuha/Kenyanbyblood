import { asSystem } from './db.js';
import { env } from './env.js';
import { hashPassword } from './crypto.js';
/** Creates the very first administrator from the host's settings. Does nothing once any administrator exists. */
export async function firstAdmin() {
  if (!env.adminEmail || env.adminPassword.length < 12) return;
  const hash = await hashPassword(env.adminPassword);
  await asSystem(async (tx) => { if ((await tx`select 1 from bms.users where role='KBBF_ADMIN'`).length) return; const [u] = await tx`insert into bms.users(role,full_name,email,mfa_required) values ('KBBF_ADMIN','KBBF Administrator',${env.adminEmail.toLowerCase()},true) returning user_id`; await tx`insert into bms.user_credentials(user_id,password_hash,password_changed_at) values (${u!.user_id},${hash},now())`; console.log('first administrator created'); });
}
