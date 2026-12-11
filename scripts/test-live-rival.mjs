import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {admin,fixtureSession,hosted,key,url} from './duel-test-target.mjs';

assert.equal(hosted,false,'Policy fixtures require local Supabase.');
const ids=[];
const client=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});

async function player(name,allowed){
  const auth=client();
  const session=await fixtureSession(auth,ids);
  const {error}=await auth.rpc('set_player_name',{p_name:name});
  if(error) throw error;
  if(allowed) admin("insert into public.duel_access values ('"+session.user.id+"')");
  return auth;
}
async function ok(result){
  const {data,error}=await result;
  assert.ifError(error);
  assert.ok(!data?.error,data?.error);
  return data;
}
async function denied(result){
  const {data,error}=await result;
  assert.ok(error || data?.error,'Expected rejection');
}

try{
  const [host,guest,outsider,unlisted]=await Promise.all([
    player('Rival host',true),player('Rival guest',true),player('Rival outsider',true),player('Rival unlisted',false),
  ]);
  const rules=['fitness-squat-standard-45s-solo-v1','jumping-jacks-v2','obstacle-run-v1','rapid-dodge-v1','pushups-v1'];
  let room;
  for(const rule of rules){
    room=await ok(host.rpc('live_rival_duel',{p_action:'create',p_data:{rules:rule,jackRulesVersion:2}}));
    assert.equal(room.rules,rule);
  }
  const params={p_room:room.room};
  const video=(who,action,options={})=>who.rpc('live_rival_video',{...params,p_action:action,...options});
  await denied(unlisted.rpc('live_rival_duel',{p_action:'join',p_data:{token:room.token}}));
  await denied(video(client(),'snapshot'));
  await denied(video(outsider,'snapshot'));
  await denied(guest.rpc('live_rival_duel',{p_action:'join',p_data:{code:room.code}}));
  await ok(guest.rpc('live_rival_duel',{p_action:'join',p_data:{token:room.token}}));
  await denied(outsider.rpc('live_rival_duel',{p_action:'join',p_data:{token:room.token}}));
  await denied(host.from('live_rival_rooms').select('offer'));
  await denied(guest.from('live_rival_rooms').update({answer:'forged'}).eq('room_id',room.room));

  const sample='v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n';
  const first=await ok(video(host,'consent'));
  assert.equal(first.mutual,false);
  await denied(video(host,'offer',{p_generation:first.generation,p_sdp:sample}));
  const second=await ok(video(guest,'consent'));
  assert.equal(second.mutual,true);
  await denied(video(host,'offer',{p_generation:second.generation,p_sdp:sample+'m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'}));
  await denied(video(guest,'offer',{p_generation:second.generation,p_sdp:sample}));
  await ok(video(host,'offer',{p_generation:second.generation,p_sdp:sample}));
  assert.equal((await ok(video(guest,'snapshot'))).offer,sample);
  await denied(video(outsider,'snapshot'));
  await ok(video(guest,'stop'));
  assert.equal((await ok(video(host,'snapshot'))).offer,null);
  await denied(video(host,'offer',{p_generation:second.generation,p_sdp:sample}));
  await ok(video(host,'consent'));
  const resumed=await ok(video(guest,'consent'));
  assert.equal(resumed.mutual,true);
  await ok(video(host,'offer',{p_generation:resumed.generation,p_sdp:sample}));
  admin("update public.live_rival_rooms set guest_until=clock_timestamp()-interval '1 second' where room_id='"+room.room+"'");
  const expired=await ok(video(host,'snapshot'));
  assert.equal(expired.offer,null);
  assert.equal(expired.mutual,false);
  assert.ok(expired.generation>resumed.generation);
  await ok(video(guest,'report'));
  await ok(video(guest,'block'));
  await denied(video(host,'consent'));
  await denied(host.rpc('live_rival_duel',{...params,p_action:'snapshot'}));
  console.log('PASS five Rival rules, invite-only rooms, member and pilot authorization, mutual consent, video-only SDP, revocation, report and block.');
}finally{
  if(ids.length) admin('delete from auth.users where id in ('+ids.map(id=>"'"+id+"'").join(',')+')');
}
