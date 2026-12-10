import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {admin,fixtureSession,key,url} from './duel-test-target.mjs';

const clients = [];
const users = [];
async function identity(allow) {
  const c = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  clients.push(c);
  const data = await fixtureSession(c,users);
  const profile = await c.rpc('set_player_name',{p_name:'Synthetic tactical test'});
  if (profile.error) throw profile.error;
  if (allow) admin("insert into public.duel_access values ('"+data.user.id+"')");
  return c;
}
async function command(client, action, room = null, data = {}) {
  const response = await client.rpc('duel_command',{p_action:action,p_room:room,p_data:data});
  if (response.error || response.data.error) throw Error(response.error?.message ?? response.data.error);
  return response.data;
}
function position(round,elapsed,charge) {
  admin(`with shifted as (
    update public.duel_rounds set start_at=clock_timestamp()-${elapsed}*interval '1 millisecond',
      end_at=clock_timestamp()+(45000-${elapsed})*interval '1 millisecond'
      ${charge === undefined ? '' : ', host_charge='+charge} where id='${round}' returning start_at
  ) update public.duel_attacks a set impact=shifted.start_at+(3000+2500*a.slot)*interval '1 millisecond'
    from shifted where a.round_id='${round}'`);
}
function event(round,slot,attack) {
  const end=3000+2500*slot;
  return {round,event:randomUUID(),objective:slot,start:end-900,end,...(attack ? {attack} : {})};
}
try {
  const [host,guest,outsider] = await Promise.all([identity(true),identity(true),identity(true)]);
  const room=(await command(host,'create',null,{rules:'obstacle-duel-v1'}));
  const call=(who,action,data)=>command(who,action,room.room,data);
  const join=await command(guest,'join',null,{code:room.code});
  assert.equal(join.rules,'obstacle-duel-v1');
  await assert.rejects(command(outsider,'join',null,{code:room.code}),/Room is full/);
  const start = async () => {
    const ready=await call(host,'ready',{ready:true});
    assert.equal((await call(host,'ready',{ready:true})).revision,ready.revision);
    await call(guest,'ready',{ready:true});
    return (await call(host,'start')).round;
  };
  let round=await start();
  const attackData=(attack=randomUUID())=>({round,attack});
  const claim=async (who,slot,attack)=>{
    const payload=event(round,slot,attack);
    return call(who,'claim',payload);
  };
  const earn = async (count, both=false) => {
    for(let i=0;i<count;i++){
      position(round,3050+i*2500);
      const [mine]=await Promise.all([claim(host,i),...(both ? [claim(guest,i)] : [])]);
      assert.equal(mine.charge,Math.min(i+1,6));
    }
  };
  position(round,1000);
  await call(guest,'snapshot');
  await assert.rejects(call(host,'attack',attackData()),/Insufficient charge/);
  await assert.rejects(call(outsider,'attack',attackData()),/Room unavailable/);
  const tables=await outsider.from('duel_attacks').select('id');
  assert.ok(tables.error);
  await earn(3,true);
  position(round,8300);
  await call(guest,'snapshot');
  const request=attackData();
  const alternate=attackData();
  const concurrent=await Promise.allSettled([call(host,'attack',request),call(host,'attack',alternate)]);
  assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
  const selected=concurrent[0].status==='fulfilled'?request:alternate;
  const initial=await call(host,'attack',selected);
  assert.equal(initial.charge,0);
  assert.equal(initial.attacks.length,1);
  const pending=initial.attacks[0];
  assert.equal(pending.slot,4);
  assert.equal(pending.lane,1);
  assert.equal((await call(guest,'snapshot')).attacks[0].state,'reserved');
  await assert.rejects(call(host,'attack_ack',selected),/Attack unavailable/);
  await assert.rejects(call(host,'attack',{...selected,lane:-1}),/Unexpected attack payload/);
  // Isolate the reservation conflict independently of the available-charge check.
  position(round,8300,6);
  await call(guest,'snapshot');
  await assert.rejects(call(host,'attack',attackData()),/already has an incoming attack/);
  assert.equal((await call(guest,'attack_ack',selected)).attacks[0].state,'committed');
  assert.equal((await call(guest,'attack_seen',selected)).attacks[0].state,'armed');
  assert.equal((await call(guest,'attack_seen',selected)).attacks[0].state,'armed');
  await assert.rejects(call(host,'attack',attackData()),/Attack cooldown/);
  position(round,13050);
  await assert.rejects(claim(guest,4),/Unconfirmed replacement/);
  const counter=event(round,4,selected.attack);
  assert.equal((await call(guest,'claim',counter)).accepted,150);
  assert.equal((await call(guest,'claim',counter)).accepted,150);
  assert.equal((await call(guest,'snapshot')).charge,3);
  await assert.rejects(call(guest,'claim',{...counter,attack:randomUUID()}),/payload changed/);
  await assert.rejects(call(guest,'counter_miss',{...selected,observed:true}),/resolution changed/);
  // Age the test cooldown so a later challenge can resolve as a miss.
  admin("update public.duel_attacks set committed_at=clock_timestamp()-interval '6 seconds' where id='"+selected.attack+"'");
  position(round,13300);
  await call(guest,'snapshot');
  const second=attackData();
  const secondReservation=await call(host,'attack',second);
  assert.equal(secondReservation.charge,3);
  assert.equal(secondReservation.attacks.find(a=>a.id===second.attack).slot,6);
  await call(guest,'attack_ack',second);
  await call(guest,'attack_seen',second);
  position(round,18060);
  const miss=await call(guest,'counter_miss',{...second,observed:true});
  assert.equal(miss.otherScore,350);
  assert.equal((await call(guest,'counter_miss',{...second,observed:true})).otherScore,350);
  await assert.rejects(call(guest,'counter_miss',{...second,observed:false}),/resolution changed/);
  await assert.rejects(claim(guest,6,second.attack),/Unconfirmed replacement/);
  admin("update public.duel_attacks set committed_at=clock_timestamp()-interval '6 seconds' where round_id='"+round+"'");
  position(round,41000);
  await call(guest,'snapshot');
  await assert.rejects(call(host,'attack',attackData()),/No eligible future obstacle/);
  position(round,45010);
  await assert.rejects(call(host,'attack',attackData()),/round unavailable/);
  position(round,45010);
  await call(host,'finish',{round,claims:3,complete:true});
  assert.equal((await call(guest,'finish',{round,claims:4,complete:true})).outcome,'victory');
  assert.equal((await call(host,'snapshot')).outcome,'defeat');
  const reset=await call(host,'rematch');
  assert.equal(reset.charge,0);
  assert.deepEqual(reset.attacks,[]);
  await assert.rejects(call(host,'cancel',{round}),/Invalid round/);
  round=await start();
  await earn(7);
  const late=attackData();
  await call(guest,'snapshot');
  assert.equal((await call(host,'attack',late)).charge,3);
  position(round,29000); // Slot 11 impact is 30.5 seconds; the reservation ACK is late.
  const refund=await call(host,'snapshot');
  assert.equal(refund.attacks[0].state,'cancelled');
  assert.equal(refund.charge,6);
  await call(guest,'attack_ack',late);
  assert.equal((await call(host,'snapshot')).state,'scheduled');
  position(round,20000);
  await call(guest,'snapshot');
  const lost=attackData();
  await call(host,'attack',lost);
  await call(guest,'attack_ack',lost);
  position(round,29500); // No receipt for the committed replacement before the cue.
  const cancelled=await call(host,'snapshot');
  assert.equal(cancelled.state,'cancelled');
  assert.equal(cancelled.attacks.at(-1).state,'cancelled');
  assert.equal(cancelled.charge,6);
  assert.equal(cancelled.outcome,null);
  console.log('PASS tactical server: private access, charge cap, duplicate/concurrent reservation, cooldown, receipt deadlines, counters, refunds, final score and rematch.');
} finally {
  for (const c of clients) {await c.removeAllChannels(); c.realtime.disconnect();}
  if (users.length) admin("delete from auth.users where id in ("+users.map(id=>"'"+id+"'").join(',')+")");
}
