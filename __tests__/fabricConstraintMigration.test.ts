import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { FABRIC_OPTIONS } from '../constants/fabricOptions';
import {
  ALL_FITS, ALL_PATTERNS, ALL_PATTERN_SCALES, type Fabric,
} from '../constants/types';
import { ORIGINAL_FABRICS } from '../shared/garmentVocabulary';

const migrationDirectory = resolve('supabase/migrations');
const baseMigrationPath = join(migrationDirectory, '20260929000000_wardrobe_garment_metadata.sql');
const expansionMigrationPath = join(migrationDirectory, '20261129190000_expand_wardrobe_fabric_check.sql');
const rollbackPath = resolve('supabase/rollbacks/20261129_rollback_wardrobe_fabric_check.sql');
const baseMigration = readFileSync(baseMigrationPath, 'utf8');
const expansionMigration = readFileSync(expansionMigrationPath, 'utf8');
const rollbackSql = readFileSync(rollbackPath, 'utf8');

function valuesFromConstraint(source: string, name: string, column: string): string[] | null {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedColumn = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(
    `CONSTRAINT\\s+${escapedName}\\s+CHECK\\s*\\(\\s*${escapedColumn}\\s+IN\\s*\\(([\\s\\S]*?)\\)\\s*\\)`,
  ));
  if (!match) return null;
  const values = [...match[1].matchAll(/'((?:''|[^'])*)'/g)].map((entry) => entry[1].replaceAll("''", "'"));
  assert.equal(match[1].replace(/'((?:''|[^'])*)'/g, '').replace(/[\s,]/g, ''), '',
    `${name} must contain only quoted SQL values`);
  return values;
}

function latestMigrationValues(name: string, column: string): string[] {
  let found: string[] | null = null;
  for (const filename of readdirSync(migrationDirectory).filter(file => file.endsWith('.sql')).sort()) {
    const source = readFileSync(join(migrationDirectory, filename), 'utf8');
    found = valuesFromConstraint(source, name, column) ?? found;
  }
  assert.ok(found, `A migration must define ${name}`);
  return found;
}

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

type SameMembers<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
const fabricTypeMatchesOptions: SameMembers<Fabric, (typeof FABRIC_OPTIONS)[number]> = true;
void fabricTypeMatchesOptions;

assert.deepEqual(
  [...valuesFromConstraint(baseMigration, 'wardrobe_items_fabric_check', 'fabric')!].sort(),
  [...ORIGINAL_FABRICS].sort(),
);
assert.deepEqual(
  latestMigrationValues('wardrobe_items_fabric_check', 'fabric'),
  FABRIC_OPTIONS,
  'Every offered fabric must be allowed by the latest database constraint migration',
);
assert.deepEqual(latestMigrationValues('wardrobe_items_fit_check', 'fit'), ALL_FITS);
assert.deepEqual(latestMigrationValues('wardrobe_items_pattern_check', 'pattern'), ALL_PATTERNS);
assert.deepEqual(latestMigrationValues('wardrobe_items_pattern_scale_check', 'pattern_scale'), ALL_PATTERN_SCALES);

const oldFabrics = valuesFromConstraint(baseMigration, 'wardrobe_items_fabric_check', 'fabric')!;
const expandedFabrics = valuesFromConstraint(expansionMigration, 'wardrobe_items_fabric_check', 'fabric')!;
const restoredFabrics = valuesFromConstraint(rollbackSql, 'wardrobe_items_fabric_check', 'fabric')!;
const addedFabrics = expandedFabrics.filter(value => !oldFabrics.includes(value));
// This historical R-51 migration stays a 32-value contract; R-54 separately tests 34.
assert.equal(expandedFabrics.length, 32);
assert.ok(expandedFabrics.every(value => (FABRIC_OPTIONS as readonly string[]).includes(value)));
assert.deepEqual([...restoredFabrics].sort(), [...oldFabrics].sort());
assert.equal(addedFabrics.length, 15);

const directory = mkdtempSync(join(tmpdir(), 'amodka-fabric-check-'));
let started = false;

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return new Promise((resolvePort, reject) =>
    server.close(error => error ? reject(error) : resolvePort(address.port)));
}

async function main(): Promise<void> {
  const port = await freePort();
  execFileSync('initdb', ['-D', directory, '--auth=trust', '--no-sync'], { stdio: 'pipe' });
  execFileSync('pg_ctl', [
    '-D', directory, '-o', `-k ${directory} -p ${port} -c listen_addresses=''`,
    '-l', join(directory, 'server.log'), '-w', 'start',
  ], { stdio: 'pipe' });
  started = true;

  const client = new Client({
    host: directory, port, user: userInfo().username, database: 'postgres',
  });
  await client.connect();
  try {
    await client.query(`CREATE TABLE public.wardrobe_items (
      fabric text CONSTRAINT wardrobe_items_fabric_check
      CHECK (fabric IN (${oldFabrics.map(sqlLiteral).join(', ')}))
    )`);
    await client.query(expansionMigration);
    await client.query('INSERT INTO public.wardrobe_items(fabric) VALUES (NULL)');
    await client.query('DELETE FROM public.wardrobe_items');

    await client.query('BEGIN');
    for (const fabric of addedFabrics) {
      await client.query('INSERT INTO public.wardrobe_items(fabric) VALUES ($1)', [fabric]);
    }
    await client.query('ROLLBACK');
    assert.equal((await client.query('SELECT count(*)::int AS count FROM public.wardrobe_items')).rows[0].count, 0,
      'The new-fabric acceptance probe must leave no rows');

    await client.query(rollbackSql);
    await client.query(`INSERT INTO public.wardrobe_items(fabric)
      SELECT unnest($1::text[])`, [oldFabrics]);
    await client.query('INSERT INTO public.wardrobe_items(fabric) VALUES (NULL)');
    for (const fabric of addedFabrics) {
      await assert.rejects(
        client.query('INSERT INTO public.wardrobe_items(fabric) VALUES ($1)', [fabric]),
        (error: { code?: string }) => error.code === '23514',
        `The restored constraint must reject ${fabric}`,
      );
    }
    console.log(`fabricConstraintMigration: ${expandedFabrics.length} R-51 fabrics accepted; rollback rejects all ${addedFabrics.length} additions and preserves NULL`);
  } finally {
    await client.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  try {
    if (started) execFileSync('pg_ctl', ['-D', directory, '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
