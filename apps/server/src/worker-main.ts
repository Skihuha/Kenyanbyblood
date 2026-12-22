import { startWorker } from './worker.js';
import { sql } from './db.js';
const stop = startWorker(); for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, async () => { stop(); await sql.end({ timeout: 10 }); process.exit(0); });
