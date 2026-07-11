import * as THREE from 'three';

const shared = {
  black: new THREE.MeshStandardMaterial({ color: '#171c1d', roughness: .58, metalness: .44 }),
  gun: new THREE.MeshStandardMaterial({ color: '#303739', roughness: .42, metalness: .65 }),
  gunEdge: new THREE.MeshStandardMaterial({ color: '#7a6550', roughness: .56, metalness: .24 }),
  skin: new THREE.MeshStandardMaterial({ color: '#aa7d62', roughness: .82 }),
  visor: new THREE.MeshStandardMaterial({ color: '#14282d', roughness: .18, metalness: .55, emissive: '#102b32', emissiveIntensity: .35 }),
};

export function createBotVisual(team, entity) {
  const group = new THREE.Group();
  const attack = team === 'attackers';
  const cloth = new THREE.MeshStandardMaterial({ color: attack ? '#735741' : '#486571', roughness: .88 });
  const clothDark = new THREE.MeshStandardMaterial({ color: attack ? '#38322b' : '#26383e', roughness: .84 });
  const accent = new THREE.MeshStandardMaterial({ color: attack ? '#d7923c' : '#68a9c5', roughness: .58, metalness: .12 });

  const pelvis = mesh(new THREE.BoxGeometry(.52, .3, .32), clothDark, 0, .92, 0);
  const torso = mesh(new THREE.CapsuleGeometry(.34, .62, 5, 9), cloth, 0, 1.35, 0);
  torso.scale.set(1, 1, .72);
  const vest = mesh(new THREE.BoxGeometry(.61, .62, .39), clothDark, 0, 1.42, -.035);
  vest.geometry.translate(0, 0, 0);
  const head = mesh(new THREE.SphereGeometry(.25, 12, 9), shared.skin, 0, 1.93, 0);
  const helmet = mesh(new THREE.SphereGeometry(.272, 12, 7, 0, Math.PI * 2, 0, Math.PI * .6), clothDark, 0, 2.0, 0);
  const visor = mesh(new THREE.BoxGeometry(.34, .105, .055), shared.visor, 0, 1.97, -.226);
  const shoulderPatch = mesh(new THREE.BoxGeometry(.07,.2,.2),accent,.38,1.55,0);

  const leftArmPivot = limb(group, -.39, 1.62, shared.skin, cloth, false);
  const rightArmPivot = limb(group, .39, 1.62, shared.skin, cloth, true);
  leftArmPivot.rotation.x = -1.12; leftArmPivot.rotation.z = -.22;
  rightArmPivot.rotation.x = -1.2; rightArmPivot.rotation.z = .18;
  const leftLeg = leg(group, -.17, .88, clothDark);
  const rightLeg = leg(group, .17, .88, clothDark);

  const weapon = createWorldRifle(attack ? '#6f553d' : '#435a61');
  weapon.position.set(.16, 1.38, -.42);
  weapon.rotation.set(-.05, 0, -.03);
  weapon.scale.setScalar(.68);

  for (const part of [pelvis, torso, vest, head, helmet, visor, shoulderPatch]) group.add(part);
  group.add(weapon);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.44, 18), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: .2, depthWrite: false }));
  shadow.rotation.x = -Math.PI/2; shadow.position.y = .014; group.add(shadow);

  const hitMeshes = [torso, vest, pelvis, head, helmet, leftArmPivot.userData.mesh, rightArmPivot.userData.mesh, leftLeg.userData.mesh, rightLeg.userData.mesh];
  hitMeshes.forEach((m) => { m.userData.entity = entity; m.userData.hitPart = (m === head || m === helmet) ? 'head' : (m === leftLeg.userData.mesh || m === rightLeg.userData.mesh) ? 'legs' : 'body'; });
  group.userData.rig = { leftArmPivot, rightArmPivot, leftLeg, rightLeg, head, torso, shadow, hitMeshes, weapon };
  group.userData.entity = entity;
  return group;
}

function mesh(geometry, material, x, y, z) { const m = new THREE.Mesh(geometry, material); m.position.set(x,y,z); return m; }
function limb(parent,x,y,skin,cloth,right){
  const pivot=new THREE.Group();pivot.position.set(x,y,0);const upper=mesh(new THREE.CapsuleGeometry(.105,.36,4,7),cloth,0,-.22,0);const hand=mesh(new THREE.SphereGeometry(.115,8,6),skin,0,-.52,-.03);pivot.add(upper,hand);parent.add(pivot);pivot.userData.mesh=upper;return pivot;
}
function leg(parent,x,y,material){const pivot=new THREE.Group();pivot.position.set(x,y,0);const m=mesh(new THREE.CapsuleGeometry(.12,.54,4,7),material,0,-.34,0);const boot=mesh(new THREE.BoxGeometry(.24,.18,.43),shared.black,0,-.68,-.08);pivot.add(m,boot);parent.add(pivot);pivot.userData.mesh=m;return pivot}

export function animateBot(entity, time, dt) {
  const rig = entity.mesh?.userData.rig;
  if (!rig) return;
  if (!entity.alive) {
    entity.deathT = Math.min(1, (entity.deathT || 0) + dt * 2.8);
    entity.mesh.rotation.z = THREE.MathUtils.lerp(entity.mesh.rotation.z, entity.team === 'attackers' ? -1.45 : 1.45, entity.deathT * .16);
    entity.mesh.position.y = Math.max(-.35, entity.mesh.position.y - dt * .34);
    rig.shadow.material.opacity = .08;
    return;
  }
  const speed = entity.velocity ? Math.hypot(entity.velocity.x, entity.velocity.z) : 0;
  const stride = Math.min(1, speed / 3.4);
  const swing = Math.sin(time * 10 + entity.id) * .72 * stride;
  rig.leftLeg.rotation.x = swing;
  rig.rightLeg.rotation.x = -swing;
  rig.leftArmPivot.rotation.x = -1.12 - swing * .15;
  rig.rightArmPivot.rotation.x = -1.2 + swing * .15;
  rig.torso.position.y = 1.35 + Math.abs(Math.sin(time * 10 + entity.id)) * .025 * stride;
  rig.head.rotation.y = Math.sin(time * .8 + entity.id) * .035;
}

function createWorldRifle(accentColor) {
  const g = new THREE.Group();
  const accent = new THREE.MeshStandardMaterial({ color: accentColor, roughness: .72 });
  const receiver = mesh(new THREE.BoxGeometry(.18,.22,1.12),shared.gun,0,0,0);
  const barrel = mesh(new THREE.CylinderGeometry(.038,.045,.72,9),shared.black,0,.02,-.88);barrel.rotation.x=Math.PI/2;
  const handguard = mesh(new THREE.BoxGeometry(.16,.16,.6),accent,0,0,-.63);
  const stock = mesh(new THREE.BoxGeometry(.19,.22,.48),accent,0,.02,.72);stock.rotation.x=-.12;
  const mag = mesh(new THREE.BoxGeometry(.14,.48,.22),shared.black,0,-.31,-.05);mag.rotation.x=-.12;
  const sight = mesh(new THREE.BoxGeometry(.09,.09,.22),shared.black,0,.18,-.15);
  g.add(receiver,barrel,handguard,stock,mag,sight);return g;
}

export class FirstPersonRig {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.position.set(.5,-.46,-.64);
    this.group.scale.setScalar(.72);
    camera.add(this.group);
    this.weapon = 'rifle';
    this.kickValue = 0;
    this.reloadT = 0;
    this.drawT = 1;
    this.sway = new THREE.Vector2();
    this.models = {
      rifle: this.makeRifle(),
      heavy: this.makeHeavy(),
      pistol: this.makePistol(),
      knife: this.makeKnife(),
      grenade: this.makeGrenade(),
    };
    Object.values(this.models).forEach((m) => { this.group.add(m); m.visible = false; });
    this.models.rifle.visible = true;
    this.muzzle = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({ color:'#ffd189',transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthTest:false });
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(.22,.22),flashMat);flash.rotation.z=Math.PI/4;this.muzzle.add(flash);
    const flash2 = flash.clone();flash2.rotation.y=Math.PI/2;this.muzzle.add(flash2);
    this.muzzle.position.set(0,.02,-1.52);this.group.add(this.muzzle);this.flashMats=[flash.material,flash2.material];
    this.light = new THREE.PointLight('#ffb45a',0,3);this.muzzle.add(this.light);
    this.group.traverse(o=>{if(o.isMesh){o.renderOrder=999;o.material=o.material.clone();o.material.depthTest=false;o.material.depthWrite=false}});
  }

  makeArms(g, handPositions) {
    for (const [x,y,z,rx,rz] of handPositions) {
      const pivot=new THREE.Group();pivot.position.set(x,y,z);pivot.rotation.set(rx,0,rz);
      const sleeve=mesh(new THREE.CapsuleGeometry(.082,.43,5,8),new THREE.MeshStandardMaterial({color:'#3b555d',roughness:.88}),0,-.14,0);
      const glove=mesh(new THREE.CapsuleGeometry(.092,.1,4,8),new THREE.MeshStandardMaterial({color:'#202829',roughness:.7}),0,-.43,0);
      pivot.add(sleeve,glove);g.add(pivot);
    }
  }
  makeRifle(){const g=createWorldRifle('#70553a');g.scale.setScalar(1.16);g.position.set(-.06,.03,-.24);this.makeArms(g,[[-.31,-.12,-.55,-1.14,-.1],[.28,-.14,.08,-1.28,.08]]);return g}
  makeHeavy(){const g=createWorldRifle('#4e6266');g.scale.set(1.22,1.22,1.32);g.position.set(-.06,.01,-.2);const scope=mesh(new THREE.CylinderGeometry(.105,.105,.38,12),shared.black,0,.28,-.08);scope.rotation.x=Math.PI/2;g.add(scope);this.makeArms(g,[[-.32,-.12,-.6,-1.12,-.1],[.28,-.15,.05,-1.3,.08]]);return g}
  makePistol(){const g=new THREE.Group();const slide=mesh(new THREE.BoxGeometry(.19,.22,.73),shared.gun,0,.03,-.3);const barrel=mesh(new THREE.CylinderGeometry(.036,.036,.25,9),shared.black,0,.06,-.77);barrel.rotation.x=Math.PI/2;const grip=mesh(new THREE.BoxGeometry(.17,.52,.26),shared.gunEdge,0,-.3,-.08);grip.rotation.x=-.18;g.add(slide,barrel,grip);g.position.set(-.1,.02,-.35);this.makeArms(g,[[0,-.44,.2,-1.2,0],[-.24,-.4,.04,-1.1,-.18]]);return g}
  makeKnife(){const g=new THREE.Group();const blade=mesh(new THREE.BoxGeometry(.055,.05,.75),new THREE.MeshStandardMaterial({color:'#aeb7b5',metalness:.9,roughness:.22}),0,0,-.45);blade.geometry.rotateZ(.09);const tip=mesh(new THREE.ConeGeometry(.055,.23,4),blade.material,0,0,-.94);tip.rotation.x=Math.PI/2;const handle=mesh(new THREE.CylinderGeometry(.075,.08,.42,8),shared.black,0,0,.12);handle.rotation.x=Math.PI/2;g.add(blade,tip,handle);g.position.set(.05,-.12,-.15);g.rotation.set(.1,.25,.2);this.makeArms(g,[[0,-.15,.36,-1.35,.12]]);return g}
  makeGrenade(){const g=new THREE.Group();const body=mesh(new THREE.CylinderGeometry(.13,.15,.38,10),new THREE.MeshStandardMaterial({color:'#66705a',roughness:.82}),0,0,-.25);const cap=mesh(new THREE.CylinderGeometry(.08,.1,.09,9),shared.black,0,.23,-.25);const pin=mesh(new THREE.TorusGeometry(.09,.018,5,12),shared.gun,0,.29,-.24);pin.rotation.x=Math.PI/2;g.add(body,cap,pin);g.rotation.set(.15,.2,.12);this.makeArms(g,[[0,-.2,.25,-1.25,.05]]);return g}

  setWeapon(name){if(!this.models[name])return;Object.values(this.models).forEach(m=>m.visible=false);this.models[name].visible=true;this.weapon=name;this.drawT=0;this.reloadT=0;this.muzzle.visible=name==='rifle'||name==='heavy'||name==='pistol'}
  kick(amount=1){this.kickValue=Math.min(1.5,this.kickValue+.7*amount);this.flashMats.forEach(m=>m.opacity=1);this.light.intensity=4.5;setTimeout(()=>{this.flashMats.forEach(m=>m.opacity=0);this.light.intensity=0},35)}
  reload(duration){this.reloadT=duration}
  update(dt,time,motion={speed:0,crouch:false,airborne:false,mouseX:0,mouseY:0}){
    this.kickValue=THREE.MathUtils.damp(this.kickValue,0,16,dt);this.drawT=Math.min(1,this.drawT+dt*4);
    this.sway.x=THREE.MathUtils.damp(this.sway.x,motion.mouseX*-0.000035,8,dt);this.sway.y=THREE.MathUtils.damp(this.sway.y,motion.mouseY*0.000035,8,dt);
    const bob=Math.min(1,motion.speed/5);const bx=Math.sin(time*9)*.018*bob,by=Math.abs(Math.cos(time*9))*.014*bob;
    const draw=(1-easeOutBack(this.drawT))*.35;let reloadAngle=0,reloadDrop=0;
    if(this.reloadT>0){this.reloadT=Math.max(0,this.reloadT-dt);const p=1-this.reloadT/((this.weapon==='pistol')?1.35:2.15);reloadAngle=Math.sin(p*Math.PI)*.75;reloadDrop=Math.sin(p*Math.PI)*.22}
    this.group.position.set(.42+bx+this.sway.x,-.43-by-draw-reloadDrop-(motion.crouch?.03:0),-.68+this.kickValue*.055);
    this.group.rotation.set(-.04-this.kickValue*.08+this.sway.y,reloadAngle*.15, reloadAngle+bx*.7);
  }
}

export class Effects {
  constructor(scene){this.scene=scene;this.items=[];this.smokes=[];this.decalCount=0}
  tracer(from,to,color='#ffd177'){const geo=new THREE.BufferGeometry().setFromPoints([from,to]);const mat=new THREE.LineBasicMaterial({color,transparent:true,opacity:.9,blending:THREE.AdditiveBlending});const line=new THREE.Line(geo,mat);this.scene.add(line);this.items.push({object:line,life:.075,max:.075});}
  impact(point,normal=new THREE.Vector3(0,1,0),kind='wall'){
    const count=kind==='flesh'?5:8;for(let i=0;i<count;i++){const color=kind==='flesh'?'#d85a43':i%2?'#ffd282':'#d4d0bd';const p=new THREE.Mesh(new THREE.SphereGeometry(.018,4,3),new THREE.MeshBasicMaterial({color}));p.position.copy(point);const velocity=normal.clone().multiplyScalar(.7+Math.random()*1.8).add(new THREE.Vector3((Math.random()-.5)*1.2,Math.random()*1.1,(Math.random()-.5)*1.2));this.scene.add(p);this.items.push({object:p,velocity,gravity:4.5,life:.35+Math.random()*.25,max:.6})}
    if(kind==='wall'&&this.decalCount<90){const mark=new THREE.Mesh(new THREE.CircleGeometry(.035+Math.random()*.03,7),new THREE.MeshBasicMaterial({color:'#202220',transparent:true,opacity:.58,polygonOffset:true,polygonOffsetFactor:-3,depthWrite:false}));mark.position.copy(point).addScaledVector(normal,.008);mark.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);this.scene.add(mark);this.items.push({object:mark,life:18,max:18});this.decalCount++}
  }
  smoke(position,duration=12){const group=new THREE.Group();for(let i=0;i<25;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.8+Math.random()*.6,8,6),new THREE.MeshLambertMaterial({color:i%3===0?'#7a817d':'#969b95',transparent:true,opacity:0,depthWrite:false}));const a=Math.random()*Math.PI*2,r=Math.random()*1.8;m.position.set(Math.cos(a)*r,Math.random()*2.1,Math.sin(a)*r);m.scale.set(1.2,1,.9);group.add(m)}group.position.copy(position);this.scene.add(group);this.smokes.push({group,life:duration,max:duration});return group}
  explosion(position){const light=new THREE.PointLight('#ff8b35',16,18);light.position.copy(position).add(new THREE.Vector3(0,1,0));this.scene.add(light);this.items.push({object:light,life:.35,max:.35});for(let i=0;i<38;i++){const p=new THREE.Mesh(new THREE.SphereGeometry(.035+Math.random()*.05,5,4),new THREE.MeshBasicMaterial({color:i%3?'#ff9e43':'#3d3731'}));p.position.copy(position);const a=Math.random()*Math.PI*2,s=2+Math.random()*8;this.scene.add(p);this.items.push({object:p,velocity:new THREE.Vector3(Math.cos(a)*s,1+Math.random()*6,Math.sin(a)*s),gravity:7,life:.6+Math.random()*.8,max:1.4})}}
  update(dt){for(let i=this.items.length-1;i>=0;i--){const it=this.items[i];it.life-=dt;if(it.velocity){it.object.position.addScaledVector(it.velocity,dt);it.velocity.y-=it.gravity*dt}if(it.object.material?.transparent)it.object.material.opacity=Math.max(0,it.life/it.max);if(it.object.isLight)it.object.intensity=16*Math.max(0,it.life/it.max);if(it.life<=0){this.scene.remove(it.object);it.object.geometry?.dispose?.();it.object.material?.dispose?.();this.items.splice(i,1)}}for(let i=this.smokes.length-1;i>=0;i--){const s=this.smokes[i];s.life-=dt;const age=s.max-s.life,fade=Math.min(1,age/.8)*Math.min(1,s.life/1.5);s.group.children.forEach((m,j)=>{m.material.opacity=.2*fade;m.position.y+=dt*(.04+(j%4)*.012);m.rotation.y+=dt*.08});if(s.life<=0){this.scene.remove(s.group);s.smokes?.forEach(m=>m.material.dispose());this.smokes.splice(i,1)}}}
}

export function createBombModel(){const g=new THREE.Group();const body=new THREE.Mesh(new THREE.BoxGeometry(.34,.2,.52),new THREE.MeshStandardMaterial({color:'#303535',roughness:.72}));const screen=new THREE.Mesh(new THREE.PlaneGeometry(.2,.09),new THREE.MeshBasicMaterial({color:'#df6b3c'}));screen.position.set(0,.105,.02);screen.rotation.x=-Math.PI/2;const wires=[];for(let i=0;i<3;i++){const w=new THREE.Mesh(new THREE.TorusGeometry(.13+i*.025,.012,5,12,Math.PI),new THREE.MeshBasicMaterial({color:['#d55a44','#d4af4a','#4c8ca1'][i]}));w.rotation.x=Math.PI/2;w.position.set(0,.1,-.08+i*.04);wires.push(w)}g.add(body,screen,...wires);g.userData.screen=screen;return g}
function easeOutBack(x){const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)}
