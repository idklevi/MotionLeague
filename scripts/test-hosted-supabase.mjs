import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {loadEnv} from 'vite';
import {createClient} from '@supabase/supabase-js';

const cfg = loadEnv('deployment', process.cwd(), 'VITE_');
const url = new URL(cfg.VITE_SUPABASE_URL);
assert.match(url.origin, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
const ref = url.hostname.split('.')[0];
const key = cfg.VITE_SUPABASE_PUBLISHABLE_KEY;
const sql = statement => execFileSync('npx', ['--yes', 'supabase@3.6.0', 'db', 'query',
  '--remote=' + ref, '--yes', '-o', 'json', statement], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});

const ids = [];
const clients = [];
const fixture = 'realtime_probe_' + randomUUID().replaceAll('-', '');
const storage = new Map();
const byBrowser = {getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k)};
function client(persist) {
  const instance = createClient(url.origin, key, {auth: {persistSession: !!persist, autoRefreshToken: false,
    detectSessionInUrl: false, ...(persist ? {storage: byBrowser} : {})}});
  clients.push(instance);
  return instance;
}
async function checked(request) {
  const {data, error} = await request;
  if (error) throw Error(error.message);
  return data;
}
async function denied(request, pattern) {
  const {error} = await request;
  assert.ok(error, 'Expected a request denial');
  if (pattern) assert.match(error.message, pattern);
}
async function signIn(c) {
  const {user} = await checked(c.auth.signInAnonymously());
  assert.equal(user.is_anonymous, true);
  assert.match(user.id, /^[0-9a-f-]{36}$/i);
  ids.push(user.id);
  await checked(c.rpc('set_player_name', {p_name: 'Temporary deploy check'}));
  return user.id;
}

try {
  const a = client(true), b = client(false), visitor = client(false);
  const [aid, bid] = await Promise.all([signIn(a), signIn(b)]);
  const reloaded = client(true);
  assert.equal((await checked(reloaded.auth.getSession())).session.user.id, aid);
  assert.equal((await checked(reloaded.from('player_profiles').select('player_id').single())).player_id, aid);
  assert.deepEqual(await checked(b.from('player_profiles').select('player_id').eq('player_id', aid)), []);
  await denied(visitor.rpc('set_player_name', {p_name: 'Unauthorized'}));
  await denied(a.from('competition_bests').insert({rules_id: 'obstacle-run-v1', display_name: 'Invalid', score: 1700}));
  const rules = ['fitness-squat-standard-45s-solo-v1', 'obstacle-run-v1'];
  assert.deepEqual(await checked(visitor.from('competition_rules').select('id').eq('enabled',true)), []);
  for (const category of rules) {
    await denied(a.rpc('start_solo', {p_rules: category, p_request: randomUUID()}), /category unavailable/);
    assert.deepEqual(await checked(visitor.rpc('get_leaderboard', {p_rules: category})), []);
  }
  await denied(b.rpc('claim_solo', {p_session: randomUUID(), p_event: randomUUID(), p_version: 1,
    p_kind: 'rep', p_objective: 1, p_start_ms: 0, p_end_ms: 1600}), /session unavailable/);
  console.log('Hosted PASS: anonymous Auth, reload persistence, owner-only profiles, RPC and direct-write denial, disabled categories and empty boards.');

  // Transaction-local score fixture. No enabled fixture or test score is ever committed.
  sql(`begin;
    select set_config('request.jwt.claim.sub', '${aid}', true);
    do \$probe\$
    declare sid uuid; eid uuid := gen_random_uuid(); rid uuid := gen_random_uuid(); points integer; accepted public.competition_results;
    begin
      insert into public.competition_rules(id,label,version,kind,duration_ms,max_claims,points,min_cycle_ms,max_cycle_ms,enabled)
        values ('${fixture}', 'Rollback-only deploy check', 1, 'rep', 45000, 30, 1, 1500, 15000, true);
      sid := (public.start_solo('${fixture}', rid)->>'session_id')::uuid;
      if (public.start_solo('${fixture}', rid)->>'session_id')::uuid <> sid then raise exception 'start retry diverged'; end if;
      update public.competition_sessions set start_at = clock_timestamp()-interval '1.6 seconds' where id = sid;
      points := public.claim_solo(sid,eid,1,'rep',1,0,1600);
      if points <> 1 or public.claim_solo(sid,eid,1,'rep',1,0,1600) <> 1 then raise exception 'invalid claim receipt'; end if;
      if (select count(*) from public.competition_events where session_id = sid) <> 1 then raise exception 'duplicate score recorded'; end if;
      update public.competition_sessions set end_at = clock_timestamp()-interval '1 millisecond' where id = sid;
      accepted := public.finish_solo(sid,1,10000,0,false,true);
      if accepted.state <> 'confirmed' or accepted.score <> 1 then raise exception 'finalization diverged'; end if;
      if (select count(*) from public.competition_results where session_id = sid) <> 1 then raise exception 'missing result'; end if;
    end \$probe\$;
    rollback;`);
  console.log('Hosted PASS: rollback-only start, score retry deduplication, finalization and stored result transaction.');

  // No fixture rows enter the public rankings. Only these two identities can read this temporary table.
  sql(`create table public.${fixture} (id integer primary key);
    alter table public.${fixture} enable row level security;
    revoke all on public.${fixture} from public, anon, authenticated;
    grant select on public.${fixture} to authenticated;
    create policy probe_clients on public.${fixture} for select to authenticated using (auth.uid() in ('${aid}', '${bid}'));
    alter publication supabase_realtime add table public.${fixture};`);
  await Promise.all([a, b].map(async c => c.realtime.setAuth((await checked(c.auth.getSession())).session.access_token)));
  const updates = clients.slice(0, 2).map((c, i) => {
    let deliver;
    const event = new Promise(resolve => {deliver = resolve;});
    const subscribed = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Realtime subscribe timed out')), 12000);
      c.channel(fixture + i).on('postgres_changes', {event: 'INSERT', schema: 'public', table: fixture}, deliver)
        .subscribe((status, error) => {
          if (error) console.log('Realtime channel:', status, error.message);
          if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
        });
    });
    return {event, subscribed};
  });
  await Promise.all(updates.map(update => update.subscribed));
  await delay(1500);
  sql(`insert into public.${fixture} (id) values (1);`);
  assert.deepEqual(await checked(a.from(fixture).select('id')), [{id: 1}]);
  let timer;
  try {
    const events = await Promise.race([
      Promise.all(updates.map(update => update.event)),
      new Promise((_, reject) => {timer = setTimeout(() => reject(Error('Hosted Realtime delivery timed out')), 15000);}),
    ]);
    assert.deepEqual(events.map(event => event.new.id), [1, 1]);
  } finally { clearTimeout(timer); }
  console.log('Hosted PASS: one isolated RLS-protected change received by two authenticated Realtime clients.');
} finally {
  await Promise.all(clients.map(c => c.removeAllChannels()));
  clients.forEach(c => c.realtime.disconnect());
  sql(`drop table if exists public.${fixture};` + (ids.length ? ' delete from auth.users where id in (' + ids.map(id => "'" + id + "'").join(',') + ');' : ''));
  console.log('Hosted fixture table and temporary identities removed.');
}
