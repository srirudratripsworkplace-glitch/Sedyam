import 'dotenv/config';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const connection = process.env.DATABASE_URL;
if (!connection) throw new Error('DATABASE_URL is required.');
const url = new URL(connection);
const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
if (!database) throw new Error('DATABASE_URL does not include a database name.');
const folder = process.env.CATALOGUE_BACKUP_DIR || path.resolve('backups');
fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
const filename = path.join(folder, `mysql-before-catalogue-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
const args = ['--single-transaction', '--skip-lock-tables', '--routines', '--triggers', '--events', '--default-character-set=utf8mb4', '--host', url.hostname, '--port', url.port || '3306', '--user', decodeURIComponent(url.username), '--databases', database];
const child = spawn('mysqldump', args, { env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) }, stdio: ['ignore', 'pipe', 'ignore'] });
const output = fs.createWriteStream(filename, { mode: 0o600 });
child.stdout.pipe(output);
const status = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('close', code => code === 0 ? resolve(0) : reject(new Error(`mysqldump exited with status ${code}`)));
});
await new Promise((resolve, reject) => { output.once('error', reject); output.end(resolve); });
const stat = fs.statSync(filename);
if (!stat.size) { fs.unlinkSync(filename); throw new Error('Database backup is empty.'); }
console.log(`Database backup written: ${filename} (${stat.size} bytes).`);
