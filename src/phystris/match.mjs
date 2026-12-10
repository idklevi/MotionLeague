import {competition, playerIdentity} from '../competition';

export function privateMatch(root, options, onState, readBoard) {
  const find = id => root.querySelector('#phystris-room-' + id);
  const panel = find('panel'), status = find('status'), canvas = find('board');
  const context = canvas.getContext('2d');
  const controls = ['create', 'join', 'ready', 'start', 'rematch', 'leave', 'copy'];
  const storageKey = 'motionleague.phystris.room';
  let room, pending = false, stopped = false, queuedAction;
  const savedRoom = sessionStorage.getItem(storageKey);
  const invite = new URLSearchParams(location.hash.split('?')[1]).get('invite');
  const colors = ['#161323','#4fe0ff','#a293ff','#ff823e','#ffcc56','#a4f469','#d786ff','#ff567f','#93909f'];

  function draw(value) {
    const cells = value ?? '0'.repeat(200);
    for (let i=0;i<200;i++) {
      context.fillStyle = colors[Number(cells[i])] ?? colors[0];
      context.fillRect(i%10*8,Math.floor(i/10)*8,7,7);
    }
  }

  function show(next, deadline) {
    room = next;
    if (next) panel.open = true;
    canvas.hidden = !next;
    if (next) sessionStorage.setItem(storageKey, next.id);
    else sessionStorage.removeItem(storageKey);
    for (const name of controls) find(name).disabled = Boolean({
      create:next,join:next,ready:!next || !next.other || next.ready || next.start || next.done,
      start:!next?.host || !next.ready || !next.otherReady || next.start || next.done,
      rematch:!next?.host || !next.done || next.cancelled,leave:!next,copy:!next?.token
    }[name]);
    find('code').parentElement.hidden=!!next;
    for(const name of controls){
      find(name).hidden = Boolean({create:next,join:next,ready:!next||next.start,start:!next?.host||next.start,
        rematch:!next?.done||!next.host||next.cancelled,leave:!next,copy:!next?.token||next.start}[name]);
    }
    const message = !next ? 'Create a room or enter an invitation code.' : next.done
      ? (next.cancelled ? 'Match cancelled' : next.outcome) + ' · ' + next.myScore + '–' + next.otherScore
      : 'Room ' + next.code + ' · ' + (next.start ? 'Opponent score ' + next.otherScore
        : !next.other ? 'Waiting for opponent' : next.otherReady ? 'Opponent ready' : 'Opponent joined');
    if(status.textContent!==message)status.textContent=message;
    draw(next?.board);
    onState(next, deadline);
  }

  async function request(action, data = {}, id = room?.id) {
    if (stopped) return;
    if (pending) {
      if (!['snapshot','update'].includes(action)) queuedAction = [action,data,id,room?.round];
      return;
    }
    pending = true;
    try {
      await playerIdentity();
      const before = performance.now();
      const {data: next,error} = await competition.rpc('phystris_room', {
        p_action:action,p_room:id ?? null,p_data:{round:room?.round,...data}
      });
      if(error || next?.error) throw Error(error?.message ?? next.error);
      if (stopped) return;
      const now = performance.now();
      show(action === 'leave' ? null : next, now + Date.parse(next.start) - Date.parse(next.server) - (now-before)/2);
    } catch(error) {
      if (stopped) return;
      status.textContent = error.message;
      if (!room && action === 'snapshot') sessionStorage.removeItem(storageKey);
    } finally {
      pending = false;
      if (queuedAction) {
        const [queued,data,id,round] = queuedAction;
        queuedAction = undefined;
        if (room?.round === round) request(queued,data,id);
      }
    }
  }

  panel.hidden = false;
  show(null);
  for(const action of controls) find(action).addEventListener('click',()=>{
    if (action==='copy') {
      navigator.clipboard.writeText(location.href.split('#')[0]+'#phystris?invite='+room.token)
        .then(()=>{status.textContent='Invitation copied';},()=>{status.textContent='Share room code '+room.code;});
    } else {
      request(action,action==='join'?{code:find('code').value.trim()}:undefined);
    }
  }, options);
  const openInvite = ()=>{
    const token = new URLSearchParams(location.hash.split('?')[1]).get('invite');
    if (token && !room && location.hash.startsWith('#phystris?')) {
      panel.open = true;
      request('join',{token});
    }
  };
  addEventListener('hashchange',openInvite,options);
  if (invite) openInvite();
  else if (savedRoom) request('snapshot',{},savedRoom);
  const clock = setInterval(()=>{
    if (!room) return;
    const board = room.start && !room.done ? readBoard() : null;
    request(board?'update':'snapshot',board ?? {});
  },500);
  return ()=>{
    stopped = true;
    clearInterval(clock);
  };
}
