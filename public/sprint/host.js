/* MotionLeague adapter for the MIT-licensed Saurabh's Sprint browser game. */
(() => {
  const send=(type,detail)=>{if(window.parent!==window)window.parent.postMessage({source:'motionleague-sprint',type,detail},location.origin);};
  let mode='keyboard', quality='auto', ratio=1, lastSample=0, frames=0, stopped=false;
  let watched, revivePending=false, recordBefore=0;
  const audioEvents={playJump:'jump',playSpringJump:'jump',playSlide:'slide',playCoin:'coin',playKey:'coin',
    playPowerUp:'power',playHoverboard:'power',playCrash:'collision',playRevive:'reward',playReward:'reward',
    playChestOpen:'reward',playClaimReward:'reward',playWheelWin:'reward',playWhoosh:'move',playWhistle:'start'};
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
  }
  try {
    launchGame();
    if(!window.game?.renderer)throw Error('Could not create a WebGL renderer');
  }catch(error){send('error',error.message);return;}
  const game=window.game;
  const originalResult=game.ui.showGameOver;
  game.ui.showGameOver=function(score,coins,distance,cost){
    revivePending=false;
    originalResult.call(this,score,coins,distance,cost);
    send('result',{score:Math.floor(score),coins,distance:Math.floor(distance),cost:cost||2,
      best:Storage.getHighScore(),record:Storage.getHighScore()>recordBefore});
  };
  const originalOffer=game.ui.startReviveOffer;
  game.ui.startReviveOffer=function(score,coins,distance,cost,onRevive,onSkip){
    revivePending=true;
    originalOffer.call(this,score,coins,distance,cost,onRevive,onSkip);
    send('revive',{cost,hasKeys:Storage.getTotalKeys()>=cost});
  };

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

  function upcomingCue(){
    const player=game.player.mesh.position;
    let nearest, distance=45;
    for(const obstacle of game.world.activeObstacles){
      const bounds=obstacle.getBounds();
      const gap=player.z-bounds.maxZ;
      if(gap>0&&gap<distance&&player.x>=bounds.minX&&player.x<=bounds.maxX){nearest=obstacle;distance=gap;}
    }
    if(watched&&player.z<watched.getBounds().minZ-1){send('dodge');watched=undefined;}
    if(!nearest)return '';
    watched=nearest;
    if(nearest.type==='train')return game.player.currentLane<=0?'STEP RIGHT':'STEP LEFT';
    if(distance>game.currentSpeed*1.05)return nearest.type==='high_girder'?'Overhead barrier ahead':'Low barrier ahead';
    return nearest.type==='high_girder'?'DUCK':mode==='low-impact'?'RAISE BOTH HANDS':'JUMP';
  }

  const upgrades=['magnet','multiplier','hoverboard','jetpack','sneakers'];
  function items(set,unlocked,current){
    return Object.entries(set).map(([id,{name,cost}])=>({id,name,cost:cost||0,owned:unlocked.includes(id),selected:id===current}));
  }
  function profile(){
    const stats=Storage.getStats();
    const claimed=Storage.getAchievementsData().claimed;
    return {
      coins:Storage.getTotalCoins(),keys:Storage.getTotalKeys(),best:Storage.getHighScore(),boxes:Storage.getMysteryBoxes(),
      skins:items(game.player.skins,Storage.getUnlockedSkins(),Storage.getSelectedSkin()),
      boards:items(game.player.boards,Storage.getUnlockedBoards(),Storage.getSelectedBoard()),
      upgrades:upgrades.map(id=>({id,level:Storage.getUpgradeLevel(id),cost:Storage.getUpgradeCost(id,Storage.getUpgradeLevel(id))})),
      daily:Storage.getDailyRewardsData(),freeSpin:Storage.getSpinWheelData().canFreeSpin,
      themes:game.world.THEMES.map(theme=>theme.name),theme:game.world.selectedTheme||0,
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
      case 'upgrade':{
        if(id==='keys'){
          if(Storage.getTotalCoins()<150)return 'Earn 150 coins for a bundle of three keys.';
          game.ui.handleBuyKeys();
          return 'Bought three revive keys';
        }
        if(!upgrades.includes(id))return 'Unavailable';
        const level=Storage.getUpgradeLevel(id);
        if(level>=5||!Storage.spendCoins(Storage.getUpgradeCost(id,level)))return 'Upgrade unavailable';
        Storage.setUpgradeLevel(id,level+1);
        send('sound','reward');
        return 'Upgrade purchased';
      }
      case 'daily':{
        const daily=Storage.getDailyRewardsData();
        if(!daily.canClaim)return 'Already claimed today';
        send('sound','reward');
        return Storage.claimDailyReward(daily.streak).label;
      }
      case 'spin':{
        if(Storage.getSpinWheelData().canFreeSpin)Storage.useFreeSpin();
        else if(!Storage.spendCoins(200))return 'Earn 200 coins for another spin.';
        if(!game.ui.spinSectors)game.ui.initSpinWheel();
        const sectors=game.ui.spinSectors;
        const reward=sectors[Math.floor(Math.random()*sectors.length)];
        game.ui.onSpinWheelLanded(reward);
        send('sound','reward');
        return reward.label;
      }
      case 'mystery':{
        const reward=Storage.openMysteryBox();
        if(!reward)return 'No mystery boxes available';
        send('sound','reward');
        return reward.title;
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
    clearInterval(game.ui.reviveInterval);cancelAnimationFrame(game.frameId);
    game.scene.traverse(object=>{
      object.geometry?.dispose();
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials)if(material){
        for(const value of Object.values(material))if(value?.isTexture)value.dispose();
        material.dispose();
      }
    });
    game.renderer.dispose();
    game.renderer.forceContextLoss();
  }
  addEventListener('pagehide',dispose,{once:true});
  game.renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();if(!stopped)send('error','WebGL context was lost.');
  });
  window.sprintHost={
    configure(input,graphics){
      mode=input;game.input.mode=mode;quality=graphics;
      game.world.bodyControls=looksLikeMotion();
      game.baseSpeed=looksLikeMotion()?11:13;
      game.maxSpeed=looksLikeMotion()?20:38;
      Storage.KEYS.HIGH_SCORE='ss_highscore_'+mode;
      setResolution(quality==='lite'?.7:quality==='high'?1.5:1.2,quality!=='lite');
    },
    profile,progress,
    start(revive=false){
      watched=undefined;
      if(revive){game.ui.handleRevive();stateChanged();return;}
      if(revivePending)game.ui.endReviveCountdown(false);
      recordBefore=Storage.getHighScore();previousCoins=0;
      game.startGame();stateChanged();
    },
    holdRevive(){if(revivePending){clearInterval(game.ui.reviveInterval);game.ui.reviveInterval=null;}},
    skipRevive(){if(revivePending)game.ui.endReviveCountdown(false);},
    menu(){clearInterval(game.ui.reviveInterval);revivePending=false;game.quitToMenu();stateChanged();},
    move(action){
      if(!looksLikeMotion()||game.currentState!==game.STATE.PLAYING)return false;
      const {player}=game;
      if(action==='left')return player.moveLeft();
      if(action==='right')return player.moveRight();
      if(action==='jump'){const before=player.isGrounded;player.jump();return before&&!player.isGrounded;}
      if(action==='slide'){const before=player.isSliding;player.slide();return !before&&player.isSliding;}
      if(action==='stand'&&player.isSliding){player.slideTimer=0;return true;}
      return false;
    },
    pause(){if(game.currentState===game.STATE.PLAYING)game.togglePause();},
    resume(){if(game.currentState===game.STATE.PAUSED)game.togglePause();},
    focus(){window.focus();},
    dispose
  };
  send('ready');
})();
