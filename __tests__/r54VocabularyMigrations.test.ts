import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { FABRIC_OPTIONS, PICKER_COLOURS, R55_PENDING_COLOURS } from '../shared/garmentVocabulary';

// A private, disposable PostgreSQL cluster: never use DATABASE_URL or the production database.
const root = mkdtempSync(join(tmpdir(), 'r54-vocabulary-'));
const data = join(root, 'data');
const port = '55454';
const forwardPrint = 'supabase/migrations/20261203120000_expand_print_colours_validator.sql';
const rollbackPrint = 'supabase/rollback/20261203120000_expand_print_colours_validator.rollback.sql';
const forwardFabric = 'supabase/migrations/20261203120100_expand_wardrobe_fabric_check.sql';
const rollbackFabric = 'supabase/rollback/20261203120100_expand_wardrobe_fabric_check.rollback.sql';
const literal = (s: string) => `'${s.replaceAll("'", "''")}'`;
function command(bin: string, args: string[]) {
  const result = spawnSync(bin, args, { encoding: 'utf8', timeout: 30_000 });
  assert.equal(result.status, 0, `${bin} failed: ${result.stderr || result.error}`);
}
function sql(text: string, succeeds = true) {
  const result = spawnSync('psql', ['-X', '-h', root, '-p', port, '-U', 'r54test', '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '-q'], { input: text, encoding: 'utf8', timeout: 30_000 });
  if (succeeds) assert.equal(result.status, 0, result.stderr || String(result.error));
  else {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Cannot roll back/);
  }
}
function rejectInsert(statement: string) {
  return `DO $$ BEGIN
    BEGIN ${statement}; RAISE EXCEPTION 'unexpected acceptance';
    EXCEPTION WHEN check_violation THEN NULL; END;
  END $$;`;
}
function assertValidator(colour: string, accepted: boolean) {
  return `DO $$ BEGIN
    IF public.valid_wardrobe_recommendation_semantics(
      jsonb_build_object('printColors', jsonb_build_array(${literal(colour)}))
    ) IS DISTINCT FROM ${accepted} THEN RAISE EXCEPTION 'wrong print-colour acceptance'; END IF;
  END $$;`;
}
try {
  command('initdb', ['-D', data, '-U', 'r54test', '--auth=trust', '--no-locale', '-E', 'UTF8']);
  // Log redirection prevents a daemon from holding captured child-process pipes open.
  command('pg_ctl', ['-D', data, '-l', join(root, 'postgres.log'), '-o',
    `-k ${root} -p ${port} -c listen_addresses=''`, '-w', 'start']);
  sql(`CREATE TABLE public.check_look_feedback (id integer);
    CREATE TABLE public.wardrobe_items (fabric text, recommendation_semantics jsonb,
      CONSTRAINT wardrobe_items_fabric_check CHECK (fabric IN ('cotton')));`);
  sql(readFileSync('supabase/migrations/20261121120000_print_colours_semantics.sql', 'utf8'));
  sql(readFileSync('supabase/migrations/20261129190000_expand_wardrobe_fabric_check.sql', 'utf8'));
  sql(`ALTER TABLE public.wardrobe_items ADD CONSTRAINT semantics_check
    CHECK (public.valid_wardrobe_recommendation_semantics(recommendation_semantics));`);
  for (const fabric of ['viscose', 'canvas']) sql(rejectInsert(
    `INSERT INTO public.wardrobe_items(fabric) VALUES (${literal(fabric)})`));
  for (const colour of R55_PENDING_COLOURS) sql(assertValidator(colour, false));

  sql(readFileSync(forwardPrint, 'utf8'));
  sql(readFileSync(forwardFabric, 'utf8'));
  // Exercise every current value, including NULL, in a transaction that leaves no rows.
  sql(`BEGIN;
    ${FABRIC_OPTIONS.map(value => `INSERT INTO public.wardrobe_items(fabric) VALUES (${literal(value)});`).join('\n')}
    INSERT INTO public.wardrobe_items(fabric, recommendation_semantics) VALUES (NULL, NULL);
    ${PICKER_COLOURS.map(value => `INSERT INTO public.wardrobe_items(recommendation_semantics)
      VALUES (jsonb_build_object('printColors', jsonb_build_array(${literal(value)})));`).join('\n')}
    ROLLBACK;`);
  sql(rejectInsert("INSERT INTO public.wardrobe_items(fabric) VALUES ('metallic')"));
  for (const semantics of [
    { printColors: ['neon'] }, { printColors: ['ivory', 'ivory'] },
    { printColors: ['ivory', 'stone', 'tan', 'wine'] }, { printColors: 'ivory' },
  ]) sql(rejectInsert(`INSERT INTO public.wardrobe_items(recommendation_semantics)
    VALUES (${literal(JSON.stringify(semantics))}::jsonb)`));

  sql(`INSERT INTO public.wardrobe_items VALUES ('canvas', '{"printColors":["ivory"]}');`);
  sql(readFileSync(rollbackFabric, 'utf8'), false);
  sql(readFileSync(rollbackPrint, 'utf8'), false);
  // Failed rollbacks must leave the wider definitions intact.
  sql(`INSERT INTO public.wardrobe_items VALUES ('viscose', '{"printColors":["wine"]}'); DELETE FROM public.wardrobe_items;`);
  sql(readFileSync(rollbackPrint, 'utf8'));
  sql(readFileSync(rollbackFabric, 'utf8'));
  for (const fabric of ['viscose', 'canvas']) sql(rejectInsert(
    `INSERT INTO public.wardrobe_items(fabric) VALUES (${literal(fabric)})`));
  for (const colour of R55_PENDING_COLOURS) sql(assertValidator(colour, false));
  sql("INSERT INTO public.wardrobe_items VALUES ('cotton', '{\"printColors\":[\"black\"]}'), (NULL, NULL);");
  console.log('R-54 disposable PostgreSQL: forward acceptance, old rejection, NULL and safe rollbacks passed.');
} finally {
  spawnSync('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop'], { encoding: 'utf8', timeout: 30_000 });
  rmSync(root, { recursive: true, force: true });
}
