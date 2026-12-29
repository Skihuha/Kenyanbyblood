const e = process.env;
const need = (k: string, dev: string) => {
  const v = e[k]; if (v) return v;
  if (e.NODE_ENV === 'production') throw new Error(`Missing setting ${k}. See .env.example.`);
  return dev;
};
export const env = {
  prod: e.NODE_ENV === 'production',
  port: Number(e.PORT ?? 8080),
  databaseUrl: need('DATABASE_URL', 'postgres://postgres:dev@localhost:5433/kbbf_dev'),
  /** Test systems show phone codes on screen because no SMS provider is connected, and carry a banner. Never use with real donors. */
  testSystem: e.TEST_SYSTEM === '1' || e.NODE_ENV !== 'production',
  publicUrl: (e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || 'http://localhost:8080').replace(/\/$/, ''),
  /** The folder the system lives in when it shares an address with the website: PUBLIC_URL https://…/bms gives /bms. Empty when it has an address of its own. */
  basePath: new URL(e.PUBLIC_URL || 'http://x').pathname.replace(/\/+$/, ''),
  /** The foundation's website. When set, Home, About us and Contact open there, so visitors see one site. */
  mainSite: /^https:\/\/[a-z0-9.-]+$/i.test((e.MAIN_SITE ?? '').replace(/\/$/, '')) ? e.MAIN_SITE!.replace(/\/$/, '') : '',
  sessionPepper: need('SESSION_PEPPER', 'dev-pepper'),
  idHashKey: need('ID_HASH_KEY', 'dev-hash-key'),
  /** "1:base64key,2:base64key"; the last one encrypts, all of them decrypt. */
  idKeys: need('ID_ENCRYPTION_KEYS', '1:' + Buffer.alloc(32, 7).toString('base64')),
  inlineWorker: e.INLINE_WORKER !== '0',
  smsProvider: e.SMS_PROVIDER ?? 'capture',
  atUser: e.SMS_AT_USERNAME ?? '', atKey: e.SMS_AT_API_KEY ?? '', atSender: e.SMS_AT_SENDER_ID ?? '',
  emailProvider: e.EMAIL_PROVIDER ?? 'capture', resendKey: e.EMAIL_RESEND_API_KEY ?? '', emailFrom: e.EMAIL_FROM ?? '',
  /** A second step by email needs an email service that really sends. */
  emailCodes: e.EMAIL_CODES === '1' || (e.EMAIL_PROVIDER ?? 'capture') !== 'capture',
  googleId: e.GOOGLE_CLIENT_ID ?? '', googleSecret: e.GOOGLE_CLIENT_SECRET ?? '',
  googleAuthUrl: (e.NODE_ENV !== 'production' && e.GOOGLE_AUTH_URL) || 'https://accounts.google.com/o/oauth2/v2/auth',
  googleTokenUrl: (e.NODE_ENV !== 'production' && e.GOOGLE_TOKEN_URL) || 'https://oauth2.googleapis.com/token',
  adminEmail: e.FIRST_ADMIN_EMAIL ?? '', adminPassword: e.FIRST_ADMIN_PASSWORD ?? '',
  checkLeaks: e.CHECK_LEAKED_PASSWORDS !== '0' && e.NODE_ENV === 'production',
};
