/* MotionLeague adapter for the MIT-licensed Saurabh's Sprint browser game. */
(async () => {
  const send=(type,detail)=>{if(window.parent!==window)window.parent.postMessage({source:'motionleague-sprint',type,detail},location.origin);};
  let mode='keyboard', quality='auto', ratio=1, lastSample=0, frames=0, stopped=false;
  let watched, recordBefore=0;
  const audioEvents={playJump:'jump',playSpringJump:'jump',playSlide:'slide',playCoin:'coin',playKey:'reward',
    playPowerUp:'power',playHoverboard:'power',playCrash:'collision',playReward:'reward',
    playClaimReward:'reward',playWhoosh:'move'};
  // The parent owns the only audio context. Keep gameplay's original event sites.
  Audio.enabled=false;
  Audio.init=()=>{};
  Audio.startBGM=()=>{};
  for(const [method,cue] of Object.entries(audioEvents)) Audio[method]=()=>send('sound',cue);

  const originalRender=Game.prototype.animate;
  Game.prototype.animate=function(){
    if(stopped)return;
    originalRender.call(this);
    frames++;
    const now=performance.now();
    if(now-lastSample<1800)return;
    const fps=Math.round(frames*1000/(now-lastSample));
    frames=0;lastSample=now;
    if(this.currentState!==this.STATE.MENU)send('fps',fps);
    if(quality==='auto'&&this.currentState===this.STATE.PLAYING){
      if(fps<42&&ratio>.65)setResolution(Math.max(.65,ratio-.2),false);
      else if(fps>57&&ratio<1.2)setResolution(Math.min(1.2,ratio+.1),true);
    }
  };
  function setResolution(value,shadows){
    const {renderer,dirLight}=window.game;
    ratio=value;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,value));
    renderer.shadowMap.enabled=shadows;
    dirLight.castShadow=shadows;
    if(Art.fx)Art.fx.budget=shadows?1:.5;
    if(window.game.world.scenery)window.game.world.scenery.lite=quality==='lite';
  }
  addEventListener('pagehide',()=>{if(window.sprintHost)dispose();else stopped=true;},{once:true});
  // Authored models load first. If they cannot, the procedural models still give a complete game.
  await Art.start(value=>send('progress',value));
  if(stopped)return;
  if(!Art.ready)console.warn('Obstacle Run art unavailable, using built-in models:',Art.failed);
  try {
    launchGame();
    if(!window.game?.renderer)throw Error('Could not create a WebGL renderer');
  }catch(error){console.error(error);send('error',error.message);return;}
  const game=window.game;
  const originalResult=game.ui.showGameOver;
  game.ui.showGameOver=function(score,coins,distance){
    originalResult.call(this,score,coins,distance);
    send('result',{score:Math.floor(score),coins,distance:Math.floor(distance),
      best:Storage.getHighScore(),record:Storage.getHighScore()>recordBefore});
  };
  game.onBonus=points=>send('bonus',points);

  let state=game.currentState, previousCoins=0, warning='';
  const looksLikeMotion=()=>mode==='motion'||mode==='low-impact';
  const stateChanged=()=>send('state',{state:game.currentState});
  const reporting=setInterval(()=>{
    if(state!==game.currentState){state=game.currentState;stateChanged();}
    if(state!==game.STATE.PLAYING)return;
    send('stats',{score:Math.floor(game.score),coins:game.coins,multiplier:game.player.hasMultiplier?2:1,
      word:Missions.getWordHunt()});
    if(game.coins>previousCoins){send('coin',game.coins-previousCoins);previousCoins=game.coins;}
    const next=looksLikeMotion()?upcomingCue():'';
    if(next!==warning){warning=next;send('warning',warning);}
  },110);

  // Cues follow the course's safe route, and only once stepping across is already safe.
  function upcomingCue(){
    const at=-game.player.mesh.position.z;
    if(watched&&at>watched.at+1){send('dodge');watched=undefined;}
    const {text,step}=game.world.course.cue(at,game.player.currentLane+1,game.currentSpeed);
    if(step?.action)watched=step;
    return text;
  }

  // Aliases such as 'default' point at the same object, so list each design once.
  function items(set,unlocked,current,colors){
    const seen=new Set();
    return Object.entries(set).filter(([,item])=>!seen.has(item)&&seen.add(item)).map(([id,item])=>({id,name:item.name,cost:item.cost||0,
      owned:unlocked.includes(id)||!item.cost,selected:id===current,colors:colors.map(name=>item[name]).filter(Number.isInteger)}));
  }
  function profile(){
    const stats=Storage.getStats();
    const claimed=Storage.getAchievementsData().claimed;
    return {
      coins:Storage.getTotalCoins(),best:Storage.getHighScore(),
      skins:items(game.player.skins,Storage.getUnlockedSkins(),Storage.getSelectedSkin(),['hoodie','accent','pants','shoes']),
      boards:items(game.player.boards,Storage.getUnlockedBoards(),Storage.getSelectedBoard(),['deck','neon','thruster']),
      themes:game.world.THEMES.map(theme=>({name:theme.name,colors:[theme.skyColor,theme.ballastColor,theme.railColor]})),theme:game.world.selectedTheme||0,
      missions:Missions.missions.map(mission=>({...mission,...Missions.getProgress(mission)})),
      achievements:game.ui.getAchievementsList().map(achievement=>({...achievement,current:stats[achievement.stat]||0,
        isClaimed:claimed.includes(achievement.id)}))
    };
  }
  function equipment(kind,id){
    const skin=kind==='skins';
    const choice=(skin?game.player.skins:game.player.boards)[id];
    if(!choice)return 'Unavailable';
    const owned=(skin?Storage.getUnlockedSkins():Storage.getUnlockedBoards()).includes(id);
    if(!owned){
      if(!Storage.spendCoins(choice.cost))return 'Earn more coins to unlock this item.';
      if(skin)Storage.unlockSkin(id);else Storage.unlockBoard(id);
      send('sound','reward');
    }
    if(skin){Storage.setSelectedSkin(id);game.player.applySkin(id);}
    else{Storage.setSelectedBoard(id);game.player.applyBoard(id);}
    return choice.name+' equipped';
  }
  function progress(action,id){
    switch(action){
      case 'skins':case 'boards':return equipment(action,id);
      case 'theme':{
        const value=Number(id);
        if(!game.world.THEMES[value])return 'Unavailable';
        game.world.selectedTheme=value;
        if(game.currentState===game.STATE.MENU)game.world.clear();
        return 'Environment selected';
      }
      case 'mission':return Missions.claim(id)?'Mission reward claimed':'Mission reward unavailable';
      case 'achievement':{
        const item=game.ui.getAchievementsList().find(entry=>entry.id===id);
        if(!item||(Storage.getStats()[item.stat]||0)<item.req||Storage.getAchievementsData().claimed.includes(id))return 'Reward unavailable';
        Storage.claimAchievement(id,item.type,item.rewardVal);
        send('sound','reward');
        return item.rewardLabel+' claimed';
      }
    }
    return '';
  }

  function dispose(){
    if(stopped)return;
    stopped=true;clearInterval(reporting);
    clearTimeout(game.crashTimer);cancelAnimationFrame(game.frameId);
    game.scene.traverse(object=>{
      object.geometry?.dispose();
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials)if(material){
        for(const value of Object.values(material))if(value?.isTexture)value.dispose();
        material.dispose();
      }
    });
    Art.dispose();
    game.renderer.dispose();
    game.renderer.forceContextLoss();
  }
  game.renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();if(!stopped)send('error','WebGL context was lost.');
  });
  window.sprintHost={
    configure(input,graphics){
      mode=input;game.input.mode=mode;quality=graphics;
      game.world.bodyControls=looksLikeMotion();
      game.world.mode=mode;
      const {speed,ramp}=Course.MODES[mode];
      [game.baseSpeed,game.maxSpeed]=speed;
      game.speedAcceleration=ramp;
      // Older bests stay in localStorage under their original key. A new course is a new record table.
      Storage.KEYS.HIGH_SCORE='ss_highscore_v'+Course.RULES+'_'+mode;
      setResolution(quality==='lite'?.7:quality==='high'?1.5:1.2,quality!=='lite');
    },
    profile,progress,
    start(seed){
      game.world.seed=seed; // Undefined in play: every run is a new course.
      watched=undefined;
      recordBefore=Storage.getHighScore();previousCoins=0;
      game.startGame();stateChanged();
    },
    menu(){game.quitToMenu();stateChanged();},
    move(action){
      if(!looksLikeMotion()||game.currentState!==game.STATE.PLAYING)return false;
      const {player}=game;
      if(action==='left')return player.moveLeft();
      if(action==='right')return player.moveRight();
      if(action==='jump'){const before=player.isGrounded;player.jump();return before&&!player.isGrounded;}
      if(action==='slide'){const before=player.isSliding;player.slide();return !before&&player.isSliding;}
      return false;
    },
    pause(){if(game.currentState===game.STATE.PLAYING)game.togglePause();},
    resume(){if(game.currentState===game.STATE.PAUSED)game.togglePause();},
    focus(){window.focus();},
    dispose
  };
  send('ready');
})();
