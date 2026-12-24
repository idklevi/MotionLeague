import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {admin,fixtureSession,hosted,key,url} from './duel-test-target.mjs';

const users=[];
const clients=[];
const make=()=>{
  const c=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  clients.push(c);
  return c;
};
async function ok(call) {
  const {data,error}=await call;
  if(error) throw Error(error.message);
  return data;
}
const id='casual-squats-motion-v1';
const board=(client,rule=id,period='all',offset=0)=>ok(client.rpc('casual_board',{p_rules:rule,p_period:period,p_offset:offset}));
const start=(c,rule,request=randomUUID())=>c.rpc('start_casual',{p_rules:rule,p_request:request});
const finish=(c,session,score,elapsed=47000)=>c.rpc('finish_casual',{p_session:session,p_score:score,p_elapsed:elapsed});
const oldSession=session=>admin(`update public.competition_sessions set start_at=now()-interval '49 seconds',
  end_at=now()-interval '4 seconds' where id='${session}'`);
async function join(name) {
  const c=make();
  const {user}=await fixtureSession(c,users);
  assert.ok((await start(c,id)).error,'Anonymous identity alone must require opt-in');
  await ok(c.rpc('join_casual',{p_name:name}));
  return {c,user:user.id};
}
try {
  const visitor=make();
  assert.ok((await start(visitor,id)).error);
  const categories=await ok(visitor.from('competition_rules').select('id,enabled,casual_game'));
  assert.equal(categories.length,44);
  assert.deepEqual(new Set(categories.map(r=>r.casual_game)),new Set(['obstacles','rapid-dodge','phystris','squats','jacks','pushups']));
  assert.ok(categories.every(r=>!r.enabled));
  const a=await join('Fixture Alpha '+randomUUID().slice(0,4));
  const b=await join('Fixture Bravo '+randomUUID().slice(0,4));
  const request=randomUUID();
  const first=await ok(start(a.c,id,request));
  assert.equal(await ok(start(a.c,id,request)),first);
  assert.ok((await finish(a.c,first,17)).error,'Early finish');
  assert.ok((await finish(b.c,first,17)).error,'Cross-account finish');
  oldSession(first);
  assert.ok((await finish(a.c,first,31)).error,'Over-limit count');
  assert.equal((await ok(finish(a.c,first,17))).own.score,17);
  assert.equal((await ok(finish(a.c,first,17))).record,true);
  assert.ok((await finish(a.c,first,18)).error,'Changed duplicate');
  assert.ok((await a.c.from('competition_results').update({score:30}).eq('session_id',first)).error);
  assert.deepEqual(await ok(b.c.from('competition_results').select('score').eq('session_id',first)),[]);
  const second=await ok(start(b.c,id));
  oldSession(second);
  await ok(finish(b.c,second,17));
  assert.equal((await board(a.c)).own.position,1);
  const tie=await board(visitor);
  assert.ok(tie.rows.filter(r=>r.score===17).length>=2);
  assert.equal(new Set(tie.rows.filter(r=>r.score===17).map(r=>r.position)).size,1);
  assert.ok(tie.rows.every(r=>!('player_id' in r)));
  const third=await ok(start(b.c,id));
  oldSession(third);
  await ok(finish(b.c,third,10));
  assert.equal((await board(b.c)).own.score,17);
  assert.equal((await board(make())).total,tie.total);
  assert.equal((await board(visitor,id,'all',20)).rows.length,Math.max(0,Math.min(20,tie.total-20)));
  admin(`update public.competition_results set completed_at=date_trunc('week',now(),'UTC')-interval '1 second' where session_id='${first}'`);
  assert.equal((await board(a.c,id,'weekly')).own,null);
  assert.equal((await board(a.c,id,'daily')).own,null);
  assert.equal((await board(a.c)).own.score,17);
  assert.ok((await board(b.c,id,'daily')).own);
  assert.equal((await board(a.c,'casual-jacks-motion-v1')).own,null);
  const blocks=await ok(start(a.c,'casual-phystris-classic-keyboard-v1'));
  admin(`update public.competition_sessions set start_at=now()-interval '6 seconds',end_at=now()-interval '4 seconds' where id='${blocks}'`);
  await ok(finish(a.c,blocks,250,5000));
  assert.equal((await board(a.c,'casual-phystris-classic-keyboard-v1')).own.score,250);
  assert.equal((await board(a.c,'casual-phystris-classic-touch-v1')).own,null);
  for (const [rule,score,elapsed,metadata] of [
    ['casual-jacks-motion-v2',53,31500,{}],
    ['casual-pushups-motion-v1',8,46500,{}],
    ['casual-rapid-motion-v1',500,31500,{}],
    ['casual-runner-standard-motion-v1',1200,46500,{p_distance:350,p_coins:2}],
    ['casual-runner-standard-motion-v2',1300,46500,{p_distance:350,p_coins:9}],
  ]) {
    const session=await ok(start(a.c,rule));
    oldSession(session);
    await ok(a.c.rpc('finish_casual',{p_session:session,p_score:score,p_elapsed:elapsed,...metadata}));
    assert.equal((await board(a.c,rule)).own.score,score);
  }
  assert.ok((await a.c.rpc('start_solo',{p_rules:id,p_request:randomUUID()})).error,'Verified start stays disabled');
  assert.deepEqual(await ok(a.c.rpc('my_match_stats')),[]);
  const duelId=randomUUID(), firstRound=randomUUID(), tacticalId=randomUUID(), rivalId=randomUUID(), rivalRound=randomUUID();
  admin(`insert into public.duel_rooms(id,host,guest,code,token_hash,rules_id) values
    ('${duelId}','${a.user}','${b.user}','${duelId}','${duelId}','jumping-jacks-v1'),
    ('${tacticalId}','${a.user}','${b.user}','${tacticalId}','${tacticalId}','obstacle-duel-v1'),
    ('${rivalId}','${a.user}','${b.user}','${rivalId}','${rivalId}','jumping-jacks-v1');
    insert into public.duel_rounds(id,room_id,host_finish,guest_finish,state) values
      ('${firstRound}','${duelId}',true,true,'scheduled'),
      ('${rivalRound}','${rivalId}',true,true,'scheduled');
    insert into public.duel_rounds(room_id,host_finish,guest_finish,state) values
      ('${tacticalId}',true,true,'scheduled'),('${duelId}',false,false,'cancelled');
    insert into public.live_rival_rooms(room_id,round_id) values ('${rivalId}','${rivalRound}');
    update public.duel_rounds set state='complete',winner='${a.user}' where id='${firstRound}';
    update public.duel_rounds set state='complete' where room_id in ('${tacticalId}','${rivalId}');
    delete from public.duel_rooms where id in ('${duelId}','${tacticalId}','${rivalId}');`);
  const stats=await ok(a.c.rpc('my_match_stats'));
  assert.deepEqual(stats.map(row=>row.format).sort(),['Live Rival','Standard Duel','Tactical Duel']);
  assert.equal(stats.find(row=>row.format==='Standard Duel').streak,1);
  assert.equal(stats.find(row=>row.format==='Live Rival').draws,1);
  assert.ok(stats.every(row=>row.played===1),'Cancelled matches must not be counted');
  assert.equal((await ok(b.c.rpc('my_match_stats'))).find(row=>row.format==='Standard Duel').losses,1);
  assert.ok((await a.c.from('competition_match_results').select()).error);
  console.log('PASS six games and 40 categories, opt-in, ownership, timing, bounds, retries, ties, persistence, UTC periods, mode separation and verified gate'+(hosted?' (isolated Supabase)':' (local Supabase)'));
} finally {
  await Promise.all(clients.map(c=>c.removeAllChannels()));
  if(users.length) admin('delete from auth.users where id in ('+users.map(id=>"'"+id+"'").join(',')+')');
}
