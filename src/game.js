import * as THREE from 'three';
import './style.css';
import { buildWorld } from './world.js';
import { AudioEngine } from './audio.js';
import { createBotVisual, animateBot, FirstPersonRig, Effects, createBombModel } from './entities.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const ATTACK_NAMES = ['Rook','Mako','Vex','Kite','Nomad'];
const DEFEND_NAMES = ['Aegis','Glint','Stone','Echo','Warden'];
const TEAM_LABEL = { attackers: 'VANGUARD', defenders: 'SENTINEL' };
const TEAM_CLASS = { attackers: 'attack', defenders: 'defend' };

const WEAPON_DATA = {
  rifle: { name:'AR-4 VANGUARD', mode:'AUTO', clip:30, reserve:90, damage:34, rate:.1, spread:.0042, moveSpread:.018, recoil:.012, reload:2.15, automatic:true, range:65 },
  heavy: { name:'MK-17 SENTINEL', mode:'AUTO', clip:20, reserve:60, damage:43, rate:.145, spread:.0035, moveSpread:.021, recoil:.017, reload:2.35, automatic:true, range:68 },
  pistol: { name:'P9 SERVICE', mode:'SEMI', clip:12, reserve:36, damage:38, rate:.245, spread:.003, moveSpread:.012, recoil:.009, reload:1.35, automatic:false, range:55 },
  knife: { name:'FIELD KNIFE', mode:'MELEE', clip:0, reserve:0, damage:58, rate:.55, spread:0, moveSpread:0, recoil:0, reload:0, automatic:false, range:1.75 },
  grenade: { name:'SMOKE CANISTER', mode:'UTILITY', clip:1, reserve:0, damage:0, rate:1, spread:0, moveSpread:0, recoil:0, reload:0, automatic:false, range:18 },
};

export class TacticalGame {
  constructor() {
    this.canvas = $('game');
    this.qaMode = new URLSearchParams(location.search).has('qa');
    this.renderer = new THREE.WebGLRenderer({ canvas:this.canvas, antialias:true, powerPreference:'high-performance', stencil:false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(88, innerWidth/innerHeight, .04, 180);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.lastFrameAt = performance.now();
    this.raycaster = new THREE.Raycaster();
    this.audio = new AudioEngine({ masterVolume:.65 });
    this.effects = new Effects(this.scene);
    this.world = buildWorld(this.scene, this.renderer, (done,total) => {
      $('load-progress').style.width = `${18 + (done/Math.max(1,total))*80}%`;
      $('load-label').textContent = done < total ? `LOADING CC0 FIELD ASSETS ${done}/${total}` : 'OPERATION READY';
    });
    this.rig = new FirstPersonRig(this.camera);
    this.rig.group.visible = false;

    this.keys = Object.create(null);
    this.mouseDown = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.sensitivity = .75;
    this.menuOpen = null;
    this.entities = [];
    this.bots = [];
    this.player = null;
    this.time = 0;
    this.frameCount = 0;
    this.fpsTime = 0;
    this.lastShotAt = -10;
    this.lastEmptyAt = -10;
    this.recoilBloom = 0;
    this.lastStep = 0;
    this.isLocked = false;
    this.interactHeld = false;
    this.attractAngle = .35;
    this.bannerTimeout = 0;
    this.radioTimeout = 0;
    this.controlsTimeout = 0;
    this.damageFade = 0;

    this.state = {
      started:false, phase:'landing', round:0, freezeTime:0, roundTime:0, endTime:0,
      score:{ attackers:0, defenders:0 }, targetSite:'A', matchOver:false, winner:null,
    };
    this.bomb = {
      state:'idle', carrier:null, site:null, timer:40, beepTime:0, actionProgress:0,
      model:createBombModel(), position:new THREE.Vector3(), defuser:null, recoverer:null,
    };
    this.bomb.model.visible = false;
    this.scene.add(this.bomb.model);

    this.mapCtx = $('minimap').getContext('2d');
    this.bindUI();
    this.bindInput();
    this.resize();
    this.world.assetsReady.finally(() => this.revealLanding());
    setTimeout(() => { if (!$('landing').classList.contains('active')) this.revealLanding(); }, 2200);
    this.renderer.setAnimationLoop(() => this.loop());
  }

  revealLanding() {
    $('load-progress').style.width = '100%';
    setTimeout(() => {
      $('loading').style.opacity = '0';
      setTimeout(() => { $('loading').classList.remove('active'); $('landing').classList.add('active'); }, 450);
    }, 180);
  }

  bindUI() {
    document.querySelectorAll('.deploy').forEach((button) => {
      button.addEventListener('mouseenter', () => this.audio.uiClick('hover'));
      button.addEventListener('click', () => {
        this.audio.init(); this.audio.uiClick('confirm');
        this.beginMatch(button.dataset.team);
      });
    });
    $('resume').addEventListener('click', () => this.resume());
    $('return-menu').addEventListener('click', () => this.returnToMenu());
    document.querySelector('[data-close="buy"]').addEventListener('click', () => this.closeModal(true));
    document.querySelectorAll('[data-buy]').forEach((button) => button.addEventListener('click', () => this.purchase(button.dataset.buy)));
    $('sensitivity').addEventListener('input', (e) => { this.sensitivity=+e.target.value; $('sensitivity-value').textContent=this.sensitivity.toFixed(2); });
    $('fov').addEventListener('input', (e) => { this.camera.fov=+e.target.value;this.camera.updateProjectionMatrix();$('fov-value').textContent=e.target.value; });
    $('volume').addEventListener('input', (e) => { this.audio.setMasterVolume(+e.target.value);$('volume-value').textContent=`${Math.round(+e.target.value*100)}%`; });
    addEventListener('resize', () => this.resize());
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (['Tab','Space','KeyB'].includes(e.code)) e.preventDefault();
      this.keys[e.code] = true;
      if (!this.state.started) return;
      if(this.qaMode&&e.code==='F8'){e.preventDefault();this.qaAdvance(20);return}
      if (e.code === 'Tab') { $('scoreboard').classList.remove('hidden'); this.updateScoreboard(); }
      if (e.repeat && !['KeyE'].includes(e.code)) return;
      if (e.code === 'KeyR') this.startReload();
      if (e.code === 'Digit1') this.switchWeapon(this.player.primary);
      if (e.code === 'Digit2') this.switchWeapon('pistol');
      if (e.code === 'Digit3') this.switchWeapon('knife');
      if (e.code === 'Digit4') this.switchWeapon('grenade');
      if (e.code === 'KeyB') this.toggleBuy();
      if (e.code === 'KeyE') this.interactHeld = true;
      if (e.code === 'Space' && this.player?.alive && this.player.onGround && this.state.phase === 'combat') {
        this.player.verticalVelocity = 5.2; this.player.onGround = false;
      }
    });
    addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (e.code === 'Tab') $('scoreboard').classList.add('hidden');
      if (e.code === 'KeyE') { this.interactHeld = false; this.resetPlayerInteraction(); }
    });
    addEventListener('mousemove', (e) => {
      if (!this.isLocked || !this.player?.alive) return;
      const scale = .00165 * this.sensitivity;
      this.yaw -= e.movementX * scale;
      this.pitch -= e.movementY * scale;
      this.pitch = clamp(this.pitch, -1.48, 1.48);
      this.mouseDX += e.movementX; this.mouseDY += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.isLocked) return;
      this.mouseDown = true;
      if (!WEAPON_DATA[this.player.weapon].automatic) this.tryFire();
    });
    addEventListener('mouseup', (e) => { if (e.button===0) this.mouseDown=false; });
    addEventListener('wheel', (e) => {
      if (!this.state.started) return;
      const order=[this.player.primary,'pistol','knife','grenade'];let index=order.indexOf(this.player.weapon);index=(index+(e.deltaY>0?1:-1)+order.length)%order.length;this.switchWeapon(order[index]);
    }, { passive:true });
    this.canvas.addEventListener('click', () => { if(this.qaMode&&this.state.started&&this.isLocked&&!this.menuOpen)this.tryFire();else if (this.state.started && !this.isLocked && !this.menuOpen) this.resume(); });
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.canvas;
      if (!this.isLocked && this.state.started && !this.menuOpen && !this.state.matchOver) this.openPause();
      if (this.isLocked) { $('pause').classList.add('hidden'); this.menuOpen=null; }
    });
  }

  beginMatch(team) {
    $('landing').classList.remove('active');
    $('hud').classList.remove('hidden');
    this.rig.group.visible = true;
    this.clearEntities();
    this.state.started = true;
    this.state.phase = 'freeze';
    this.state.round = 0;
    this.state.score.attackers = 0;
    this.state.score.defenders = 0;
    this.state.matchOver = false;
    this.player = {
      id:0, name:'YOU', team, isPlayer:true, alive:true, health:100, armor:100,
      position:new THREE.Vector3(), velocity:new THREE.Vector3(), verticalVelocity:0, onGround:true,
      kills:0, deaths:0, money:3600, primary:'rifle', weapon:'rifle', ammo:{},
      crouching:false, actionProgress:0, bombCarrier:false, revealedUntil:0,
    };
    this.resetAmmo(this.player);
    this.entities.push(this.player);
    let id=1;
    for (const side of ['attackers','defenders']) {
      const count = side === team ? 4 : 5;
      const names = side === 'attackers' ? ATTACK_NAMES : DEFEND_NAMES;
      for (let i=0;i<count;i++) {
        const bot = {
          id:id++, name:names[i], team:side, isPlayer:false, alive:true, health:100, armor:100,
          position:new THREE.Vector3(), velocity:new THREE.Vector3(), kills:0, deaths:0, money:0,
          weapon:'rifle', ammo:30, route:[], routeIndex:0, target:null, seenTime:0, nextShot:0,
          state:'route', actionProgress:0, bombCarrier:false, revealedUntil:0, deathT:0, stuckTime:0,
        };
        bot.mesh = createBotVisual(side, bot);
        this.scene.add(bot.mesh);
        this.entities.push(bot); this.bots.push(bot);
      }
    }
    this.requestLock();
    setTimeout(()=>{if(this.state.started&&!this.isLocked&&!this.menuOpen)this.openPause()},350);
    this.showControls();
    this.startRound();
  }

  clearEntities() {
    for (const bot of this.bots) if (bot.mesh) this.scene.remove(bot.mesh);
    this.entities=[]; this.bots=[];
    this.bomb.model.visible=false; this.bomb.carrier=null;
  }

  startRound() {
    this.state.round++;
    this.state.phase='freeze'; this.state.freezeTime=5; this.state.roundTime=105; this.state.endTime=0;
    this.state.targetSite=Math.random()<.5?'A':'B';
    this.bomb.state='carried';this.bomb.site=null;this.bomb.timer=40;this.bomb.beepTime=0;this.bomb.actionProgress=0;this.bomb.defuser=null;this.bomb.recoverer=null;this.bomb.model.visible=false;
    const teamSlots={attackers:0,defenders:0};
    for(const e of this.entities){
      const slot=teamSlots[e.team]++;const spawn=this.world.spawns[e.team][slot%5];
      e.alive=true;e.health=100;e.armor=e.isPlayer?Math.max(e.armor,50):100;e.position.set(spawn[0],0,spawn[1]);e.velocity.set(0,0,0);e.verticalVelocity=0;e.onGround=true;e.actionProgress=0;e.bombCarrier=false;e.target=null;e.state='route';e.routeIndex=0;e.deathT=0;e.revealedUntil=0;
      if(!e.isPlayer){e.mesh.visible=true;e.mesh.position.set(e.position.x,0,e.position.z);e.mesh.rotation.set(0,e.team==='attackers'?0:Math.PI,0);e.mesh.userData.rig.shadow.material.opacity=.2;e.ammo=30;this.assignBotRoute(e,slot)}
      else{this.resetAmmo(e);this.rig.group.visible=true;this.player.weapon=this.player.primary;this.switchWeapon(this.player.primary);this.yaw=e.team==='attackers'?0:Math.PI;this.pitch=0;this.camera.rotation.set(0,this.yaw,0)}
    }
    const attackers=this.entities.filter(e=>e.team==='attackers');
    const carrier=this.player.team==='attackers'?this.player:attackers.find(e=>!e.isPlayer);
    this.setBombCarrier(carrier);
    this.updateHUD();this.updateScoreboard();
    $('freeze-round').textContent=this.state.round;
    $('freeze-title').textContent='PREPARE TO DEPLOY';
    $('freeze-sub').textContent=`${TEAM_LABEL[this.player.team]} · ${this.player.team==='attackers'?'ATTACK':'DEFEND'}`;
    document.querySelector('.buy-panel>p').textContent='Available during freeze time. Purchased weapons persist until death.';
    $('freeze-card').classList.add('show');
    this.showRadio(this.player.team==='attackers'?'Take a site and deploy the charge.':'Lock down the district.');
    this.audio.roundCue('start');
  }

  assignBotRoute(bot,slot) {
    const target=this.state.targetSite;
    if(bot.team==='attackers'){
      const routes=target==='A'?this.world.routes.attackA:this.world.routes.attackB;bot.route=routes[slot%routes.length].map(p=>new THREE.Vector2(...p));
    } else {
      let routes;if(slot<2)routes=this.world.routes.defendA;else if(slot<4)routes=this.world.routes.defendB;else routes=this.world.routes.defendMid;
      bot.route=routes[slot%routes.length].map(p=>new THREE.Vector2(...p));
    }
  }

  setBombCarrier(entity) {
    const recovered=this.bomb.state==='dropped';if(this.bomb.carrier)this.bomb.carrier.bombCarrier=false;
    this.bomb.carrier=entity;this.bomb.state='carried';this.bomb.recoverer=null;entity.bombCarrier=true;this.bomb.model.visible=false;
    if(recovered&&!entity.isPlayer){const site=this.world.sites[this.state.targetSite];entity.route=this.findGridPath(entity.position,new THREE.Vector3(site.x,0,site.z));entity.routeIndex=0;entity.state='route'}
  }

  resetAmmo(entity) {
    entity.ammo={};for(const [key,w] of Object.entries(WEAPON_DATA))entity.ammo[key]={mag:w.clip,reserve:w.reserve};
  }

  switchWeapon(name) {
    if(!this.player?.alive||!WEAPON_DATA[name]||this.player.actionProgress>0||this.playerObjectiveActive())return;
    this.player.weapon=name;this.player.reloadEnd=0;this.rig.setWeapon(name);
    document.querySelectorAll('.inventory>div').forEach(el=>el.classList.toggle('active',({1:this.player.primary,2:'pistol',3:'knife',4:'grenade'}[el.dataset.slot]===name)));
    this.updateWeaponHUD();
  }

  toggleBuy() {
    if(this.menuOpen==='buy'){this.closeModal(true);return}
    if(this.state.phase!=='freeze'||!this.player?.alive){this.showRadio('Requisitions are closed.');return}
    this.menuOpen='buy';$('buy-menu').classList.remove('hidden');$('buy-money').textContent=`$${this.player.money.toLocaleString()}`;document.exitPointerLock?.();this.audio.uiClick('default');
  }
  closeModal(lock=false){$('buy-menu').classList.add('hidden');this.menuOpen=null;if(lock)this.requestLock()}
  purchase(item){
    if(this.state.phase!=='freeze'){this.audio.uiClick('error');this.showRadio('Requisitions are closed.');return}
    const costs={rifle:2700,heavy:3100,armor:1000,grenade:300};const cost=costs[item];
    if(this.player.money<cost){this.audio.uiClick('error');this.showRadio('Insufficient funds.');return}
    if(item==='armor'){if(this.player.armor>=100){this.showRadio('Armor is already full.');return}this.player.armor=100}
    else if(item==='grenade'){this.player.ammo.grenade.mag=1}
    else{this.player.primary=item;this.player.ammo[item]={mag:WEAPON_DATA[item].clip,reserve:WEAPON_DATA[item].reserve};this.switchWeapon(item)}
    this.player.money-=cost;this.audio.uiClick('confirm');$('buy-money').textContent=`$${this.player.money.toLocaleString()}`;this.updateHUD();
  }

  openPause(){if(!this.state.started)return;this.menuOpen='pause';$('pause').classList.remove('hidden');this.mouseDown=false}
  resume(){this.audio.init();this.menuOpen=null;$('pause').classList.add('hidden');$('buy-menu').classList.add('hidden');this.requestLock()}
  requestLock(){if(this.qaMode){this.isLocked=true;return}try{const request=this.canvas.requestPointerLock?.();request?.catch?.(()=>{if(this.state.started)this.openPause()})}catch{if(this.state.started)this.openPause()}}
  returnToMenu(){this.state.started=false;this.state.phase='landing';this.menuOpen=null;$('pause').classList.add('hidden');$('hud').classList.add('hidden');$('landing').classList.add('active');this.rig.group.visible=false;this.clearEntities();document.exitPointerLock?.()}

  startReload() {
    if(!this.player?.alive||this.player.actionProgress>0||this.playerObjectiveActive())return;const name=this.player.weapon,w=WEAPON_DATA[name],ammo=this.player.ammo[name];if(!ammo||w.reload===0||ammo.mag>=w.clip||ammo.reserve<=0||this.player.reloadEnd>this.time)return;
    this.player.reloadEnd=this.time+w.reload;this.player.reloadWeapon=name;this.rig.reload(w.reload);this.audio.reload({weapon:name==='pistol'?'pistol':'rifle'});this.updateWeaponHUD();
  }

  finishReload() {
    if(!this.player.reloadEnd||this.time<this.player.reloadEnd)return;const name=this.player.reloadWeapon,w=WEAPON_DATA[name],ammo=this.player.ammo[name];if(ammo){const need=w.clip-ammo.mag,take=Math.min(need,ammo.reserve);ammo.mag+=take;ammo.reserve-=take}this.player.reloadEnd=0;this.updateWeaponHUD();
  }

  updateHUD() {
    if(!this.player)return;
    $('health').textContent=Math.max(0,Math.ceil(this.player.health));$('armor').textContent=Math.max(0,Math.ceil(this.player.armor));
    $('attack-score').textContent=this.state.score.attackers;$('defend-score').textContent=this.state.score.defenders;
    $('round-label').textContent=`ROUND ${this.state.round} / FIRST TO 5`;
    $('money').innerHTML=`$<b>${this.player.money.toLocaleString()}</b>`;$('location-label').textContent=this.world.locationAt(this.player.position.x,this.player.position.z);
    this.updateWeaponHUD();this.updatePips();this.updateBombHUD();
  }
  updateWeaponHUD(){if(!this.player)return;const name=this.player.weapon,w=WEAPON_DATA[name],ammo=this.player.ammo[name];$('weapon-mode').textContent=this.player.reloadEnd>this.time?'RELOADING':w.mode;$('weapon-name').textContent=w.name;$('ammo-mag').textContent=name==='knife'?'—':ammo?.mag??0;$('ammo-reserve').textContent=name==='knife'?'—':ammo?.reserve??0}
  updatePips(){for(const team of ['attackers','defenders']){const el=$(team==='attackers'?'attack-pips':'defend-pips');const members=this.entities.filter(e=>e.team===team);el.innerHTML=members.map(e=>`<i class="${e.alive?'':'dead'}"></i>`).join('')}}
  updateBombHUD(){const label={carried:this.bomb.carrier===this.player?'CHARGE CARRIED':'CHARGE IN PLAY',dropped:'CHARGE DROPPED',planting:'DEPLOYING CHARGE',planted:`CHARGE ACTIVE · ${Math.ceil(this.bomb.timer)}S`,defused:'CHARGE DISARMED',exploded:'DETONATED',idle:'STANDBY'}[this.bomb.state]||'OBJECTIVE';$('bomb-status').textContent=label;$('bomb-indicator').classList.toggle('urgent',this.bomb.state==='planted')}

  updateScoreboard(){if(!this.player)return;$('scoreboard-score').textContent=`${this.state.score.attackers} — ${this.state.score.defenders}`;let html='';for(const team of ['attackers','defenders']){html+=`<div class="score-team-title ${TEAM_CLASS[team]}">${TEAM_LABEL[team]}</div>`;for(const e of this.entities.filter(x=>x.team===team)){html+=`<div class="score-row ${TEAM_CLASS[team]} ${e.isPlayer?'me':''}"><i></i><span>${e.name}${e.bombCarrier?' · ◇':''}</span><b>${e.kills}</b><span>${e.deaths}</span><span>${e.isPlayer?'LOCAL':'BOT'}</span></div>`}}$('score-rows').innerHTML=html}

  showControls(){const el=$('controls-toast');el.classList.add('show');clearTimeout(this.controlsTimeout);this.controlsTimeout=setTimeout(()=>el.classList.remove('show'),7000)}
  showRadio(text){const el=$('radio');el.querySelector('b').textContent=text;el.classList.add('show');clearTimeout(this.radioTimeout);this.radioTimeout=setTimeout(()=>el.classList.remove('show'),2600)}
  showBanner(title,sub='',status='ROUND STATUS',duration=2800){const el=$('event-banner');el.querySelector('small').textContent=status;el.querySelector('b').textContent=title;el.querySelector('span').textContent=sub;el.classList.add('show');clearTimeout(this.bannerTimeout);this.bannerTimeout=setTimeout(()=>el.classList.remove('show'),duration)}

  resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))}

  qaAdvance(seconds=20){if(!this.qaMode||!this.state.started)return;this.qaStepping=true;const step=.05,frames=Math.ceil(seconds/step);for(let i=0;i<frames;i++){this.time+=step;this.updatePhase(step);this.updatePlayer(step);this.updateBots(step);this.updateBomb(step);this.effects.update(step)}this.qaStepping=false;this.updateFrameHUD();this.drawMinimap()}

  updatePlayer(dt) {
    if(!this.player)return;
    const p=this.player;
    this.finishReload();
    if(!p.alive){
      this.camera.rotation.z=THREE.MathUtils.damp(this.camera.rotation.z,.08,3,dt);
      this.camera.position.set(p.position.x,p.position.y+1.1,p.position.z);
      return;
    }
    this.camera.rotation.z=THREE.MathUtils.damp(this.camera.rotation.z,0,8,dt);
    p.crouching=Boolean(this.keys.ControlLeft||this.keys.ControlRight);
    const canMove=this.state.phase==='combat'&&this.isLocked;
    const forward=(this.keys.KeyW?1:0)-(this.keys.KeyS?1:0);
    const strafe=(this.keys.KeyD?1:0)-(this.keys.KeyA?1:0);
    const wish=new THREE.Vector3();
    if(canMove&&(forward||strafe)){
      wish.set(
        -Math.sin(this.yaw)*forward+Math.cos(this.yaw)*strafe,
        0,
        -Math.cos(this.yaw)*forward-Math.sin(this.yaw)*strafe
      ).normalize();
    }
    const walking=this.keys.ShiftLeft||this.keys.ShiftRight;
    const maxSpeed=p.crouching?2.35:walking?2.65:5.25;
    const accel=p.onGround?17:5.5;
    p.velocity.x=THREE.MathUtils.damp(p.velocity.x,wish.x*maxSpeed,accel,dt);
    p.velocity.z=THREE.MathUtils.damp(p.velocity.z,wish.z*maxSpeed,accel,dt);
    if(!canMove){p.velocity.x=THREE.MathUtils.damp(p.velocity.x,0,22,dt);p.velocity.z=THREE.MathUtils.damp(p.velocity.z,0,22,dt)}

    p.verticalVelocity-=12.8*dt;
    p.position.y+=p.verticalVelocity*dt;
    if(p.position.y<=0){p.position.y=0;p.verticalVelocity=0;p.onGround=true}
    this.moveWithCollision(p,p.velocity.x*dt,p.velocity.z*dt,.34);

    const speed=Math.hypot(p.velocity.x,p.velocity.z);
    if(p.onGround&&speed>1.1&&canMove){
      const interval=walking?.55:p.crouching?.68:.36;
      if(this.time-this.lastStep>interval){this.lastStep=this.time;this.audio.footstep(this.world.surfaceAt(p.position.x,p.position.z),{volume:walking?.35:p.crouching?.2:.55,speed:speed/5});this.revealNearbySound(p,walking?4:p.crouching?2:9)}
    }
    const eyeTarget=p.crouching?1.25:1.68;
    p.eyeHeight=THREE.MathUtils.damp(p.eyeHeight??1.68,eyeTarget,13,dt);
    this.camera.position.set(p.position.x,p.position.y+p.eyeHeight,p.position.z);
    this.camera.rotation.set(this.pitch,this.yaw,0,'YXZ');
    this.rig.update(dt,this.time,{speed,crouch:p.crouching,airborne:!p.onGround,mouseX:this.mouseDX,mouseY:this.mouseDY});
    this.mouseDX=THREE.MathUtils.damp(this.mouseDX,0,18,dt);this.mouseDY=THREE.MathUtils.damp(this.mouseDY,0,18,dt);
    if(this.mouseDown&&WEAPON_DATA[p.weapon].automatic)this.tryFire();
    this.recoilBloom=THREE.MathUtils.damp(this.recoilBloom,0,9,dt);
    $('crosshair').style.setProperty('--gap',`${7+this.recoilBloom*18+Math.min(10,speed*1.15)}px`);
  }

  moveWithCollision(entity,dx,dz,radius=.32) {
    const pos=entity.position;
    const tryAxis=(axis,delta)=>{
      if(!delta)return;const before=pos[axis];pos[axis]+=delta;
      pos.x=clamp(pos.x,-29.1,29.1);pos.z=clamp(pos.z,-29.1,29.1);
      for(const c of this.world.colliders){
        if(pos.y>c.height-.12)continue;
        const nx=clamp(pos.x,c.minX,c.maxX),nz=clamp(pos.z,c.minZ,c.maxZ);const ox=pos.x-nx,oz=pos.z-nz;
        if(ox*ox+oz*oz<radius*radius){pos[axis]=before;if(entity.velocity)entity.velocity[axis]=0;break}
      }
    };
    tryAxis('x',dx);tryAxis('z',dz);
  }

  tryFire() {
    const p=this.player;if(!p?.alive||p.actionProgress>0||this.playerObjectiveActive()||this.state.phase!=='combat'||!this.isLocked||!$('scoreboard').classList.contains('hidden'))return;
    const name=p.weapon,w=WEAPON_DATA[name];
    if(this.time-this.lastShotAt<w.rate||p.reloadEnd>this.time)return;
    if(name==='grenade'){this.throwSmoke();return}
    if(name==='knife'){this.lastShotAt=this.time;this.rig.kick(.45);this.audio.knife();this.performHitscan(w,true);return}
    const ammo=p.ammo[name];
    if(!ammo||ammo.mag<=0){if(this.time-this.lastEmptyAt>.3){this.lastEmptyAt=this.time;this.audio.empty()}return}
    ammo.mag--;this.lastShotAt=this.time;this.recoilBloom=Math.min(1.2,this.recoilBloom+.18);
    this.pitch=clamp(this.pitch+w.recoil*(.8+Math.random()*.35),-1.48,1.48);
    this.yaw+=(Math.random()-.5)*w.recoil*.52;
    this.rig.kick(name==='heavy'?1.2:1);
    if(name==='pistol')this.audio.pistol();else this.audio.rifle({pitch:name==='heavy'?.86:1});
    this.performHitscan(w,false);
    p.revealedUntil=this.time+1.25;this.revealNearbySound(p,22);
    this.updateWeaponHUD();
  }

  performHitscan(w,melee=false) {
    const origin=this.camera.getWorldPosition(new THREE.Vector3());
    const direction=this.camera.getWorldDirection(new THREE.Vector3());
    if(!melee){
      const speed=Math.hypot(this.player.velocity.x,this.player.velocity.z);
      const spread=w.spread+w.moveSpread*clamp(speed/5.25,0,1)+(this.player.onGround?0:.025)+this.recoilBloom*.004;
      const right=new THREE.Vector3().crossVectors(direction,this.camera.up).normalize();const up=new THREE.Vector3().crossVectors(right,direction).normalize();
      direction.addScaledVector(right,(Math.random()-.5)*spread).addScaledVector(up,(Math.random()-.5)*spread).normalize();
    }
    this.raycaster.set(origin,direction);this.raycaster.far=w.range;
    const objects=[...this.world.shootables];
    for(const e of this.bots)if(e.alive)objects.push(...e.mesh.userData.rig.hitMeshes);
    const hit=this.raycaster.intersectObjects(objects,false)[0];
    const end=hit?hit.point.clone():origin.clone().addScaledVector(direction,w.range);
    if(!melee)this.effects.tracer(origin.clone().addScaledVector(direction,.5),end,'#ffd189');
    if(hit){
      const target=hit.object.userData.entity;
      if(target&&target.alive){
        const part=hit.object.userData.hitPart||'body';const headshot=part==='head';
        if(target.team!==this.player.team){
          const mult=headshot?3.85:part==='legs'?.72:1;this.applyDamage(target,w.damage*mult,this.player,headshot);this.showHitmarker(headshot);this.audio.hit(headshot);this.effects.impact(hit.point,direction.clone().negate(),'flesh');
        }
      }else{
        const normal=hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld)||direction.clone().negate();this.effects.impact(hit.point,normal,'wall');
      }
    }
  }

  throwSmoke() {
    const ammo=this.player.ammo.grenade;if(!ammo?.mag)return;
    ammo.mag=0;this.lastShotAt=this.time;const origin=this.camera.position.clone(),dir=this.camera.getWorldDirection(new THREE.Vector3());
    this.raycaster.set(origin,dir);this.raycaster.far=14;const hit=this.raycaster.intersectObjects(this.world.shootables,false)[0];const target=hit?hit.point.clone():origin.clone().addScaledVector(dir,13);target.y=.05;
    this.rig.kick(.35);this.showRadio('Smoke deployed.');
    setTimeout(()=>{if(!this.state.started)return;this.effects.smoke(target,12);this.audio.bombDefuse({volume:.35})},280);
    this.updateWeaponHUD();setTimeout(()=>{if(this.player?.alive)this.switchWeapon(this.player.primary)},520);
  }

  showHitmarker(headshot=false){const el=$('hitmarker');el.classList.remove('show','head');void el.offsetWidth;if(headshot)el.classList.add('head');el.classList.add('show')}

  applyDamage(target,raw,attacker,headshot=false) {
    if(!target.alive||this.state.phase!=='combat')return;
    const absorbed=target.armor>0?raw*.22:0;target.armor=Math.max(0,target.armor-absorbed*.65);const damage=raw-absorbed;target.health-=damage;
    if(target.isPlayer){this.damageFade=.72;$('damage-vignette').classList.add('show');this.audio.damage({intensity:damage/35});this.updateHUD()}
    if(target.health<=0)this.killEntity(target,attacker,headshot);
  }

  killEntity(target,killer,headshot=false) {
    if(!target.alive)return;target.alive=false;target.health=0;target.deaths++;target.velocity.set(0,0,0);if(killer){killer.kills++;if(killer.isPlayer){killer.money=Math.min(16000,killer.money+300)}}
    if(target.bombCarrier)this.dropBomb(target.position);
    if(target.isPlayer){this.rig.group.visible=false;this.mouseDown=false;this.showRadio('You are down. Squad AI remains active.')}else{target.deathT=0}
    this.addKillFeed(killer,target,headshot);this.updatePips();this.updateScoreboard();this.checkRoundEnd();
  }

  addKillFeed(killer,victim,headshot){const feed=$('kill-feed'),el=document.createElement('div');el.className=`kill-item ${headshot?'head':''}`;const kc=TEAM_CLASS[killer?.team]||'',vc=TEAM_CLASS[victim.team];el.innerHTML=`<span class="${kc}">${killer?.name||'WORLD'}</span><i>⌁</i><span class="${vc}">${victim.name}</span>`;feed.prepend(el);setTimeout(()=>el.remove(),4800);while(feed.children.length>5)feed.lastElementChild.remove()}

  dropBomb(position) {
    if(this.bomb.carrier)this.bomb.carrier.bombCarrier=false;this.bomb.carrier=null;this.bomb.state='dropped';this.bomb.position.copy(position);this.bomb.position.y=.16;this.bomb.model.position.copy(this.bomb.position);this.bomb.model.rotation.set(0,Math.random()*Math.PI,0);this.bomb.model.visible=true;this.assignBombRecovery();this.showBanner('CHARGE DROPPED','VANGUARD MUST RECOVER THE DEVICE','OBJECTIVE',1800);this.showRadio('The charge is down!');this.updateBombHUD();
  }

  checkRoundEnd() {
    if(this.state.phase!=='combat')return;const a=this.entities.filter(e=>e.team==='attackers'&&e.alive).length,d=this.entities.filter(e=>e.team==='defenders'&&e.alive).length;
    if(d===0)this.endRound('attackers',this.bomb.state==='planted'?'Site secured':'Enemy team eliminated');
    else if(a===0&&this.bomb.state!=='planted')this.endRound('defenders','Enemy team eliminated');
  }

  endRound(winner,reason) {
    if(this.state.phase!=='combat')return;
    this.state.phase='ended';this.state.endTime=4.5;this.state.winner=winner;this.state.score[winner]++;
    const won=winner===this.player.team;this.player.money=Math.min(16000,this.player.money+(won?3250:1900));
    this.mouseDown=false;this.bomb.defuser=null;
    $('phase-label').textContent='ROUND COMPLETE';
    this.showBanner(`${TEAM_LABEL[winner]} WIN`,reason.toUpperCase(),`ROUND ${this.state.round}`,3900);
    $('cinematic-bars').classList.add('show');this.audio.roundCue(won?'win':'lose');
    this.updateHUD();this.updateScoreboard();
    if(this.state.score[winner]>=5){this.state.matchOver=true;this.state.endTime=7;setTimeout(()=>this.showBanner(`${TEAM_LABEL[winner]} TAKE THE OPERATION`,`${this.state.score.attackers} — ${this.state.score.defenders}`,'MATCH COMPLETE',5800),900)}
  }

  updatePhase(dt) {
    if(this.state.phase==='freeze'){
      this.state.freezeTime=Math.max(0,this.state.freezeTime-dt);
      if(this.state.freezeTime<=0){this.state.phase='combat';if(this.menuOpen==='buy'){document.querySelector('.buy-panel>p').textContent='Buy time expired. Close requisitions to return to the round.';$('buy-time').textContent='CLOSED'}$('freeze-card').classList.remove('show');$('phase-label').textContent='ROUND LIVE';this.showRadio('Round live. Move out.');}
    }else if(this.state.phase==='combat'){
      if(this.bomb.state!=='planted'){
        this.state.roundTime=Math.max(0,this.state.roundTime-dt);
        if(this.state.roundTime<=0)this.endRound('defenders','Operation timer expired');
      }
    }else if(this.state.phase==='ended'){
      this.state.endTime-=dt;
      if(this.state.endTime<=0){$('cinematic-bars').classList.remove('show');if(this.state.matchOver)this.returnToMenu();else{this.rig.group.visible=true;this.startRound()}}
    }
  }

  resetPlayerInteraction(){if(!this.player)return;this.player.actionProgress=0;if(this.player.bombCarrier&&this.bomb.state==='planting')this.bomb.state='carried';$('interact').classList.remove('show')}
  playerObjectiveActive(){const p=this.player;if(!p||!this.interactHeld)return false;return Boolean((p.bombCarrier&&p.team==='attackers'&&this.siteAt(p.position))||(this.bomb.state==='planted'&&p.team==='defenders'&&p.position.distanceTo(this.bomb.position)<1.65))}
  revealNearbySound(source,radius){if(this.entities.some(e=>e.team!==source.team&&e.alive&&e.position.distanceTo(source.position)<radius)){source.revealedUntil=Math.max(source.revealedUntil,this.time+.85);source.soundRadius=radius}}

  updateBots(dt) {
    if(this.bomb.state==='dropped'&&(!this.bomb.recoverer||!this.bomb.recoverer.alive))this.assignBombRecovery();
    for(const bot of this.bots){
      animateBot(bot,this.time,dt);
      if(!bot.alive){continue}
      if(this.state.phase!=='combat'){bot.mesh.position.set(bot.position.x,bot.position.y,bot.position.z);continue}
      if(bot.reloadEnd&&this.time>=bot.reloadEnd){bot.reloadEnd=0;bot.ammo=30}
      if(this.bomb.state==='dropped'&&bot.team==='attackers'&&bot.position.distanceTo(this.bomb.position)<1.2)this.setBombCarrier(bot);
      if(this.bomb.state==='dropped'&&bot===this.bomb.recoverer){bot.target=null;bot.state='recover';this.followRoute(bot,dt,3.9);bot.mesh.position.set(bot.position.x,bot.position.y,bot.position.z);continue}

      let target=this.findBotTarget(bot);
      if(target&&bot.bombCarrier&&this.bomb.state!=='planted'){
        const site=this.world.sites[this.state.targetSite],siteDistance=Math.hypot(bot.position.x-site.x,bot.position.z-site.z),enemyDistance=bot.position.distanceTo(target.position);
        if(siteDistance>2.4&&enemyDistance>11)target=null;
      }
      if(target){
        if(bot.bombCarrier){this.bomb.state='carried';bot.actionProgress=0}
        if(this.bomb.defuser===bot){this.bomb.defuser=null;bot.actionProgress=0}
        if(bot.target!==target){bot.target=target;bot.seenTime=this.time}
        bot.state='engage';
        const to=target.position.clone().sub(bot.position);const dist=to.length();to.y=0;to.normalize();
        this.turnBot(bot,to,dt,6.5);
        const reaction=.55+(bot.id%4)*.08;
        if(dist>11&&this.time-bot.seenTime<1.3)this.moveBot(bot,to,1.25,dt);
        else if(dist<7){const strafe=new THREE.Vector3(-to.z,0,to.x).multiplyScalar((bot.id%2)*2-1);this.moveBot(bot,strafe,1.05,dt)}
        if(this.time-bot.seenTime>reaction&&this.time>=bot.nextShot)this.botShoot(bot,target,dist);
      }else{
        bot.target=null;bot.seenTime=0;
        if(bot.reloadEnd)continue;
        if(this.bomb.state==='planted'&&bot.team==='defenders'){
          if(!bot.retakeAssigned)this.assignRetake(bot);
          const dist=bot.position.distanceTo(this.bomb.position);
          if(dist<1.55){bot.state='defuse';bot.velocity.multiplyScalar(.2);bot.actionProgress+=dt;this.bomb.defuser=bot;if(bot.actionProgress>=5)this.defuseBomb(bot)}
          else{bot.actionProgress=0;this.followRoute(bot,dt,3.9)}
        }else if(bot.bombCarrier&&bot.team==='attackers'){
          const site=this.world.sites[this.state.targetSite];const dist=Math.hypot(bot.position.x-site.x,bot.position.z-site.z);
          if(dist<2.25){bot.state='plant';bot.velocity.multiplyScalar(.25);bot.actionProgress+=dt;this.bomb.state='planting';if(bot.actionProgress>=3)this.plantBomb(bot,this.state.targetSite)}
          else{this.bomb.state='carried';bot.actionProgress=0;this.followRoute(bot,dt,3.65)}
        }else{
          bot.actionProgress=0;this.followRoute(bot,dt,bot.team==='attackers'?3.55:3.1);
        }
      }
      bot.mesh.position.set(bot.position.x,bot.position.y,bot.position.z);
    }
    // Keep teammates from occupying exactly the same spot.
    for(let i=0;i<this.bots.length;i++)for(let j=i+1;j<this.bots.length;j++){
      const a=this.bots[i],b=this.bots[j];if(!a.alive||!b.alive)continue;const dx=a.position.x-b.position.x,dz=a.position.z-b.position.z,ds=dx*dx+dz*dz;if(ds>.001&&ds<.38){const d=Math.sqrt(ds),push=(.62-d)*.012;this.moveWithCollision(a,dx/d*push,dz/d*push,.31);this.moveWithCollision(b,-dx/d*push,-dz/d*push,.31)}
    }
    if(this.player?.alive)for(const bot of this.bots){if(!bot.alive)continue;let dx=bot.position.x-this.player.position.x,dz=bot.position.z-this.player.position.z,ds=dx*dx+dz*dz;if(ds<.72){if(ds<.001){dx=Math.cos(bot.id);dz=Math.sin(bot.id);ds=1}const d=Math.sqrt(ds),push=.88-d;this.moveWithCollision(bot,dx/d*push,dz/d*push,.31)}}
    for(const bot of this.bots)if(bot.alive)bot.mesh.position.set(bot.position.x,bot.position.y,bot.position.z);
  }

  findBotTarget(bot) {
    let best=null,bestDist=Infinity;
    for(const enemy of this.entities){
      if(!enemy.alive||enemy.team===bot.team)continue;const dist=bot.position.distanceTo(enemy.position);if(dist>34||dist>=bestDist)continue;
      const dir=enemy.position.clone().sub(bot.position);dir.y=0;dir.normalize();const forward=new THREE.Vector3(-Math.sin(bot.mesh.rotation.y),0,-Math.cos(bot.mesh.rotation.y));
      const alerted=(enemy.revealedUntil>this.time&&dist<=(enemy.soundRadius||34))||dist<7;if(!alerted&&forward.dot(dir)<-.05)continue;
      if(this.hasLineOfSight(bot,enemy)){best=enemy;bestDist=dist;enemy.revealedUntil=Math.max(enemy.revealedUntil,this.time+.22);enemy.soundRadius=34}
    }
    return best;
  }

  hasLineOfSight(a,b) {
    const start=a.position.clone();start.y+=1.52;const end=b.position.clone();end.y+=(b.isPlayer?(b.eyeHeight||1.55):1.5);const dir=end.clone().sub(start);const dist=dir.length();dir.normalize();
    for(const smoke of this.effects.smokes)if(distancePointToSegment2D(smoke.group.position,start,end)<2.65)return false;
    this.raycaster.set(start,dir);this.raycaster.far=Math.max(0,dist-.32);return this.raycaster.intersectObjects(this.world.shootables,false).length===0;
  }

  turnBot(bot,dir,dt,speed=4.5){const desired=Math.atan2(-dir.x,-dir.z);bot.mesh.rotation.y=angleDamp(bot.mesh.rotation.y,desired,speed,dt)}

  followRoute(bot,dt,speed) {
    if(!bot.route?.length||bot.routeIndex>=bot.route.length){bot.velocity.multiplyScalar(Math.max(0,1-dt*5));return}
    const waypoint=bot.route[bot.routeIndex];const dir=new THREE.Vector3(waypoint.x-bot.position.x,0,waypoint.y-bot.position.z);const dist=dir.length();
    if(dist<.72){bot.routeIndex++;return}
    dir.normalize();this.turnBot(bot,dir,dt);this.moveBot(bot,dir,speed,dt);
  }

  moveBot(bot,dir,speed,dt) {
    bot.velocity.x=THREE.MathUtils.damp(bot.velocity.x,dir.x*speed,7.5,dt);bot.velocity.z=THREE.MathUtils.damp(bot.velocity.z,dir.z*speed,7.5,dt);
    const bx=bot.position.x,bz=bot.position.z,steps=Math.max(1,Math.ceil(dt/.055)),stepDt=dt/steps;for(let i=0;i<steps;i++)this.moveWithCollision(bot,bot.velocity.x*stepDt,bot.velocity.z*stepDt,.31);
    const moved=Math.hypot(bot.position.x-bx,bot.position.z-bz);if(moved<.002){bot.stuckTime+=dt;if(bot.stuckTime>.7){bot.routeIndex=Math.min(bot.route.length-1,bot.routeIndex+1);bot.stuckTime=0}}else bot.stuckTime=0;
  }

  botShoot(bot,target,dist) {
    if(bot.ammo<=0){bot.reloadEnd=this.time+2.1;bot.state='reload';return}
    bot.ammo--;bot.nextShot=this.time+.22+Math.random()*.2;bot.revealedUntil=this.time+1.1;this.revealNearbySound(bot,20);
    const origin=bot.position.clone().add(new THREE.Vector3(0,1.48,0));const aim=target.position.clone().add(new THREE.Vector3(0,target.isPlayer?(target.eyeHeight||1.55)*.74:1.23,0));
    const accuracy=clamp(.62-dist*.016-Math.hypot(bot.velocity.x,bot.velocity.z)*.03,.14,.55);const hit=Math.random()<accuracy;const headshot=hit&&Math.random()<.055;
    if(!hit)aim.add(new THREE.Vector3((Math.random()-.5)*1.4,(Math.random()-.5)*1.1,(Math.random()-.5)*1.4));
    else if(headshot)aim.y=target.position.y+(target.isPlayer?(target.eyeHeight||1.6):1.93);
    const direction=aim.clone().sub(origin).normalize();this.raycaster.set(origin,direction);this.raycaster.far=dist+2;const wallHit=this.raycaster.intersectObjects(this.world.shootables,false)[0];const end=wallHit&&wallHit.distance<origin.distanceTo(aim)?wallHit.point:aim;
    this.effects.tracer(origin,end,bot.team==='attackers'?'#e6a957':'#8bc5dd');
    const playerDistance=this.player?.position.distanceTo(bot.position)||20;this.audio.rifle({volume:clamp(.48-playerDistance*.012,.08,.42),pitch:.92+Math.random()*.12});
    if(wallHit&&wallHit.distance<origin.distanceTo(aim)){const normal=wallHit.face?.normal?.clone().transformDirection(wallHit.object.matrixWorld)||direction.clone().negate();this.effects.impact(wallHit.point,normal,'wall');return}
    if(hit&&target.alive){const damage=headshot?68:16+Math.random()*8;this.applyDamage(target,damage,bot,headshot)}
  }

  assignRetake(bot) {
    const site=this.world.sites[this.bomb.site];const start=new THREE.Vector2(bot.position.x,bot.position.z);const side=site.name==='A'?-1:1;
    bot.route=[start,new THREE.Vector2(bot.position.x,-17.3),new THREE.Vector2(side*10.8,-17.3),new THREE.Vector2(side*10.8,-8),new THREE.Vector2(side*14,-6.8),new THREE.Vector2(site.x,site.z)];bot.routeIndex=1;bot.retakeAssigned=true;bot.actionProgress=0;
  }

  assignBombRecovery(){
    const candidates=this.bots.filter(b=>b.team==='attackers'&&b.alive);if(!candidates.length){this.bomb.recoverer=null;return}
    candidates.sort((a,b)=>a.position.distanceToSquared(this.bomb.position)-b.position.distanceToSquared(this.bomb.position));const bot=candidates[0];this.bomb.recoverer=bot;bot.route=this.findGridPath(bot.position,this.bomb.position);bot.routeIndex=0;bot.state='recover';bot.target=null;
  }

  findGridPath(start,end){
    const step=1.25,min=-28.1,count=Math.ceil(56.2/step)+1,key=(x,z)=>`${x},${z}`,worldPos=(x,z)=>new THREE.Vector2(min+x*step,min+z*step);
    const walkable=(x,z)=>{if(x<0||z<0||x>=count||z>=count)return false;const p=worldPos(x,z);for(const c of this.world.colliders){const nx=clamp(p.x,c.minX,c.maxX),nz=clamp(p.y,c.minZ,c.maxZ),dx=p.x-nx,dz=p.y-nz;if(dx*dx+dz*dz<.44*.44)return false}return true};
    const nearest=(p)=>{const gx=clamp(Math.round((p.x-min)/step),0,count-1),gz=clamp(Math.round((p.z-min)/step),0,count-1);for(let r=0;r<5;r++)for(let x=gx-r;x<=gx+r;x++)for(let z=gz-r;z<=gz+r;z++)if(walkable(x,z))return[x,z];return[gx,gz]};
    const [sx,sz]=nearest(start),[gx,gz]=nearest(end),startKey=key(sx,sz),goalKey=key(gx,gz),open=[{x:sx,z:sz,f:0}],gScore=new Map([[startKey,0]]),came=new Map(),closed=new Set();
    const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];let found=false,guard=0;
    while(open.length&&guard++<5000){open.sort((a,b)=>b.f-a.f);const cur=open.pop(),ck=key(cur.x,cur.z);if(closed.has(ck))continue;if(ck===goalKey){found=true;break}closed.add(ck);for(const [dx,dz]of dirs){const nx=cur.x+dx,nz=cur.z+dz,nk=key(nx,nz);if(closed.has(nk)||!walkable(nx,nz))continue;if(dx&&dz&&(!walkable(cur.x+dx,cur.z)||!walkable(cur.x,cur.z+dz)))continue;const score=gScore.get(ck)+(dx&&dz?1.414:1);if(score>=(gScore.get(nk)??Infinity))continue;gScore.set(nk,score);came.set(nk,ck);open.push({x:nx,z:nz,f:score+Math.hypot(gx-nx,gz-nz)})}}
    if(!found)return[new THREE.Vector2(end.x,end.z)];const cells=[];let current=goalKey;while(current!==startKey){const [x,z]=current.split(',').map(Number);cells.push(worldPos(x,z));current=came.get(current);if(!current)break}cells.reverse();cells.push(new THREE.Vector2(end.x,end.z));return cells;
  }

  updateBomb(dt) {
    if(!this.player)return;
    this.updatePlayerObjective(dt);
    if(this.bomb.state==='carried'&&this.bomb.carrier&&!this.bomb.carrier.alive)this.dropBomb(this.bomb.carrier.position);
    if(this.bomb.state==='dropped'){
      this.bomb.model.rotation.y+=dt*.65;
      if(this.player.alive&&this.player.team==='attackers'&&this.player.position.distanceTo(this.bomb.position)<1.15){this.setBombCarrier(this.player);this.showRadio('Charge recovered.');this.updateBombHUD()}
    }
    if(this.bomb.state==='planted'){
      this.bomb.timer=Math.max(0,this.bomb.timer-dt);this.bomb.beepTime-=dt;const urgency=1-this.bomb.timer/40;
      if(this.bomb.beepTime<=0){this.bomb.beepTime=.92-urgency*.68;this.audio.bombBeep({urgency,volume:.62});this.bomb.model.userData.screen.material.color.set(this.bomb.model.userData.screen.material.color.getHex()===0xffaa55?0xdf4d31:0xffaa55)}
      this.bomb.model.rotation.y+=dt*.08;
      if(this.bomb.timer<=0){this.bomb.state='exploded';this.effects.explosion(this.bomb.position);this.audio.bombExplosion();$('flash').style.opacity='1';setTimeout(()=>$('flash').style.opacity='0',90);this.endRound('attackers','Charge detonated')}
    }
    this.updateBombHUD();
  }

  updatePlayerObjective(dt) {
    const p=this.player,interact=$('interact');if(!p.alive||this.state.phase!=='combat'){interact.classList.remove('show');return}
    let active=false,label='',sub='',duration=1;
    if(p.bombCarrier&&p.team==='attackers'){
      const site=this.siteAt(p.position);
      if(site){active=true;label=`<span class="key-hint">E</span> HOLD TO DEPLOY CHARGE`;sub=`PLANTING AT SITE ${site.name}`;duration=3;
        if(this.interactHeld){p.actionProgress+=dt;this.bomb.state='planting';if(p.actionProgress>=duration)this.plantBomb(p,site.name)}else{p.actionProgress=Math.max(0,p.actionProgress-dt*1.8);if(p.actionProgress===0)this.bomb.state='carried'}
      }
    }else if(this.bomb.state==='planted'&&p.team==='defenders'&&p.position.distanceTo(this.bomb.position)<1.65){
      active=true;label='<span class="key-hint">E</span> HOLD TO DISARM';sub='DEFUSE KIT · 5 SECONDS';duration=5;
      if(this.interactHeld){p.actionProgress+=dt;this.bomb.defuser=p;if(p.actionProgress>=duration)this.defuseBomb(p)}else{p.actionProgress=Math.max(0,p.actionProgress-dt*2)}
    }
    if(active){interact.classList.add('show');interact.querySelector('b').innerHTML=label;interact.querySelector('small').textContent=sub;interact.querySelector('i').style.width=`${clamp(p.actionProgress/duration,0,1)*100}%`}
    else{interact.classList.remove('show');p.actionProgress=0;if(p.bombCarrier&&this.bomb.state==='planting')this.bomb.state='carried'}
  }

  siteAt(position){for(const site of Object.values(this.world.sites))if(Math.hypot(position.x-site.x,position.z-site.z)<site.radius)return site;return null}

  plantBomb(carrier,siteName) {
    if(this.bomb.state==='planted')return;carrier.bombCarrier=false;carrier.actionProgress=0;this.bomb.carrier=null;this.bomb.state='planted';this.bomb.site=siteName;this.bomb.timer=40;this.bomb.beepTime=0;
    const site=this.world.sites[siteName];this.bomb.position.set(site.x,.18,site.z);this.bomb.model.position.copy(this.bomb.position);this.bomb.model.rotation.set(0,.25,0);this.bomb.model.visible=true;
    if(carrier.isPlayer)carrier.money=Math.min(16000,carrier.money+800);
    for(const bot of this.bots){bot.retakeAssigned=false;bot.actionProgress=0;if(bot.team==='defenders')bot.target=null}
    this.audio.bombPlant();this.audio.roundCue('planted');this.showBanner(`CHARGE ACTIVE · SITE ${siteName}`,'SENTINEL MUST DISARM THE DEVICE','OBJECTIVE',3000);this.showRadio(carrier.team===this.player.team?'Charge deployed. Hold the site!':'Charge is live. Rotate now!');this.updateHUD();
  }

  defuseBomb(entity) {
    if(this.bomb.state!=='planted')return;this.bomb.state='defused';this.bomb.defuser=null;entity.actionProgress=0;this.audio.bombDefuse();this.showBanner('CHARGE DISARMED','SITE SECURED','OBJECTIVE',2800);this.endRound('defenders','Charge disarmed');
  }

  loop() {
    const now=performance.now(),rawDt=Math.min(.05,Math.max(.001,(now-this.lastFrameAt)/1000)),simDt=rawDt*(this.qaMode?4:1);this.lastFrameAt=now;this.time+=simDt;this.frameCount++;this.fpsTime+=rawDt;
    if(!this.state.started){
      this.attractAngle+=rawDt*.055;const radius=43+Math.sin(this.time*.12)*3;
      this.camera.position.set(Math.cos(this.attractAngle)*radius,12.5+Math.sin(this.time*.17)*2.5,Math.sin(this.attractAngle)*radius-2);
      this.camera.lookAt(0,1.8,-5);this.effects.update(rawDt);this.renderer.render(this.scene,this.camera);return;
    }
    const dt=this.menuOpen==='pause'?0:simDt;
    if(dt>0){this.updatePhase(dt);this.updatePlayer(dt);this.updateBots(dt);this.updateBomb(dt);this.effects.update(dt)}
    this.updateFrameHUD();this.drawMinimap();
    if(this.damageFade>0){this.damageFade-=rawDt;$('damage-vignette').style.opacity=`${Math.max(0,this.damageFade)}`;if(this.damageFade<=0)$('damage-vignette').classList.remove('show')}
    if(this.fpsTime>.5){$('fps').textContent=`${Math.round(this.frameCount/this.fpsTime)} FPS · WEBGL`;this.frameCount=0;this.fpsTime=0}
    this.renderer.render(this.scene,this.camera);
  }

  updateFrameHUD() {
    let seconds=this.state.phase==='freeze'?this.state.freezeTime:this.bomb.state==='planted'?this.bomb.timer:this.state.roundTime;
    $('round-timer').textContent=formatTime(seconds);
    $('buy-time').textContent=this.state.phase==='freeze'?formatTime(this.state.freezeTime):'CLOSED';
    $('phase-label').textContent=this.state.phase==='freeze'?'FREEZE / BUY TIME':this.state.phase==='ended'?'ROUND COMPLETE':this.bomb.state==='planted'?'CHARGE ACTIVE':'ROUND LIVE';
    if(this.player){$('location-label').textContent=this.world.locationAt(this.player.position.x,this.player.position.z);$('health').textContent=Math.max(0,Math.ceil(this.player.health));$('armor').textContent=Math.max(0,Math.ceil(this.player.armor))}
    if(this.qaMode)document.body.dataset.qaState=JSON.stringify({phase:this.state.phase,roundTime:this.state.roundTime,targetSite:this.state.targetSite,bomb:{state:this.bomb.state,carrier:this.bomb.carrier?.name||null},bots:this.bots.map(b=>({name:b.name,team:b.team,alive:b.alive,state:b.state,x:+b.position.x.toFixed(1),z:+b.position.z.toFixed(1),routeIndex:b.routeIndex,routeLength:b.route?.length||0,carrier:b.bombCarrier}))});
  }

  drawMinimap() {
    const ctx=this.mapCtx,w=ctx.canvas.width,h=ctx.canvas.height,toX=x=>(x+32)/64*w,toY=z=>(z+32)/64*h;
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#1d2424';ctx.fillRect(0,0,w,h);
    // Asphalt grain and the structural floor plan.
    ctx.globalAlpha=.12;ctx.strokeStyle='#87908b';ctx.lineWidth=1;for(let i=0;i<18;i++){ctx.beginPath();ctx.moveTo(0,i*23);ctx.lineTo(w,i*23+34);ctx.stroke()}ctx.globalAlpha=1;
    for(const s of this.world.mapShapes){ctx.fillStyle=s.name.includes('BOUNDARY')?'#555d59':s.name.includes('CRATE')?'#8b6e4d':'#3c4543';ctx.fillRect(toX(s.x-s.w/2),toY(s.z-s.d/2),s.w/64*w,s.d/64*h)}
    ctx.strokeStyle='rgba(231,234,224,.17)';ctx.lineWidth=2;ctx.strokeRect(toX(-29.5),toY(-29.5),59/64*w,59/64*h);
    for(const site of Object.values(this.world.sites)){
      ctx.beginPath();ctx.arc(toX(site.x),toY(site.z),site.radius/64*w,0,Math.PI*2);ctx.fillStyle='rgba(220,143,48,.12)';ctx.fill();ctx.strokeStyle='#d99035';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#e7a34d';ctx.font='700 23px Bahnschrift, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(site.name,toX(site.x),toY(site.z));
    }
    for(const smoke of this.effects.smokes){const p=smoke.group.position;ctx.beginPath();ctx.arc(toX(p.x),toY(p.z),16,0,Math.PI*2);ctx.fillStyle='rgba(175,181,176,.3)';ctx.fill()}
    if(['dropped','planted','planting'].includes(this.bomb.state)){ctx.fillStyle='#e3a44b';ctx.fillRect(toX(this.bomb.position.x)-5,toY(this.bomb.position.z)-5,10,10)}
    if(!this.player)return;
    for(const e of this.entities){
      if(!e.alive||e.isPlayer)continue;const allied=e.team===this.player.team;const visible=allied||e.revealedUntil>this.time||(e.position.distanceTo(this.player.position)<9&&this.hasLineOfSight(this.player,e));if(!visible)continue;
      ctx.beginPath();ctx.arc(toX(e.position.x),toY(e.position.z),allied?5:4,0,Math.PI*2);ctx.fillStyle=allied?(e.team==='attackers'?'#e3a04a':'#70b4cf'):'#e75e48';ctx.fill();if(e.bombCarrier){ctx.strokeStyle='#ffd47a';ctx.lineWidth=2;ctx.stroke()}
    }
    const px=toX(this.player.position.x),py=toY(this.player.position.z);ctx.save();ctx.translate(px,py);ctx.rotate(-this.yaw);ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,8);ctx.lineTo(0,5);ctx.lineTo(-7,8);ctx.closePath();ctx.fillStyle='#f1f3e9';ctx.fill();ctx.strokeStyle=this.player.team==='attackers'?'#e3973c':'#67acc8';ctx.lineWidth=2;ctx.stroke();ctx.restore();
    ctx.textAlign='left';ctx.textBaseline='alphabetic';
  }

}

function angleDamp(current,target,speed,dt){let delta=(target-current+Math.PI)%(Math.PI*2)-Math.PI;if(delta<-Math.PI)delta+=Math.PI*2;return current+delta*(1-Math.exp(-speed*dt))}
function distancePointToSegment2D(point,a,b){const vx=b.x-a.x,vz=b.z-a.z,wx=point.x-a.x,wz=point.z-a.z;const l2=vx*vx+vz*vz;if(l2===0)return Math.hypot(wx,wz);const t=clamp((wx*vx+wz*vz)/l2,0,1);return Math.hypot(point.x-(a.x+t*vx),point.z-(a.z+t*vz))}
function formatTime(value){const total=Math.max(0,Math.ceil(value||0)),m=Math.floor(total/60),s=total%60;return`${m}:${String(s).padStart(2,'0')}`}

export default TacticalGame;
