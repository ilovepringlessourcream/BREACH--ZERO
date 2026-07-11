import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TAU = Math.PI * 2;

export function buildWorld(scene, renderer, onAssetProgress = () => {}) {
  const world = new THREE.Group();
  world.name = 'Distrito Arroyo';
  scene.add(world);

  const colliders = [];
  const mapShapes = [];
  const shootables = [];
  const rng = mulberry32(731904);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const texture = (name, base, fleck, style = 'noise') => {
    const tex = makeSurfaceTexture(base, fleck, style, rng);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    tex.name = name;
    return tex;
  };

  const textures = {
    plaster: texture('sun-worn plaster', '#b9ad93', '#6f6759', 'plaster'),
    white: texture('chalk render', '#cbc7b6', '#777266', 'plaster'),
    concrete: texture('concrete', '#777873', '#404440', 'concrete'),
    asphalt: texture('asphalt', '#4b504f', '#262a29', 'asphalt'),
    brick: texture('brick', '#9a6250', '#513b35', 'brick'),
    metal: texture('corrugated metal', '#6c7775', '#343b3b', 'metal'),
    wood: texture('wood', '#75583e', '#382d24', 'wood'),
  };
  textures.asphalt.repeat.set(15, 15);
  textures.concrete.repeat.set(4, 4);
  textures.plaster.repeat.set(2, 1.4);
  textures.white.repeat.set(2, 1.4);
  textures.brick.repeat.set(3, 2);
  textures.metal.repeat.set(2, 2);
  textures.wood.repeat.set(2, 2);

  const mats = {
    ground: new THREE.MeshStandardMaterial({ map: textures.asphalt, color: '#8c918d', roughness: .96, metalness: 0 }),
    concrete: new THREE.MeshStandardMaterial({ map: textures.concrete, color: '#b0aca0', roughness: .94 }),
    plaster: new THREE.MeshStandardMaterial({ map: textures.plaster, color: '#cbbca0', roughness: .88 }),
    white: new THREE.MeshStandardMaterial({ map: textures.white, color: '#d5d0bd', roughness: .91 }),
    brick: new THREE.MeshStandardMaterial({ map: textures.brick, color: '#ac725c', roughness: .92 }),
    metal: new THREE.MeshStandardMaterial({ map: textures.metal, color: '#80908c', roughness: .68, metalness: .35 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: '#293032', roughness: .5, metalness: .58 }),
    wood: new THREE.MeshStandardMaterial({ map: textures.wood, color: '#8d6d4d', roughness: .82 }),
    glass: new THREE.MeshStandardMaterial({ color: '#26393c', roughness: .3, metalness: .12, emissive: '#0a1517', emissiveIntensity: .45 }),
    orange: new THREE.MeshStandardMaterial({ color: '#d4862e', roughness: .65 }),
    blue: new THREE.MeshStandardMaterial({ color: '#4b8299', roughness: .65 }),
    black: new THREE.MeshStandardMaterial({ color: '#111719', roughness: .82 }),
    foliage: new THREE.MeshStandardMaterial({ color: '#78845f', roughness: .92 }),
  };

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), mats.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'Asphalt ground';
  world.add(ground);
  shootables.push(ground);

  // Subtle concrete sidewalks and a dusty central roadway.
  addSlab(0, -16.8, 58, 2.1, .08, mats.concrete);
  addSlab(-15.8, 0, 2.2, 58, .09, mats.concrete);
  addSlab(15.8, 0, 2.2, 58, .09, mats.concrete);
  addSlab(0, 15.7, 58, 2.2, .09, mats.concrete);
  for (let z = -27; z < 28; z += 4) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.11, 1.8), new THREE.MeshBasicMaterial({ color: '#d5c58f', transparent: true, opacity: .32 }));
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(0, .018, z);
    world.add(stripe);
  }

  // Map shell.
  addWall(-30, 0, .8, 60, 4.2, mats.plaster, true, 'WEST BOUNDARY');
  addWall(30, 0, .8, 60, 4.2, mats.plaster, true, 'EAST BOUNDARY');
  addWall(0, -30, 60, .8, 4.2, mats.white, true, 'NORTH BOUNDARY');
  addWall(0, 30, 60, .8, 4.2, mats.white, true, 'SOUTH BOUNDARY');

  // Large blocks form three readable lanes without copying a real-world map.
  addBuilding(-25.2, 4, 8.2, 17, 8.5, mats.plaster, 'CAFÉ NAJMA', 'west');
  addBuilding(25, 3.2, 8.7, 18, 7.1, mats.brick, 'ATLAS AUTO', 'east');
  addBuilding(-5.1, 1, 5.9, 10.5, 6.1, mats.white, 'SOUK 12', 'south');
  addBuilding(5.1, 1, 5.9, 10.5, 6.1, mats.plaster, 'MERCADO', 'south');
  addBuilding(-25.2, -20.6, 8.2, 8.2, 7.4, mats.brick, 'DAR 06', 'east');
  addBuilding(25.1, -20.1, 8.1, 9.4, 8.2, mats.white, 'DEPOT', 'west');
  addBuilding(0, -25.1, 13.5, 5.5, 6.7, mats.plaster, 'GENDARMERIE', 'south');
  addBuilding(-23.4, 23.8, 10.5, 7.8, 6.2, mats.white, 'TANNERY', 'east');
  addBuilding(23.5, 23.3, 10, 8.3, 6.8, mats.brick, 'FOUNDRY', 'west');

  // Tactical walls, cover, arches, and site geometry.
  addWall(-18.3, -15.1, 12, .7, 2.7, mats.plaster, true, 'A BACK WALL');
  addWall(-12.6, -12.2, .7, 6.3, 2.7, mats.plaster, true, 'A SHORT WALL');
  addWall(18.2, -14.3, 12.3, .7, 2.8, mats.white, true, 'B BACK WALL');
  addWall(12.3, -11.2, .7, 6.8, 2.8, mats.white, true, 'B SHORT WALL');
  addWall(0, -8.4, 7.2, .7, 1.65, mats.concrete, true, 'MID DIVIDER');
  addWall(-9.6, 10.6, .7, 7.5, 2.8, mats.brick, true, 'WEST CONNECTOR');
  addWall(9.5, 10.4, .7, 7.6, 2.8, mats.plaster, true, 'EAST CONNECTOR');
  addWall(-17.7, 9.8, 4.1, .65, 2.2, mats.concrete, true, 'LONG COVER');
  addWall(17.8, 9.5, 4.2, .65, 2.2, mats.concrete, true, 'B LONG COVER');

  addArch(-18.1, -4.5, 0, mats.plaster, 'A ARCH');
  addArch(18.1, -3.8, 0, mats.white, 'B ARCH');
  addArch(0, 7.15, 0, mats.brick, 'MID ARCH');

  addCrates(-21.1, -11.3, 2, mats.wood, true);
  addCrates(-15.9, -9.2, 1, mats.wood, true);
  addCrates(21.0, -10.5, 2, mats.wood, true);
  addCrates(15.4, -7.6, 1, mats.wood, true);
  addCrates(-5.8, 13.6, 1, mats.metal, true);
  addCrates(6.1, 13.3, 1, mats.metal, true);
  addCrates(-2.7, -12.5, 1, mats.wood, true);
  addCrates(3.2, -12.3, 1, mats.metal, true);

  addSite('A', -18.1, -10.1, mats.orange);
  addSite('B', 18.1, -9.0, mats.orange);

  // Decorative street furniture and authored imperfections.
  addCanopy(-24.4, 13.8, 6.3, 3.5, mats.metal, mats.darkMetal);
  addCanopy(23.9, 13.2, 6.5, 3.7, mats.metal, mats.darkMetal);
  addScaffold(-10.8, -20.5, 5.4, 5.7, mats.darkMetal, mats.wood);
  addScaffold(10.7, -21.0, 4.8, 5.4, mats.darkMetal, mats.wood);
  addCable(new THREE.Vector3(-29, 7.4, -4), new THREE.Vector3(-7.8, 6.2, -2), .035);
  addCable(new THREE.Vector3(7.8, 6.4, 3), new THREE.Vector3(29, 7.5, 7), .035);
  addCable(new THREE.Vector3(-26, 8.2, -17), new THREE.Vector3(-4.5, 6.7, -23), .03);
  for (const [x, z, rot] of [[-13,18,0],[14,18,Math.PI],[ -26,-7,Math.PI/2],[26,-6,-Math.PI/2]]) addStreetLight(x, z, rot);
  for (const [x, z, s] of [[-28,15,1],[27,-13,.8],[-27,-12,.7],[28,18,.9]]) addPlant(x,z,s);
  for (let i = 0; i < 18; i++) addDebris(rng() * 48 - 24, rng() * 48 - 24, rng);
  addGraffiti(-29.55, 1.5, 3.2, 'NO SIGNAL', 0);
  addGraffiti(29.55, 1.55, -8.5, 'ARROYO 93', Math.PI);
  addGraffiti(-6.9, 1.45, .4, 'B →', Math.PI / 2);
  addGraffiti(6.9, 1.45, 1.6, '← A', -Math.PI / 2);

  // A warm sky dome keeps the landing screen and long sightlines visually rich.
  addSky(scene);
  const hemi = new THREE.HemisphereLight('#b9d3d5', '#76624b', 1.38);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d1', 3.1);
  sun.position.set(-24, 40, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -37;
  sun.shadow.camera.right = sun.shadow.camera.top = 37;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -.00035;
  scene.add(sun);
  scene.fog = new THREE.FogExp2('#9aa59f', .0085);

  const assetsReady = loadKenneyProps(world, onAssetProgress, shootables, addCollider);

  return {
    group: world,
    colliders,
    shootables,
    mapShapes,
    materials: mats,
    assetsReady,
    sites: {
      A: { name: 'A', x: -18.1, z: -10.1, radius: 4.1 },
      B: { name: 'B', x: 18.1, z: -9.0, radius: 4.1 },
    },
    spawns: {
      attackers: [[-3.2, 24.5],[-1.1, 25.2],[1.1,25.2],[3.2,24.5],[0,23.1]],
      defenders: [[-4,-20.5],[-2,-20.2],[0,-20],[2,-20.2],[4,-20.5]],
    },
    routes: makeRoutes(),
    locationAt,
    surfaceAt: (x, z) => Math.abs(x) < 1.3 || Math.abs(Math.abs(x)-15.8)<1.5 || Math.abs(z+16.8)<1.4 || Math.abs(z-15.7)<1.4 ? 'concrete' : 'asphalt',
  };

  function addSlab(x, z, w, d, h, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, h / 2, z); mesh.receiveShadow = true; world.add(mesh); shootables.push(mesh);
  }

  function addWall(x, z, w, d, h, material, collision = true, name = 'WALL') {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, h / 2, z); mesh.castShadow = mesh.receiveShadow = true; mesh.name = name; world.add(mesh); shootables.push(mesh);
    if (collision) addCollider(x, z, w, d, h, name, mesh);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + .08, .12, d + .08), mats.concrete);
    cap.position.set(x, h + .06, z); cap.castShadow = true; world.add(cap); shootables.push(cap);
    return mesh;
  }

  function addBuilding(x, z, w, d, h, material, label, face = 'south') {
    addWall(x, z, w, d, h, material, true, label);
    const edgeMat = mats.concrete;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const column = new THREE.Mesh(new THREE.BoxGeometry(.22, h + .25, .22), edgeMat);
      column.position.set(x + sx * (w/2-.11), (h+.25)/2, z + sz * (d/2-.11)); column.castShadow = true; world.add(column);
    }
    const levels = Math.max(1, Math.floor(h / 2.5));
    for (let floor = 0; floor < levels; floor++) {
      const y = 1.65 + floor * 2.25;
      if (face === 'south' || face === 'north') {
        const fz = z + (face === 'south' ? d/2 + .012 : -d/2 - .012);
        for (let wx = -w/2 + 1.05; wx < w/2 - .5; wx += 1.85) addWindow(x + wx, y, fz, 0);
      } else {
        const fx = x + (face === 'east' ? w/2 + .012 : -w/2 - .012);
        for (let wz = -d/2 + 1.05; wz < d/2 - .5; wz += 1.85) addWindow(fx, y, z + wz, Math.PI/2);
      }
    }
    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.5,w*.36), .7, Math.min(2,d*.35)), mats.metal);
    roofBox.position.set(x + w*.12, h + .35, z - d*.08); roofBox.castShadow = true; world.add(roofBox);
    addSign(label, x, z, w, d, h, face);
  }

  function addWindow(x,y,z,rot) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.08,1.08,.08), mats.darkMetal);
    frame.position.set(x,y,z); frame.rotation.y=rot; world.add(frame);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(.82,.82), mats.glass);
    pane.position.set(x + Math.sin(rot)*.05,y,z + Math.cos(rot)*.05); pane.rotation.y=rot; world.add(pane);
  }

  function addSign(text, x,z,w,d,h,face) {
    const tex = makeLabelTexture(text, '#e7dcc5', '#272d2d');
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent:true });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(4.6, text.length*.45+.9), .7), mat);
    const south = face==='south', north=face==='north', east=face==='east';
    sign.position.set(x+(east?w/2+.03:face==='west'?-w/2-.03:0), Math.min(h-.9,3.1), z+(south?d/2+.03:north?-d/2-.03:0));
    sign.rotation.y = east?Math.PI/2:face==='west'?-Math.PI/2:north?Math.PI:0; world.add(sign);
  }

  function addCollider(x,z,w,d,h,name,mesh) {
    const c={x,z,w,d,minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,height:h,name,mesh}; colliders.push(c); mapShapes.push({x,z,w,d,name}); return c;
  }

  function addCrates(x,z,count,material,collision) {
    for(let i=0;i<count;i++){
      const s=i===0?1.65:1.35, ox=i?1.15:0, oy=i?1.65:.82;
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(s,s,s),material); mesh.position.set(x+ox,oy,z+(i?-.35:0)); mesh.castShadow=mesh.receiveShadow=true; world.add(mesh); shootables.push(mesh);
      if(collision)addCollider(x+ox,z+(i?-.35:0),s,s,oy+s/2,'CRATE',mesh);
      for(const r of [-.52,.52]){const band=new THREE.Mesh(new THREE.BoxGeometry(s+.03,.08,.06),mats.darkMetal);band.position.set(x+ox,oy+r,z+(i?-.35:0)+s/2+.03);world.add(band)}
    }
  }

  function addSite(letter,x,z,material){
    const ring=new THREE.Mesh(new THREE.RingGeometry(3.1,3.28,48),new THREE.MeshBasicMaterial({color:'#d98c30',transparent:true,opacity:.78,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.035,z);world.add(ring);
    const spokes=new THREE.Group();for(let i=0;i<4;i++){const line=new THREE.Mesh(new THREE.PlaneGeometry(.12,6.3),new THREE.MeshBasicMaterial({color:'#d98c30',transparent:true,opacity:.3}));line.rotation.x=-Math.PI/2;line.rotation.z=i*Math.PI/2;line.position.y=.032;spokes.add(line)}spokes.position.set(x,0,z);world.add(spokes);
    const marker=makeLabelTexture(letter,'#15191a','#df922f',256);const disc=new THREE.Mesh(new THREE.CircleGeometry(1.05,32),new THREE.MeshBasicMaterial({map:marker,transparent:true}));disc.rotation.x=-Math.PI/2;disc.position.set(x,.04,z);world.add(disc);
  }

  function addArch(x,z,rot,material,name){
    const horizontal=rot===0; addWall(x+(horizontal?-2:0),z+(horizontal?0:-2),horizontal?1:4.8,horizontal?4.8:1,3.3,material,true,name+' L'); addWall(x+(horizontal?2:0),z+(horizontal?0:2),horizontal?1:4.8,horizontal?4.8:1,3.3,material,true,name+' R');
    const lintel=new THREE.Mesh(new THREE.BoxGeometry(horizontal?3:4.8,1,horizontal?4.8:3),material);lintel.position.set(x,3,z);lintel.castShadow=true;world.add(lintel);shootables.push(lintel);
  }

  function addCanopy(x,z,w,d,roofMat,poleMat){
    const roof=new THREE.Mesh(new THREE.BoxGeometry(w,.18,d),roofMat);roof.position.set(x,3.1,z);roof.castShadow=true;world.add(roof);
    for(const sx of [-1,1])for(const sz of [-1,1]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,3.1,7),poleMat);p.position.set(x+sx*(w/2-.2),1.55,z+sz*(d/2-.2));world.add(p)}
  }

  function addScaffold(x,z,w,h,metalMat,plankMat){
    for(const sx of [-1,1])for(const sz of [-1,1]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,h,6),metalMat);p.position.set(x+sx*w/2,h/2,z+sz*.65);world.add(p)}
    for(const y of [1.1,3.1,5.1]){const plank=new THREE.Mesh(new THREE.BoxGeometry(w+.4,.12,1.6),plankMat);plank.position.set(x,y,z);plank.castShadow=true;world.add(plank)}
  }

  function addStreetLight(x,z,rot){const pole=new THREE.Mesh(new THREE.CylinderGeometry(.065,.09,4.8,8),mats.darkMetal);pole.position.set(x,2.4,z);world.add(pole);const arm=new THREE.Mesh(new THREE.BoxGeometry(1.2,.08,.08),mats.darkMetal);arm.position.set(x+Math.cos(rot)*.52,4.7,z+Math.sin(rot)*.52);arm.rotation.y=-rot;world.add(arm);const lamp=new THREE.Mesh(new THREE.BoxGeometry(.42,.13,.25),new THREE.MeshStandardMaterial({color:'#4c514e',emissive:'#ffd88f',emissiveIntensity:1.5}));lamp.position.set(x+Math.cos(rot)*1.04,4.62,z+Math.sin(rot)*1.04);lamp.rotation.y=-rot;world.add(lamp)}
  function addPlant(x,z,s){const pot=new THREE.Mesh(new THREE.CylinderGeometry(.38*s,.28*s,.7*s,9),mats.plaster);pot.position.set(x,.35*s,z);world.add(pot);for(let i=0;i<7;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.3*s,7,5),mats.foliage);const a=i/7*TAU;leaf.scale.set(.45,1.8,.35);leaf.rotation.z=(i%2?1:-1)*.65;leaf.position.set(x+Math.cos(a)*.25*s,1.1*s+Math.sin(i*2)*.12,z+Math.sin(a)*.25*s);world.add(leaf)}}
  function addDebris(x,z,random){if(colliders.some(c=>x>c.minX-1&&x<c.maxX+1&&z>c.minZ-1&&z<c.maxZ+1))return;const mesh=new THREE.Mesh(new THREE.BoxGeometry(.08+random()*.18,.035+random()*.06,.12+random()*.26),random()>.5?mats.concrete:mats.wood);mesh.position.set(x,.05,z);mesh.rotation.y=random()*TAU;world.add(mesh)}
  function addGraffiti(x,y,z,text,rot){const tex=makeLabelTexture(text,'transparent','#df8b35',256,true);const mesh=new THREE.Mesh(new THREE.PlaneGeometry(text.length*.28+.8,.7),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));mesh.position.set(x,y,z);mesh.rotation.y=rot;world.add(mesh)}

  function addCable(a,b,radius){const mid=a.clone().add(b).multiplyScalar(.5);mid.y-=.8;const curve=new THREE.CatmullRomCurve3([a,mid,b]);const tube=new THREE.Mesh(new THREE.TubeGeometry(curve,18,radius,5,false),mats.black);world.add(tube)}
}

function makeRoutes(){
  return {
    attackA:[[[0,22],[-9,16],[-14.5,11],[-14.5,7],[-18,-1],[-18,-9]],[[-3,23],[-7,13],[-7,8],[-11,4],[-14,-1],[-18,-9]],[[3,23],[0,15],[0,8],[0,-5.5],[-5.5,-6.8],[-11,-6.5],[-18,-9]]],
    attackB:[[[0,22],[9,16],[14.5,11],[14.5,7],[18,-1],[18,-8]],[[3,23],[7,13],[7,8],[11,4],[14,-1],[18,-8]],[[-3,23],[0,15],[0,8],[0,-5.5],[5.5,-6.8],[11,-6.3],[18,-8]]],
    defendA:[[[-4,-20.5],[-10.8,-18],[-10.8,-13],[-14,-10],[-17,-8]],[[0,-20],[-7,-17],[-10.8,-13],[-10.8,-7],[-14,-6]]],
    defendB:[[[4,-20.5],[10.8,-18],[10.8,-14],[10.8,-8],[14,-6],[17,-7]],[[0,-20],[7,-17],[10.8,-13],[10.8,-7],[14,-5]]],
    defendMid:[[[0,-20],[0,-16],[0,-11]],[[-2,-20],[-5,-15],[-5,-9]]],
  };
}

function locationAt(x,z){if(z>18)return 'SOUTH SPAWN';if(z<-18)return 'NORTH SPAWN';if(x<-11&&z<0)return 'A SITE';if(x>11&&z<0)return 'B SITE';if(Math.abs(x)<7&&Math.abs(z)<10)return 'MID MARKET';if(x<-10)return z>7?'A LONG':'A CONNECTOR';if(x>10)return z>7?'B LONG':'B CONNECTOR';return z>8?'LOWER MID':'UPPER MID'}

function makeSurfaceTexture(base,fleck,style,rng){
  const size=256,canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d');ctx.fillStyle=base;ctx.fillRect(0,0,size,size);
  for(let i=0;i<5200;i++){const a=.02+rng()*.1;ctx.fillStyle=hexAlpha(fleck,a);const s=.4+rng()*2;ctx.fillRect(rng()*size,rng()*size,s,s)}
  if(style==='brick'){ctx.strokeStyle='rgba(42,30,26,.35)';ctx.lineWidth=3;for(let y=0;y<size;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();for(let x=(y/32%2)*32;x<size;x+=64){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+32);ctx.stroke()}}}
  if(style==='metal'){for(let x=0;x<size;x+=16){const g=ctx.createLinearGradient(x,0,x+16,0);g.addColorStop(0,'rgba(255,255,255,.11)');g.addColorStop(.5,'rgba(0,0,0,.09)');g.addColorStop(1,'rgba(255,255,255,.08)');ctx.fillStyle=g;ctx.fillRect(x,0,16,size)}}
  if(style==='asphalt'){ctx.strokeStyle='rgba(20,22,21,.2)';for(let i=0;i<18;i++){ctx.beginPath();let x=rng()*size,y=rng()*size;ctx.moveTo(x,y);for(let j=0;j<5;j++){x+=(rng()-.5)*28;y+=rng()*18;ctx.lineTo(x,y)}ctx.stroke()}}
  if(style==='plaster'){for(let i=0;i<22;i++){ctx.fillStyle=`rgba(92,80,65,${.03+rng()*.05})`;ctx.beginPath();ctx.ellipse(rng()*size,rng()*size,4+rng()*18,2+rng()*10,rng()*TAU,0,TAU);ctx.fill()}}
  const tex=new THREE.CanvasTexture(canvas);return tex;
}
function makeLabelTexture(text,bg,fg,size=512,rough=false){const c=document.createElement('canvas');c.width=size;c.height=size/3;const x=c.getContext('2d');if(bg!=='transparent'){x.fillStyle=bg;x.fillRect(0,0,c.width,c.height)}x.fillStyle=fg;x.textAlign='center';x.textBaseline='middle';x.font=`900 ${rough?72:64}px Arial Narrow, sans-serif`;x.save();if(rough)x.rotate(-.025);x.fillText(text,c.width/2,c.height/2,c.width*.9);x.restore();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
function hexAlpha(hex,a){const h=hex.replace('#','');const n=parseInt(h.length===3?h.split('').map(c=>c+c).join(''):h,16);return`rgba(${n>>16},${(n>>8)&255},${n&255},${a})`}
function mulberry32(seed){return()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}

function addSky(scene){
  const geo=new THREE.SphereGeometry(145,32,18);const mat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color('#6f929e')},bottom:{value:new THREE.Color('#d7c39e')},offset:{value:14},power:{value:.75}},vertexShader:'varying vec3 vWorldPosition; void main(){vec4 worldPosition=modelMatrix*vec4(position,1.0);vWorldPosition=worldPosition.xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform vec3 top;uniform vec3 bottom;uniform float offset;uniform float power;varying vec3 vWorldPosition;void main(){float h=normalize(vWorldPosition+offset).y;gl_FragColor=vec4(mix(bottom,top,max(pow(max(h,0.0),power),0.0)),1.0);}'});scene.add(new THREE.Mesh(geo,mat));const sun=new THREE.Mesh(new THREE.SphereGeometry(4,16,16),new THREE.MeshBasicMaterial({color:'#ffe4a4'}));sun.position.set(-73,52,80);scene.add(sun)
}

async function loadKenneyProps(world,onProgress,shootables,addCollider){
  const loader=new GLTFLoader();const props=[
    ['urban/detail-dumpster-closed.glb',[-27.2,.04,11.5],1.3,Math.PI/2,[1.5,1.1,1.2]],['urban/pallet.glb',[-13.2,.04,19],1.5,.1,[1.5,1.1,.28]],['urban/pallet.glb',[13.6,.04,18.8],1.4,-.2,[1.4,1,.28]],
    ['urban/detail-barrier-strong-type-a.glb',[-6.5,.04,-18],1.65,0,[2.2,.55,1.1]],['urban/detail-barrier-strong-type-a.glb',[6.4,.04,-18],1.65,Math.PI,[2.2,.55,1.1]],['urban/detail-bricks-type-a.glb',[-28.8,.04,-9],1.2,Math.PI/2,[.8,.45,.55]],
    ['urban/truck-grey.glb',[26.5,.04,14.8],1.45,-Math.PI/2,[3.8,1.8,2.4]],['urban/tree-small.glb',[-27.5,.04,17.5],1.7,0,[.7,.7,2]],['blaster/crate-medium.glb',[19.8,.04,-10.7],1.25,0,[1.3,1.3,1.3]],
  ];let done=0;onProgress(0,props.length);
  await Promise.all(props.map(async([file,pos,scale,rot,footprint])=>{try{const gltf=await loader.loadAsync(`/assets/kenney/${file}`);const root=gltf.scene;root.position.set(...pos);root.scale.setScalar(scale);root.rotation.y=rot;root.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;shootables.push(o)}});world.add(root);if(footprint)addCollider(pos[0],pos[2],footprint[0],footprint[1],footprint[2],'TACTICAL PROP',root)}catch(error){console.warn('Optional prop failed to load',file,error)}finally{done++;onProgress(done,props.length)}}));return true
}
