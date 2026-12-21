// Prueba opcional sobre un clúster local desechable con roles Supabase.
// NODE_PATH debe incluir pg. Usar PGUSER, PGPORT y PGPASSWORD de pruebas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const { Client } = createRequire(import.meta.url)('pg');
const sql = (name) => readFileSync(new URL('../supabase/' + name + '.sql', import.meta.url), 'utf8');
const database = 'gym_tmp_' + crypto.randomUUID().replaceAll('-', '');
const connect = async (name) => {
  const client = new Client({ host: '127.0.0.1', database: name, statement_timeout: 5000 });
  await client.connect();
  return client;
};
test('PostgreSQL · cierre V2', async (t) => {
  const admin = await connect('postgres');

  await admin.query('create database ' + database);

  const a = await connect(database),
    b = await connect(database);
  t.after(async () => {
    await Promise.all([a.end(), b.end()]);
    try {
      await admin.query('drop database ' + database);
    } finally {
      await admin.end();
    }
  });
  await a.query(sql('schema'));
  // Comprobar el esquema tras aplicar la migración idempotente.
  await a.query(sql('watch_v2_block1'));
  await a.query(sql('watch_v2_block1'));
  await a.query(sql('watch_limit'));
  await a.query(sql('watch_limit'));
  await t.test('ocho tablas presentes, privadas y con RLS', async () => {
    const [tables] = await a.query(sql('verify'));
    assert.equal(tables.rows.length, 8);
    for (const row of tables.rows) assert.ok(row.presente && row.rls && row.privada, row.tabla);
  });
  await a.query(`insert into plans(id,title,weeks_total,plan_obj) values('p','Prueba',8,'{}');
    insert into users(id,name,sex,pass_hash,weight_kg,state_obj)
    values('u','Prueba','M','test',70,'{"active_plan_id":"p","revision":"v1"}');`);
  await a.query('set role service_role');
  await b.query('set role service_role');
  await t.test('solo cinco dispositivos activos incluso con altas simultáneas', async () => {
    const register = client => client.query(
      "insert into user_watch_tokens(user_id,token_hash,watch_type) values ('u',$1,'other')",
      [crypto.randomUUID().replaceAll('-', '').repeat(2)]);
    for (let i=0;i<4;i++) await register(a);
    const both = await Promise.allSettled([register(a), register(b)]);
    assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
    assert.match(both.find(r=>r.status==='rejected').reason.message,/watch_limit/);
    await a.query("update user_watch_tokens set revoked_at=now() where user_id='u'");
    await register(b);
  });
  const insert = async (client, date, day, obj = {}) =>
    (
      await client.query(
        "insert into logs(user_id,plan_id,session_date,day_key,week_num,log_obj) values('u','p',$1,$2,1,$3) returning id",
        [date, day, obj],
      )
    ).rows[0].id;
  const date = '2026-12-21',
    day = 'lun_am';
  const id = await insert(a, date, day, { revision: 'v2' });
  const make = (receipt) => ({
    id,
    user_id: 'u',
    plan_id: 'p',
    session_date: date,
    day_key: day,
    week_num: 1,
    status: 'solid',
    closed_at: '2026-12-21T14:00:00Z',
    log_obj: { sets: [{ ex_id: 'press' }], revision: 'v2', receipt },
  });
  const close = async (client, log, revision = 'v1', override = null) =>
    (
      await client.query('select public.gym_close_v2($1,$2,$3,null,$4) as outcome', [
        log,
        revision,
        { receipts: [log.log_obj.receipt], e1rm_map: { press: { updated: log.session_date } } },
        override,
      ])
    ).rows[0].outcome;
  const state = async () => (await a.query("select state_obj from users where id='u'")).rows[0].state_obj;
  await t.test('roles del navegador sin acceso a las tablas ni al cierre', async () => {
    const r = await a.query(`select bool_and(relrowsecurity
      and not has_table_privilege('anon',oid,'SELECT')
      and not has_table_privilege('authenticated',oid,'INSERT')) as restricted, count(*)::int as n
      from pg_class where relname in ('user_watch_tokens','watch_events','external_activities')`);
    assert.deepEqual(r.rows[0], { restricted: true, n: 3 });
    for (const role of ['anon', 'authenticated'])
      assert.equal(
        (
          await a.query(
            "select has_function_privilege($1,'public.gym_close_v2(jsonb,text,jsonb,timestamptz,jsonb)','execute') as allowed",
            [role],
          )
        ).rows[0].allowed,
        false,
      );
  });
  await t.test('la revisión de la serie impide guardar una versión vieja', async () => {
    const log = make('stale');
    log.log_obj.revision = 'old';
    assert.equal(await close(a, log), 'conflict');
  });
  await t.test('un fallo al escribir ajustes revierte memoria y cierre', async () => {
    await assert.rejects(close(a, make('rollback'), 'v1', { goal: 'invalid', overrides_obj: {} }), {
      code: '23514',
    });
    assert.equal((await state()).revision, 'v1');
    assert.equal((await a.query('select closed_at from logs where id=$1', [id])).rows[0].closed_at, null);
  });
  await t.test('dos clientes cierran a la vez y solo uno aprende, reintento sin efecto', async () => {
    const first = make('first'),
      second = make('second');
    await a.query('begin');
    try {
      assert.equal(await close(a, first), 'applied');
      const other = close(b, second);
      await a.query('commit');
      assert.equal(await other, 'conflict');
    } finally {
      if (a.getTransactionStatus?.() === 'T') await a.query('rollback');
    }
    const before = await state();
    assert.deepEqual(before.receipts, ['first']);
    assert.equal(await close(b, first), 'replay');
    assert.deepEqual(await state(), before);
  });
  await t.test('un cierre antiguo no cambia la memoria ni los ajustes del último', async () => {
    const before = await state(),
      old = make('previous');
    old.session_date = '2026-12-14';
    old.id = await insert(a, old.session_date, day, { revision: 'v2' });
    assert.equal(await close(a, old, before.revision, { goal: 'cut', overrides_obj: {} }), 'history');
    assert.deepEqual(await state(), before);
    assert.equal((await a.query('select * from user_plan_overrides')).rowCount, 0);
    assert.equal(
      (await a.query('select log_obj from logs where id=$1', [old.id])).rows[0].log_obj.history_only,
      true,
    );
  });
  await t.test(
    'dos turnos del mismo día se guardan y un pendiente anterior conserva la memoria PM',
    async () => {
      const before = await state();
      const pm = make('pm');
      pm.day_key = 'lun_pm';
      pm.id = await insert(a, date, pm.day_key, { revision: 'v2' });
      pm.closed_at = '2026-12-21T21:00:00Z';
      assert.equal(await close(b, pm, before.revision), 'applied');
      const current = await state();
      const late = make('midday');
      late.day_key = 'midday';
      late.closed_at = '2026-12-21T16:00:00Z';
      late.id = await insert(a, date, late.day_key, {
        revision: 'v2',
        pending_close: true,
        receipt: 'midday',
      });
      await a.query('update logs set closed_at=$1 where id=$2', [late.closed_at, late.id]);
      assert.equal(await close(a, late, current.revision), 'history');
      assert.deepEqual(await state(), current);
    },
  );
  await t.test('un cambio de ajustes concurrente frena la escritura', async () => {
    const before = await state();
    const draft = make('race');
    draft.day_key = 'otro';
    draft.id = await insert(a, date, draft.day_key, { revision: 'v2' });
    await b.query("insert into user_plan_overrides(user_id,plan_id) values('u','p')");
    assert.equal(await close(a, draft, before.revision), 'conflict');
    assert.deepEqual(await state(), before);
  });
  await t.test('dos importaciones FIT en turnos distintos conservan una sola actividad', async () => {
    const results = await Promise.allSettled([
      insert(a, date, 'am', { fit_activity: 'same' }),
      insert(b, date, 'pm', { fit_activity: 'same' }),
    ]);
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(results.find((x) => x.status === 'rejected').reason.code, '23505');
    assert.equal((await a.query("select * from logs where log_obj->>'fit_activity'='same'")).rowCount, 1);
  });
  await t.test('el identificador del evento es único dentro de la cuenta', async () => {
    const event = "insert into watch_events values('u','e','turn','confirm',repeat('a',64),'{}',now())";
    await a.query(event);
    await assert.rejects(b.query(event), { code: '23505' });
  });
});
