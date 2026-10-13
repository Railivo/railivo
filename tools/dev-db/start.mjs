// Local development PostgreSQL. Runs from the project folder, no install needed.
// Data lives in .data/postgres at the repo root. Stop it with Ctrl+C.
// Never used for staging or production; those use a managed PostgreSQL.
import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const PORT = 54329;
const USER = 'railivo';
const PASSWORD = 'railivo';
const DATABASES = ['railivo', 'railivo_test'];

const alreadyRunning = await new Promise((resolve) => {
  const socket = connect(PORT, '127.0.0.1');
  socket.once('connect', () => {
    socket.end();
    resolve(true);
  });
  socket.once('error', () => resolve(false));
});
if (alreadyRunning) {
  console.log(`Local PostgreSQL is already running on localhost:${PORT}`);
  process.exit(0);
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const databaseDir = join(repoRoot, '.data', 'postgres');

const pg = new EmbeddedPostgres({
  databaseDir,
  user: USER,
  password: PASSWORD,
  port: PORT,
  persistent: true,
  onLog: () => {},
});

if (!existsSync(join(databaseDir, 'PG_VERSION'))) {
  console.log('Creating local database cluster in .data/postgres ...');
  await pg.initialise();
}

await pg.start();

for (const name of DATABASES) {
  try {
    await pg.createDatabase(name);
    console.log(`Created database "${name}"`);
  } catch {
    // Already exists.
  }
}

console.log(`Local PostgreSQL running on localhost:${PORT} (databases: ${DATABASES.join(', ')})`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log('Stopping local PostgreSQL ...');
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
