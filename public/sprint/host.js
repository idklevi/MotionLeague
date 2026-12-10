/* MotionLeague bridge for the MIT-licensed Saurabh's Sprint browser game. */
(() => {
  const send = (type, detail) => {
    if (window.parent !== window) window.parent.postMessage({source:'motionleague-sprint',type,detail},location.origin);
  };
  const originalStart = Game.prototype.startGame;
  const originalRender = Game.prototype.animate;
  let mode='keyboard', authorized=false, pendingRevive=false, quality='auto', ratio=1, lastSample=0, frames=0, stopped=false;
  Game.prototype.startGame = function () {
    if (mode==='motion' && !authorized) {
      send('camera-request');
      return;
    }
    originalStart.call(this);
  };
  const originalRevive=UIManager.prototype.handleRevive;
  UIManager.prototype.handleRevive=function(){
    if(mode==='motion'&&!authorized&&Storage.getTotalKeys()>=this.currentNeededKeys){
      pendingRevive=true;
      clearInterval(this.reviveInterval);
      send('camera-request');
      return;
    }
    originalRevive.call(this);
  };
  const originalQuit=Game.prototype.quitToMenu;
  Game.prototype.quitToMenu=function () {
    originalQuit.call(this);
    authorized=false;pendingRevive=false;
    send('menu');
  };
  Game.prototype.animate=function () {
    if(stopped) return;
    originalRender.call(this);
    frames++;
    const now=performance.now();
    if(now-lastSample<1800)return;
    const fps=Math.round(frames*1000/(now-lastSample));
    frames=0;lastSample=now;
    if(this.currentState!==this.STATE.MENU)send('fps',fps);
    if(quality==='auto' && this.currentState===this.STATE.PLAYING) {
      if(fps<42 && ratio>.65) setResolution(Math.max(.65,ratio-.2),false);
      else if(fps>57 && ratio<1.2) setResolution(Math.min(1.2,ratio+.1),true);
    }
  };
  function setResolution(value,shadows) {
    const {renderer,dirLight}=window.game;
    ratio=value;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,value));
    renderer.shadowMap.enabled=shadows;
    dirLight.castShadow=shadows;
  }
  // Initial boot is explicit so WebGL failures are relayed to the available fallback.
  try {
    Storage.setSoundEnabled(false);
    launchGame();
    if (!window.game?.renderer) throw Error('Could not create a WebGL renderer');
  } catch(error) {
    send('error',error.message);
    return;
  }
  const game=window.game;
  game.input.mode=mode;
  const sendState=()=>{
    const active=game.currentState===game.STATE.PLAYING;
    send('state',{active,state:game.currentState});
  };
  let state=game.currentState, warning='';
  let reporting=setInterval(()=>{
    if(state!==game.currentState){state=game.currentState;sendState();}
    const next=mode==='motion'&&state===game.STATE.PLAYING ? upcomingCue() : '';
    if(next!==warning){warning=next;send('warning',warning);}
  },150);
  function upcomingCue() {
    const player=game.player.mesh.position;
    let nearest, distance=58;
    for(const obstacle of game.world.activeObstacles){
      const bounds=obstacle.getBounds();
      const gap=player.z-bounds.maxZ;
      if(gap>1&&gap<distance&&player.x>=bounds.minX&&player.x<=bounds.maxX){
        nearest=obstacle;distance=gap;
      }
    }
    if(!nearest)return '';
    return nearest.type==='train'?'Train ahead · Step to a clear lane':
      nearest.type==='high_girder'?'Overhead barrier ahead · Duck at the barrier':
      'Low obstacle ahead · Raise both hands to jump or step aside';
  }
  const dispose=()=>{
    if(stopped)return;
    stopped=true;clearInterval(reporting);
    cancelAnimationFrame(game.frameId);
    Audio.stopBGM();
    if(Audio.ctx && Audio.ctx.state!=='closed')void Audio.ctx.close().catch(()=>{});
    game.scene.traverse(object=>{
      object.geometry?.dispose();
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials) if(material){
        for(const value of Object.values(material)) if(value?.isTexture)value.dispose();
        material.dispose();
      }
    });
    game.renderer.dispose();
    game.renderer.forceContextLoss();
  };
  addEventListener('pagehide',dispose,{once:true});
  game.renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();send('error','WebGL context was lost.');
  });
  window.sprintHost={
    configure(input,graphics){
      mode=input;game.input.mode=mode;authorized=false;quality=graphics;
      setResolution(quality==='lite'?.7:quality==='high'?1.5:1.2,quality!=='lite');
      if(mode==='motion')game.maxSpeed=24;
    },
    lock(){authorized=false;},
    start(){
      authorized=true;
      if (pendingRevive) {pendingRevive=false;originalRevive.call(game.ui);}
      else game.startGame();
      sendState();
    },
    move(action){
      if(mode!=='motion'||game.currentState!==game.STATE.PLAYING)return false;
      const {player}=game;
      if(action==='left')return player.moveLeft();
      if(action==='right')return player.moveRight();
      if(action==='jump'){const before=player.isGrounded;player.jump();return before&&!player.isGrounded;}
      if(action==='slide'){const before=player.isSliding;player.slide();return !before&&player.isSliding;}
      return false;
    },
    pause(){if(game.currentState===game.STATE.PLAYING)game.togglePause();},
    resume(){if(game.currentState===game.STATE.PAUSED)game.togglePause();},
    sound(enabled,music,effects){
      Audio.enabled=enabled;
      if(!enabled){Audio.stopBGM();if(Audio.masterGain)Audio.masterGain.gain.value=0;return;}
      Audio.init();
      if(Audio.masterGain)Audio.masterGain.gain.value=1;
      if(Audio.bgmGain)Audio.bgmGain.gain.value=music;
      if(Audio.sfxGain)Audio.sfxGain.gain.value=effects;
      if(game.currentState===game.STATE.PLAYING&&music>0)Audio.startBGM();
    },
    focus(){window.focus();},
    dispose,
  };
  send('ready');
})();
