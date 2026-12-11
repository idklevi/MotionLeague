import assert from 'node:assert/strict';
import {admin, fixtureSession, hosted, key, url} from './duel-test-target.mjs';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';

const users = [];
const clients = [];
const rpcTimes = [];
function client() {
  const c = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  clients.push(c);
  return c;
}
async function value(request) {
  const {data,error} = await request;
  if (error) throw Error(error.message);
  return data;
}
const raw = (c,action,room=null,data={}) => c.rpc('duel_command',{p_action:action,p_room:room,p_data:data});
async function call(c, action, room=null,data={}) {
  const start = performance.now();
  const result = await value(raw(c,action,room,{jackRulesVersion:2,...data}));
  rpcTimes.push(performance.now() - start);
  if (result.error) throw Error(result.error);
  return result;
}
async function identity(name, allow = true) {
  const c=client();
  const {user,session} = await fixtureSession(c,users);
  await value(c.rpc('set_player_name',{p_name:name}));
  await c.realtime.setAuth(session.access_token);
  if (allow) admin("insert into public.duel_access values ('"+user.id+"')");
  return c;
}

async function realtimeRevisions(client, room) {
  let latest = -1;
  const channel = client.channel(room).on('postgres_changes',
    {event:'UPDATE',schema:'public',table:'duel_signals',filter:'room_id=eq.'+room},
    event => {latest = Math.max(latest, event.new.revision);});
  await new Promise((resolve,reject)=>{
    const timeout = setTimeout(() => reject(Error('Realtime subscribe timeout')), 8000);
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') {clearTimeout(timeout); resolve();}
    });
  });
  return {async waitFor(revision) {
    for (let i = 0; latest < revision && i < 25; i++) await wait(100);
    assert.ok(latest >= revision, 'Opponent Realtime revision was delivered');
  }};
}

try {
  const [a,b,c,d] = await Promise.all([identity('Duel test host'),identity('Duel test player'),
    identity('Duel test third'),identity('Duel test gated',false)]);
  const anon=client();
  const squat='fitness-squat-standard-45s-solo-v1', arcade='obstacle-run-v1';
  await assert.rejects(call(anon,'create',null,{rules:squat}), /permission/);
  await assert.rejects(call(d,'create',null,{rules:squat}), /validation access/);
  const created=await call(a,'create',null,{rules:squat});
  assert.match(created.code,/^[A-Z2-9]{8}$/);
  assert.match(created.token,/^[a-f0-9]{64}$/);
  const room=created.room;
  await assert.rejects(call(c,'snapshot',room), /Room unavailable/);
  assert.deepEqual(await value(c.from('duel_signals').select('room_id').eq('room_id',room)),[]);
  await assert.rejects(value(a.from('duel_rooms').select('*')), /permission/);
  const joins=await Promise.allSettled([call(b,'join',null,{code:created.code}),call(c,'join',null,{token:created.token})]);
  assert.equal(joins.filter(x=>x.status==='fulfilled').length,1);
  assert.match(joins.find(x=>x.status==='rejected').reason.message,/full/);
  const guest=joins[0].status==='fulfilled'?b:c;
  const outsider=guest===b?c:b;
  await assert.rejects(call(outsider,'claim',room,{}), /Room unavailable/);
  const squatUpdates = await realtimeRevisions(guest,room);
  await assert.rejects(call(a,'start',room), /calibrated/);
  await Promise.all([call(a,'ready',room,{ready:true}),call(guest,'ready',room,{ready:true})]);
  await call(guest,'ready',room,{ready:false});
  await assert.rejects(call(a,'start',room), /calibrated/);
  await call(guest,'ready',room,{ready:true});
  await assert.rejects(call(guest,'start',room), /calibrated/);
  const started=await call(a,'start',room);
  const joined=await call(guest,'snapshot',room);
  assert.equal(started.start,joined.start);
  assert.ok(Date.parse(started.start)-Date.parse(started.sent)>2700);
  assert.equal(Date.parse(started.end)-Date.parse(started.start),45000);
  const claim={round:started.round,event:randomUUID(),objective:1,start:0,end:1600};
  await assert.rejects(call(a,'claim',room,claim), /receipt timing/);
  await assert.rejects(call(a,'finish',room,{round:started.round,claims:0,complete:true}), /not ended/);
  await wait(Math.max(0,Date.parse(started.start)+1650-Date.now()));
  assert.equal((await call(a,'claim',room,claim)).accepted,1);
  const scored=await call(guest,'snapshot',room);
  assert.equal(scored.otherScore,1);
  await squatUpdates.waitFor(scored.revision);
  assert.equal((await call(a,'claim',room,claim)).myScore,1);
  await assert.rejects(call(guest,'claim',room,claim), /payload changed/);
  await assert.rejects(call(a,'claim',room,{...claim,event:randomUUID(),objective:3}), /repetition/);
  await assert.rejects(call(a,'claim',room,{...claim,event:randomUUID()}), /repetition/);
  // Advance only the fixture's final deadline. All claims above used actual receipt time.
  admin("update public.duel_rounds set end_at=clock_timestamp()-interval '1 millisecond' where id='"+started.round+"'");
  await Promise.all([call(a,'finish',room,{round:started.round,claims:1,complete:true}),
    call(guest,'finish',room,{round:started.round,claims:0,complete:true})]);
  assert.equal((await call(a,'snapshot',room)).outcome,'victory');
  assert.equal((await call(guest,'snapshot',room)).outcome,'defeat');
  const rematch=await call(a,'rematch',room);
  assert.notEqual(rematch.round,started.round);
  assert.equal(rematch.myScore,0);
  assert.equal(rematch.meReady,false);
  admin("update public.duel_rooms set guest_ping=clock_timestamp()-interval '10 seconds' where id='"+room+"'");
  assert.equal((await call(a,'snapshot',room)).connected,false);
  const restoring = performance.now();
  await call(guest,'snapshot',room);
  assert.equal((await call(a,'snapshot',room)).connected,true);
  if (hosted) console.log('Hosted offline heartbeat to recovered snapshot: %d ms', Math.round(performance.now() - restoring));
  await call(guest,'cancel',room);
  assert.equal((await call(a,'snapshot',room)).state,'cancelled');
  console.log('PASS Squat Duel: gate, code/link, concurrent seats, RLS, readiness, synchronized start, live revision, score ownership, idempotency, results, reconnect and rematch');

  const next=await call(a,'create',null,{rules:arcade});
  await call(guest,'join',null,{token:next.token});
  const arcadeUpdates = await realtimeRevisions(guest,next.room);
  await Promise.all([call(a,'ready',next.room,{ready:true}),call(guest,'ready',next.room,{ready:true})]);
  const run=await call(a,'start',next.room);
  const first={round:run.round,event:randomUUID(),objective:0,start:1600,end:3000};
  await assert.rejects(call(a,'claim',next.room,{...first,end:2999}), /Invalid slot/);
  await wait(Math.max(0,Date.parse(run.start)+3050-Date.now()));
  const [hostClaim, guestClaim] = await Promise.all([
    call(a,'claim',next.room,first), call(guest,'claim',next.room,{...first,event:randomUUID()}),
  ]);
  assert.equal(hostClaim.accepted,100);
  assert.equal(guestClaim.accepted,100);
  const arcadeScored = await call(guest,'snapshot',next.room);
  assert.equal(arcadeScored.otherScore,100);
  await arcadeUpdates.waitFor(arcadeScored.revision);
  await assert.rejects(call(a,'claim',next.room,{...first,event:randomUUID()}), /duplicate|unique/i);
  admin("update public.duel_rounds set end_at=clock_timestamp()-interval '1 millisecond' where id='"+run.round+"'");
  await Promise.all([a,guest].map(c=>call(c,'finish',next.room,{round:run.round,claims:1,complete:true})));
  for(const c of [a,guest]) assert.equal((await call(c,'snapshot',next.room)).outcome,'draw');
  assert.deepEqual(await value(anon.rpc('get_leaderboard',{p_rules:arcade})),[]);
  const expired=await call(a,'create',null,{rules:arcade});
  admin("update public.duel_rooms set expires_at=clock_timestamp()-interval '31 days' where id='"+expired.room+"'");
  await assert.rejects(call(b,'join',null,{code:expired.code}), /unavailable/);
  await call(a,'create',null,{rules:arcade});
  await assert.rejects(call(a,'snapshot',expired.room), /unavailable/);
  for (const [rules, objective, start, end, points] of [
    ['jumping-jacks-v2', 1, 0, 450, 1], ['rapid-dodge-v1', 0, 1700, 3000, 100],
  ]) {
    assert.deepEqual(await value(anon.from('competition_rules').select('id').eq('id',rules)),[]);
    const room = await call(a,'create',null,{rules});
    if (rules==='jumping-jacks-v2') {
      const legacy = await raw(guest,'join',null,{token:room.token});
      assert.match(legacy.error?.message ?? '', /version mismatch/);
    }
    await call(guest,'join',null,{token:room.token});
    const updates = await realtimeRevisions(guest,room.room);
    await Promise.all([a,guest].map(player=>call(player,'ready',room.room,{ready:true})));
    const started = await call(a,'start',room.room);
    assert.equal(Date.parse(started.end)-Date.parse(started.start),30000);
    const payload = {round:started.round,event:randomUUID(),objective,start,end};
    await wait(Math.max(0,Date.parse(started.start)+end+30-Date.now()));
    const [hostScore, guestScore] = await Promise.all([
      call(a,'claim',room.room,payload),
      call(guest,'claim',room.room,{...payload,event:randomUUID()}),
    ]);
    assert.equal(hostScore.accepted,points);
    assert.equal(guestScore.accepted,points);
    await updates.waitFor(Math.max(hostScore.revision,guestScore.revision));
    assert.equal((await call(a,'claim',room.room,payload)).myScore,points);
    await assert.rejects(call(guest,'claim',room.room,payload), /changed/);
    admin("update public.duel_rounds set end_at=clock_timestamp()-interval '1 millisecond' where id='"+started.round+"'");
    await Promise.all([a,guest].map(player=>call(player,'finish',room.room,{round:started.round,claims:1,complete:true})));
    for (const player of [a,guest]) {
      const result = await call(player,'snapshot',room.room);
      assert.equal(result.outcome,'draw');
      assert.equal(result.myScore,points);
    }
    assert.deepEqual(await value(anon.rpc('get_leaderboard',{p_rules:rules})),[]);
    console.log('PASS '+rules+': private 30-second timers, scores, Realtime, retry, ownership, draw and disabled solo ranking.');
  }
  if (hosted) {
    rpcTimes.sort((a,b) => a-b);
    console.log('Hosted duel successful RPC p95: %d ms (%d samples)', Math.round(rpcTimes[Math.ceil(rpcTimes.length * .95) - 1]), rpcTimes.length);
  }
  console.log('PASS Obstacle Duel: fixed slot validation, both scores, live revision, deduplication, common draw, no public score, expiry cleanup');
} finally {
  for (const c of clients) {await c.removeAllChannels(); c.realtime.disconnect();}
  if (users.length) admin("delete from auth.users where id in ("+users.map(id=>"'"+id+"'").join(',')+")");
}
