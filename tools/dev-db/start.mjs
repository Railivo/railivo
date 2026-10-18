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
  // UTF-8 regardless of the Windows locale, so names with ₹, → or Hindi text can be stored.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

// Set RECREATE_NON_UTF8_DEV=1 to also recreate the development database if it isn't UTF-8.
// This deletes its data; run `pnpm db:migrate` and `pnpm db:seed` afterwards.
const recreateDev = process.env.RECREATE_NON_UTF8_DEV === '1';

if (!existsSync(join(databaseDir, 'PG_VERSION'))) {
  console.log('Creating local database cluster in .data/postgres ...');
  await pg.initialise();
}

await pg.start();

const client = pg.getPgClient('postgres');
await client.connect();
try {
  for (const name of DATABASES) {
    const { rows } = await client.query(
      'SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = $1',
      [name],
    );
    const encoding = rows[0]?.encoding;
    if (encoding === 'UTF8') continue;

    const isTest = name.endsWith('_test');
    if (encoding && !isTest && !recreateDev) {
      console.warn(
        `WARNING: database "${name}" uses ${encoding}, not UTF-8, so text like "₹" or Hindi fails.\n` +
          '  To recreate it (deletes its data): set RECREATE_NON_UTF8_DEV=1, run pnpm db:start,\n' +
          '  then pnpm db:migrate and pnpm db:seed.',
      );
      continue;
    }
    if (encoding) {
      await client.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      console.log(`Dropped "${name}" (was ${encoding})`);
    }
    await client.query(
      `CREATE DATABASE "${name}" ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`,
    );
    console.log(`Created database "${name}" (UTF-8)`);
  }
} finally {
  await client.end();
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
