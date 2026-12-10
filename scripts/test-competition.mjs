import assert from 'node:assert/strict';
import {admin, hosted, key, url} from './duel-test-target.mjs';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';

const category = 'test-squat-' + randomUUID();
const locked = 'fitness-squat-standard-45s-solo-v1';
const arcade = 'obstacle-run-v1';
const slotFixture = 'test-arcade-' + randomUUID();
const clients = [];
const createdUsers = [];

function client(storage) {
  const c = createClient(url, key, {auth: {autoRefreshToken: false, detectSessionInUrl: false,
    persistSession: !!storage, storage}});
  clients.push(c);
  return c;
}
async function checked(request) {
  const {data, error} = await request;
  if (error) throw Error(error.message);
  return data;
}
async function rejected(request, pattern) {
  const {error} = await request;
  assert.ok(error, 'Request should be rejected');
  if (pattern) assert.match(error.message, pattern);
}
async function identity(c, name) {
  const {user,session} = await checked(c.auth.signInAnonymously());
  createdUsers.push(user.id);
  await c.realtime.setAuth(session.access_token);
  const publicId = await checked(c.rpc('set_player_name', {p_name: name}));
  assert.notEqual(publicId, user.id);
  return {id: user.id, publicId};
}
function begin(c, id = randomUUID(), rules = category) {
  return checked(c.rpc('start_solo', {p_rules: rules, p_request: id}));
}
function finish(c, s, claims, options = {}) {
  return checked(c.rpc('finish_solo', {p_session: s.session_id, p_claims: claims, p_coverage: 10000,
    p_max_gap: 100, p_cancel: false, p_complete: true, ...options}).single());
}
function event(s, objective = 1, start = 0, end = 1500) {
  return {p_session: s.session_id, p_event: randomUUID(), p_version: 1, p_kind: 'rep',
    p_objective: objective, p_start_ms: start, p_end_ms: end};
}
const board = c => checked(c.rpc('get_leaderboard', {p_rules: category, p_limit: 20}));
async function at(s, offset) {
  await wait(Math.max(0, Date.parse(s.start_at) + offset - Date.now()));
}

try {
  admin("insert into public.competition_rules (id,label,version,kind,duration_ms,max_claims,points,min_cycle_ms,max_cycle_ms,enabled) values ('" +
    category + "','Synthetic rep test fixture',1,'rep',6500,4,1,1500,6500,true);");
  admin("insert into public.competition_rules (id,label,version,kind,duration_ms,max_claims,points,enabled) values ('" +
    slotFixture + "','Synthetic slot test fixture',1,'slot',3500,1,100,true); insert into public.challenge_slots values ('" +
    slotFixture + "',0,200,1700);");
  const slotSchedule = admin("select slot_id || ':' || cue_ms || ':' || impact_ms from public.challenge_slots where rules_id = 'obstacle-run-v1' order by slot_id;");
  assert.equal((slotSchedule.toString().match(/\d+:\d+:\d+/g) ?? []).join(','), Array.from({length: 17},
    (_, i) => i + ':' + (1500 + 2500*i) + ':' + (3000 + 2500*i)).join(','));
  const rapidSchedule = admin("select slot_id || ':' || cue_ms || ':' || impact_ms from public.challenge_slots where rules_id = 'rapid-dodge-v1' order by slot_id;");
  assert.equal((rapidSchedule.toString().match(/\d+:\d+:\d+/g) ?? []).join(','), Array.from({length: 9},
    (_, i) => i + ':' + (1500 + 3000*i) + ':' + (3000 + 3000*i)).join(','));
  const storage = {
    values: new Map(),
    getItem(k) { return this.values.get(k) ?? null; },
    setItem(k, v) { this.values.set(k, v); },
    removeItem(k) { this.values.delete(k); },
  };
  const a = client(storage), b = client(), visitor = client();
  const [alice, bob] = await Promise.all([identity(a, 'Local test A'), identity(b, 'Local test B')]);
  assert.notEqual(alice.id, bob.id);
  const reload = client(storage);
  assert.equal((await checked(reload.auth.getSession())).session.user.id, alice.id);
  assert.deepEqual(await board(visitor), []);
  await rejected(visitor.rpc('set_player_name', {p_name: 'Signed out'}), /permission/i);
  await rejected(a.rpc('set_player_name', {p_name: 'x'}), /invalid display name/);
  await rejected(a.rpc('start_solo', {p_request: randomUUID(), p_rules: locked}), /category unavailable/);
  assert.deepEqual(await checked(visitor.from('competition_rules').select('id').eq('id', locked)), []);
  await rejected(a.rpc('start_solo', {p_request: randomUUID(), p_rules: arcade}), /category unavailable/);
  assert.deepEqual(await checked(visitor.from('challenge_slots').select('slot_id').eq('rules_id', arcade)), []);
  for (const rules of ['jumping-jacks-v1','rapid-dodge-v1']) {
    if (hosted) {
      await rejected(a.rpc('start_solo', {p_request: randomUUID(), p_rules: rules}), /category unavailable/);
      assert.deepEqual(await checked(visitor.rpc('get_leaderboard',{p_rules:rules})), []);
    }
  }
  console.log('PASS anonymous identities, persistence, profile validation, public empty board, production category disabled');

  let received;
  const realtime = new Promise(resolve => { received = resolve; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Realtime subscribe timed out')), 10000);
    b.channel(category).on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'competition_bests',
      filter: 'rules_id=eq.' + category}, message => {
      if (message.new.public_id === alice.publicId) received(message.new);
    }).subscribe(status => {
      if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
    });
  });
  const token = randomUUID();
  const [sa, sb] = await Promise.all([begin(a, token), begin(b)]);
  assert.equal((await begin(a, token)).session_id, sa.session_id);
  await rejected(a.rpc('start_solo', {p_request: token, p_rules: locked}), /payload changed/);
  await rejected(a.rpc('start_solo', {p_request: randomUUID(), p_rules: category}), /unique|duplicate/i);
  assert.deepEqual(await checked(b.from('competition_sessions').select('id').eq('id', sa.session_id)), []);
  assert.deepEqual(await checked(b.from('player_profiles').select('player_id').eq('player_id', alice.id)), []);
  const first = event(sa);
  await rejected(b.rpc('claim_solo', first), /session unavailable/);
  await rejected(a.rpc('claim_solo', first), /receipt window/);
  await rejected(a.rpc('claim_solo', {...first, p_kind: 'slot'}), /wrong rules/);
  await rejected(a.rpc('claim_solo', {...first, p_end_ms: 7000}), /outside active round/);
  await rejected(a.rpc('claim_solo', {...first, p_end_ms: 1499}), /invalid repetition/);
  await rejected(a.from('competition_bests').insert({rules_id: category, public_id: alice.publicId,
    display_name: 'Local test A', score: 9999, achieved_at: new Date().toISOString()}), /permission/i);
  await rejected(a.rpc('finish_solo', {p_session: sa.session_id, p_claims: 0, p_coverage: 10000,
    p_max_gap: 0, p_cancel: false, p_complete: true}), /still running/);
  await at(sa, 1530);
  assert.deepEqual(await Promise.all([checked(a.rpc('claim_solo', first)), checked(a.rpc('claim_solo', first)),
    checked(b.rpc('claim_solo', event(sb)))]), [1, 1, 1]);
  await rejected(a.rpc('claim_solo', {...first, p_end_ms: 1550}), /payload changed/);
  await rejected(a.rpc('claim_solo', event(sa)), /invalid repetition/);
  await at(sa, 2600);
  await rejected(a.rpc('claim_solo', event(sa, 2, 1500, 3000)), /receipt window/);
  await at(sa, 6520);
  await rejected(a.rpc('claim_solo', event(sa, 2, 1500, 3000)), /receipt window/);
  await rejected(b.rpc('finish_solo', {p_session: sa.session_id, p_claims: 1, p_coverage: 10000, p_max_gap: 10,
    p_cancel: false, p_complete: true}), /session unavailable/);
  const [one, retry] = await Promise.all([finish(a, sa, 1), finish(a, sa, 1)]);
  assert.deepEqual(retry, one);
  assert.equal(one.state, 'confirmed');
  assert.equal(one.score, 1);
  const observed = await Promise.race([realtime, wait(5000).then(() => { throw Error('Cross-client change not delivered'); })]);
  assert.equal(observed.score, 1);
  assert.equal((await board(b))[0].public_id, alice.publicId);
  console.log('PASS owner isolation, score bounds/timing, duplicate and altered claims, concurrent finalization, Realtime across clients');
  await at(sb, 6520);
  const two = await finish(b, sb, 1);
  assert.equal(two.state, 'confirmed');
  assert.deepEqual((await board(visitor)).map(r => [r.position, r.score]), [[1, 1], [1, 1]]);
  const stored = await checked(reload.from('competition_results').select('score,state').eq('session_id', sa.session_id).single());
  assert.deepEqual(stored, {score: 1, state: 'confirmed'});
  assert.deepEqual(await checked(b.from('competition_results').select('score').eq('session_id', sa.session_id)), []);
  const [lower, aborted] = await Promise.all([begin(a), begin(b)]);
  assert.equal((await finish(b, aborted, 0, {p_cancel: true})).state, 'cancelled');
  const unranked = await begin(b);
  await at(lower, 6520);
  assert.equal((await finish(a, lower, 0)).score, 0);
  await at(unranked, 6520);
  assert.equal((await finish(b, unranked, 0, {p_coverage: 9000})).state, 'unranked');
  assert.deepEqual((await board(visitor)).map(r => [r.position, r.score]), [[1, 1], [1, 1]]);
  console.log('PASS results persist after reload, ties, lower score preserves best, cancellation and insufficient coverage stay unranked');
  const slots = await begin(a, randomUUID(), slotFixture);
  const claim = {...event(slots, 0, 400, 1700), p_kind: 'slot'};
  await rejected(a.rpc('claim_solo', {...claim, p_objective: 1}), /invalid slot/);
  await rejected(a.rpc('claim_solo', {...claim, p_start_ms: 199}), /invalid slot/);
  await rejected(a.rpc('claim_solo', {...claim, p_end_ms: 1699}), /invalid slot/);
  await rejected(a.rpc('claim_solo', claim), /receipt window/);
  await at(slots, 1730);
  assert.deepEqual(await Promise.all([checked(a.rpc('claim_solo', claim)), checked(a.rpc('claim_solo', claim))]), [100, 100]);
  await rejected(a.rpc('claim_solo', {...claim, p_event: randomUUID()}), /duplicate|unique/i);
  await at(slots, 3520);
  const arcadeResult = await finish(a, slots, 1);
  assert.equal(arcadeResult.score, 100);
  assert.equal((await checked(visitor.rpc('get_leaderboard', {p_rules: slotFixture})))[0].score, 100);
  assert.equal((await board(visitor))[0].score, 1);
  assert.deepEqual(await checked(visitor.rpc('get_leaderboard', {p_rules: arcade})), []);
  console.log('PASS disabled production arcade, exact SQL cue windows, slot receipt timing, duplicate prevention and separate leaderboard');
} finally {
  await Promise.all(clients.map(c => c.removeAllChannels()));
  if (createdUsers.length) admin("delete from auth.users where id in (" + createdUsers.map(id => "'" + id + "'").join(',') + ");");
  admin("delete from public.challenge_slots where rules_id = '" + slotFixture + "';");
  admin("delete from public.competition_rules where id in ('" + category + "','" + slotFixture + "');");
}
