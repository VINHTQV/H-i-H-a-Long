// Cảnh 3D "thế giới khối vuông" của hội quán. Tách khỏi app.js: nếu CDN three.js lỗi,
// chỉ module này hỏng, bảng điều khiển và bàn tròn vẫn chạy.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

export function buildWorld(ctx){
  const {$, esc, NAMES, rank, dragonCanvas, toast, waitingSet, toggleTo} = ctx;
  const host = $("#scene");
  const renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const labelR = new CSS2DRenderer(); labelR.setSize(innerWidth, innerHeight);
  labelR.domElement.style.position = "fixed"; labelR.domElement.style.inset = "0"; labelR.domElement.style.pointerEvents = "none";
  $("#labels").appendChild(labelR.domElement);

  const scene = new THREE.Scene();
  scene.background = gradTexture(["#3d9be9","#8fd3ff","#e8f7ff"]);
  scene.fog = new THREE.Fog(0xbfe6ff, 170, 330);
  const camera = new THREE.PerspectiveCamera(40, innerWidth/innerHeight, 0.5, 600);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.maxPolarAngle = 1.32; controls.minDistance = 12; controls.maxDistance = 230;
  controls.target.set(0, 2, -6); camera.position.set(78, 70, 96);

  const hemi = new THREE.HemisphereLight(0xcfeaff, 0x6b8f3a, 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.4);
  sun.position.set(60, 90, 40); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, {left:-95, right:95, top:95, bottom:-95, near:10, far:300});
  sun.shadow.bias = -0.0004; scene.add(sun);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const matCache = {};
  const mat = (c, extra) => { const k = c + JSON.stringify(extra||{}); return matCache[k] ||= new THREE.MeshLambertMaterial({color:c, ...extra}); };
  function B(parent, w, h, d, x, y, z, color, opts = {}){
    const m = new THREE.Mesh(box, opts.mat || mat(color, opts.extra));
    m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = opts.cast !== false; m.receiveShadow = true;
    if(opts.ry) m.rotation.y = opts.ry;
    parent.add(m); return m;
  }
  const clickables = [];
  const tagRoot = (obj, action) => { obj.userData.action = action; clickables.push(obj); };

  /* ---- Địa hình ---- */
  const N = 84;
  const riverX = z => -24 + Math.sin(z / 11) * 5;
  const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  function height(x, z){
    if(z > 40) return -3;                                   // biển
    if(z > 35) return -1 + (z < 38 ? 1 : 0);                // bãi cát
    if(Math.abs(x - riverX(z)) < 2.6 && z > -60) return -3; // sông
    let h = 0;
    h += 9 * Math.exp(-((x-34)**2 + (z+30)**2) / 160);      // đồi ký túc xá
    h += 5 * Math.exp(-((x+40)**2 + (z+26)**2) / 140);      // đồi rừng tây
    if(z < -56) h += Math.min(24, (-56 - z) * 1.3 + hash(x, z) * 3 + Math.sin(x / 5) * 3); // núi phía bắc
    if(Math.abs(x) < 20 && Math.abs(z) < 22) h = 0;         // quảng trường bằng phẳng
    if(Math.abs(x - 34) < 9 && Math.abs(z + 30) < 7) h = 9;   // nền ký túc xá trên đồi
    return Math.round(h);
  }
  const H = {};
  for(let x = -N; x <= N; x++) for(let z = -N; z <= N; z++) H[x+","+z] = height(x, z);
  const hAt = (x, z) => H[Math.round(x)+","+Math.round(z)] ?? 0;
  const isRoad = (x, z) => (Math.abs(x) <= 1.5 && z > -10 && z < 36) || (Math.abs(z - 8) <= 1.5 && x > -50 && x < 50 && hAt(x,z) === 0)
                       || (Math.abs(x) < 14 && z > -2 && z < 16);
  const types = {grass:[], dirt:[], sand:[], stone:[], snow:[], road:[], sandBed:[]};
  for(let x = -N; x <= N; x++) for(let z = -N; z <= N; z++){
    const h = H[x+","+z];
    let top = "grass";
    if(h <= -3) top = "sandBed"; else if(h <= 0 && z > 34) top = "sand";
    else if(h >= 16) top = "snow"; else if(h >= 6 && z < -54) top = "stone";
    else if(h === 0 && isRoad(x, z)) top = "road";
    types[top].push([x, h, z]);
    const nmin = Math.min(H[(x+1)+","+z] ?? h, H[(x-1)+","+z] ?? h, H[x+","+(z+1)] ?? h, H[x+","+(z-1)] ?? h, h);
    for(let y = h - 1; y >= Math.max(nmin, h - 12); y--) types[top === "stone" || top === "snow" ? "stone" : top.startsWith("sand") ? "sand" : "dirt"].push([x, y, z]);
  }
  const TCOL = {grass:"#69c043", dirt:"#9b6a3f", sand:"#f3dd96", stone:"#9aa0a8", snow:"#f7fbff", road:"#c9c2b4", sandBed:"#e2c785"};
  const col = new THREE.Color(), dummy = new THREE.Object3D(), terrain = {};
  for(const [k, list] of Object.entries(types)){
    if(!list.length) continue;
    const im = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({color:0xffffff}), list.length);
    list.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      col.set(TCOL[k]).offsetHSL(0, 0, (hash(x, z + y) - .5) * (k === "road" ? .08 : .06)); im.setColorAt(i, col);
    });
    im.receiveShadow = true; im.castShadow = k !== "road" && k !== "sandBed";
    im.userData.base = im.instanceColor.array.slice(); terrain[k] = im;
    scene.add(im);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshPhongMaterial({color:0x2fb7d8, transparent:true, opacity:.82, shininess:90, specular:0xffffff}));
  water.rotation.x = -Math.PI/2; water.position.y = -1.15; water.receiveShadow = true; scene.add(water);

  const ZONES = [[48, -6, 13], [34, -30, 12], [-34, 24, 8], [10, 46, 8]];
  const inZone = (x, z, r = 0) => ZONES.some(([zx, zz, zr]) => Math.hypot(x - zx, z - zz) < zr + r);
  /* ---- Cây ---- */
  const trunks = [], leaves = [];
  function tree(x, z, big){
    const y = hAt(x, z) + .5, th = big ? 6 : 3 + Math.floor(hash(x, z) * 2);
    for(let i = 0; i < th; i++) trunks.push([x, y + i + .5, z]);
    const r = big ? 4 : 2, top = y + th;
    for(let dx = -r; dx <= r; dx++) for(let dz = -r; dz <= r; dz++) for(let dy = -1; dy <= (big ? 3 : 1); dy++){
      if(dx*dx + dz*dz + dy*dy * 1.5 <= r*r + .5 && hash(x+dx+dy, z+dz) > .12) leaves.push([x+dx, top+dy, z+dz, big]);
    }
  }
  for(let i = 0; i < 420; i++){
    const x = Math.round((hash(i, 7) - .5) * 164), z = Math.round((hash(3, i) - .5) * 164), h = hAt(x, z);
    const inTown = Math.abs(x) < 60 && z > -46 && z < 34 && h <= 1;
    if(h < 0 || h > 12 || z > 33 || inTown || Math.abs(x - riverX(z)) < 4 || inZone(x, z, 2)) continue;
    tree(x, z, false);
  }
  [[-12, 25], [16, 24], [-36, 10], [30, 14], [-6, -24], [22, -22]].forEach(([x, z]) => tree(x, z, false));
  tree(-34, 24, true); // cây đại thụ trong công viên
  const trunkIM = new THREE.InstancedMesh(box, mat("#7a4e2b"), trunks.length);
  trunks.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.updateMatrix(); trunkIM.setMatrixAt(i, dummy.matrix); });
  trunkIM.castShadow = trunkIM.receiveShadow = true; scene.add(trunkIM);
  const leafIM = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({color:0xffffff}), leaves.length);
  leaves.forEach(([x, y, z, big], i) => {
    dummy.position.set(x, y, z); dummy.updateMatrix(); leafIM.setMatrixAt(i, dummy.matrix);
    if(big){ const p = ["#ff9ec7","#ffc2dc","#ff7eb6","#ffd1e6","#c7a6ff","#9fd8ff"]; col.set(p[Math.floor(hash(x+y, z) * p.length)]); }
    else col.set("#3e9b3a").offsetHSL((hash(x, z) - .5) * .04, 0, (hash(z, y) - .5) * .12);
    leafIM.setColorAt(i, col);
  });
  leafIM.castShadow = leafIM.receiveShadow = true; leafIM.userData.base = leafIM.instanceColor.array.slice(); scene.add(leafIM);
  label(scene, "Cây đại thụ cầu vồng", "", -34, 16, 24);

  /* ---- Nhà dân ---- */
  const ROOFS = ["#e8743b","#d9512c","#f09a3e","#c8442f","#e2683a","#b8452a"];
  const WALLS = ["#fff4dc","#f7e7c6","#ffffff","#f3dfc1","#fde9d0"];
  function house(x, z, w, d, floors, ry){
    const g = new THREE.Group(); g.position.set(x, .5, z); g.rotation.y = ry;
    const wall = WALLS[Math.floor(hash(x, z) * WALLS.length)], roof = ROOFS[Math.floor(hash(z, x) * ROOFS.length)];
    const hgt = floors * 3;
    B(g, w + .4, .6, d + .4, 0, .3, 0, "#a39d92");
    B(g, w, hgt, d, 0, hgt/2 + .6, 0, wall);
    for(const sx of [-1, 1]) B(g, .5, hgt, .5, sx * w/2, hgt/2 + .6, d/2, "#8a5a36", {cast:false});
    B(g, w + .2, .4, .5, 0, 3.6, d/2, "#8a5a36", {cast:false});
    B(g, 1.4, 2.2, .2, 0, 1.7, d/2 + .05, "#6b3f22");
    for(let f = 0; f < floors; f++) for(const sx of [-w/3.2, w/3.2]){
      if(f === 0 && Math.abs(sx) < 1) continue;
      B(g, 1.1, 1.1, .15, sx, 2.2 + f*3, d/2 + .06, "#4d8fd6", {cast:false});
      B(g, 1.5, .25, .4, sx, 1.55 + f*3, d/2 + .15, "#8a5a36", {cast:false});
    }
    for(let i = 0; i <= Math.ceil(w/2); i++){
      const ww = w + 1.2 - i*2; if(ww <= 0) break;
      B(g, ww, 1, d + 1.2, 0, hgt + 1.1 + i, 0, roof);
    }
    if(hash(x+1, z) > .4) B(g, .9, 2.5, .9, w/4, hgt + 2.4, -d/4, "#9c8f80");
    scene.add(g);
  }
  const free = (x, z, r) => {
    if(inZone(x, z, r)) return false;
    for(let dx = -r; dx <= r; dx += 2) for(let dz = -r; dz <= r; dz += 2){ if(hAt(x+dx, z+dz) !== 0 || isRoad(x+dx, z+dz)) return false; }
    return Math.abs(x - riverX(z)) > r + 4;
  };
  for(let gx = -76; gx <= 76; gx += 9) for(let gz = -50; gz <= 30; gz += 9){
    const x = gx + Math.round((hash(gx, gz) - .5) * 3), z = gz + Math.round((hash(gz, gx) - .5) * 3);
    if(Math.abs(x) < 22 && z > -24 && z < 18) continue;
    if(!free(x, z, 4)) continue;
    const w = 5 + Math.floor(hash(x, 1) * 3) * 1, d = 5 + Math.floor(hash(1, z) * 3);
    const ry = Math.abs(z - 8) < 8 ? (z < 8 ? 0 : Math.PI) : (x < 0 ? Math.PI/2 : -Math.PI/2);
    house(x, z, w, d, hash(x, z) > .55 ? 2 : 1, ry);
  }

  /* ---- Cầu qua sông ---- */
  for(const bz of [8, 26, -20]){
    const bx = riverX(bz), g = new THREE.Group(); g.position.set(bx, 0, bz); scene.add(g);
    B(g, 9, .5, 3.4, 0, .45, 0, "#b98a5a");
    for(const s of [-1, 1]){ B(g, 9, .8, .3, 0, 1.1, s * 1.6, "#8a5a36"); }
    for(const s of [-3.6, 3.6]) B(g, .9, 3, .9, s, -.6, 0, "#9aa0a8");
  }

  /* ---- Cảng ---- */
  const boats = [];
  const pier = new THREE.Group(); scene.add(pier);
  B(pier, 4, .4, 18, 10, -.3, 46, "#b98a5a");
  for(let i = 0; i < 6; i++) for(const s of [-1.8, 1.8]) B(pier, .5, 3, .5, 10 + s, -1.4, 38 + i * 3.2, "#7a4e2b");
  B(pier, 16, .4, 3.5, 16, -.3, 52, "#b98a5a");
  boat(4, 50, "#d7263d"); boat(22, 46, "#2f6fdf"); boat(-8, 58, "#f2c14e");
  function boat(x, z, sail){
    const g = new THREE.Group(); g.position.set(x, -1, z); scene.add(g);
    B(g, 2.6, 1, 6, 0, 0, 0, "#8a5a36"); B(g, 2, .4, 5, 0, .6, 0, "#a8754a");
    B(g, .3, 6, .3, 0, 3.5, 0, "#6b3f22"); B(g, .15, 4, 3, 0, 4, .3, sail);
    g.userData.bob = Math.random() * 6; boats.push(g);
  }

  /* ---- Thánh đường bốn tháp ---- */
  const cath = new THREE.Group(); cath.position.set(48, .5, -6); scene.add(cath);
  B(cath, 12, 11, 16, 0, 5.5, 0, "#efe8dc");
  for(let i = 0; i < 6; i++) B(cath, 12 - i*2.2 + 1, 1, 17, 0, 11.5 + i, 0, "#5a6b8c");
  for(const [sx, sz] of [[-6,-8],[6,-8],[-6,8],[6,8]]){
    const t = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 18, 8), mat("#e6dccb")); t.position.set(sx, 9, sz); t.castShadow = t.receiveShadow = true; cath.add(t);
    const c = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6, 8), mat("#4a5c80")); c.position.set(sx, 21, sz); c.castShadow = true; cath.add(c);
  }
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, .3, 12), mat("#ff8fb1", {emissive:0x7a2040}));
  rose.rotation.x = Math.PI/2; rose.position.set(0, 7.5, 8.1); cath.add(rose);
  B(cath, 3.2, 5, .3, 0, 2.5, 8.1, "#6b3f22");
  cath.rotation.y = -Math.PI/2;
  label(scene, "Thánh đường", "", 48, 26, -6);

  /* ---- Ký túc xá trên đồi → Việc hội ---- */
  const dormY = hAt(34, -30) + .5;
  const dorm = new THREE.Group(); dorm.position.set(34, dormY, -30); scene.add(dorm);
  B(dorm, 14, 8, 9, 0, 4, 0, "#fff0f3");
  for(let i = 0; i < 5; i++) B(dorm, 15 - i*3, 1, 10, 0, 8.5 + i, 0, "#e86a8a");
  for(let f = 0; f < 2; f++) for(let k = -2; k <= 2; k++) B(dorm, 1.3, 1.5, .2, k * 2.6, 2.4 + f * 3.4, 4.55, "#7cc4ff", {cast:false});
  B(dorm, 2, 3, .3, 0, 1.5, 4.6, "#8a5a36");
  dorm.rotation.y = Math.PI * .1;
  tagRoot(dorm, "tasks");
  label(scene, "Ký túc xá", "Việc hội", 34, dormY + 15, -30, "tasks");

  /* ---- HỘI QUÁN ---- */
  const guild = new THREE.Group(); guild.position.set(0, .5, -14); scene.add(guild);
  const ROOF = "#e8743b", ROOF_D = "#c9562a", WALL = "#fff4dc", WOOD = "#8a5a36", STONE = "#b9b2a6";
  B(guild, 32, 1.2, 22, 0, .6, 0, STONE);
  for(let i = 0; i < 3; i++) B(guild, 9, .9 - i * .3, 1.3, 0, (.9 - i * .3) / 2, 11.6 + i * 1.3, "#cfc7b8");
  B(guild, 28, 10, 18, 0, 6.2, 0, WALL);
  for(let x = -13; x <= 13; x += 3.25) B(guild, .6, 10, .6, x, 6.2, 9.05, WOOD, {cast:false});
  B(guild, 28.4, .7, .7, 0, 6.6, 9.1, WOOD, {cast:false});
  B(guild, 28.4, .7, .7, 0, 11, 9.1, WOOD, {cast:false});
  for(const x of [-10, -5, 5, 10]){
    B(guild, 2, 2.6, .2, x, 3.6, 9.12, "#4d8fd6", {cast:false});
    B(guild, 2, 2.6, .2, x, 8.8, 9.12, "#4d8fd6", {cast:false});
  }
  B(guild, 6, 5.5, .4, 0, 3.95, 9.15, "#5a3418");
  B(guild, 7.2, .8, .8, 0, 7.1, 9.3, WOOD);
  for(let i = 0; i < 8; i++) B(guild, 30 - i*3.6, 1.2, 20 - i*.2, 0, 11.8 + i*1.2, 0, i % 2 ? ROOF_D : ROOF);
  // ban công tầng 2 với bảng nhiệm vụ hạng S
  B(guild, 12, .5, 3, 0, 6.9, 10.6, WOOD);
  for(let x = -5.5; x <= 5.5; x += 1.1) B(guild, .2, 1.2, .2, x, 7.7, 12, WOOD, {cast:false});
  B(guild, 12, .25, .3, 0, 8.3, 12, WOOD, {cast:false});
  const sBoard = new THREE.Group(); sBoard.position.set(0, 8.4, 9.4); guild.add(sBoard);
  B(sBoard, 4.4, 2.6, .3, 0, 0, 0, "#e8b23a"); B(sBoard, 3.8, 2.1, .2, 0, 0, .1, "#5a2a14");
  [-1.2, 0, 1.2].forEach(x => B(sBoard, .9, 1.3, .1, x, 0, .25, "#fff1c7", {cast:false}));
  tagRoot(sBoard, "questsS");
  // tháp chính
  B(guild, 9, 14, 9, 0, 18, -2, WALL);
  for(const sx of [-4.5, 4.5]) B(guild, .7, 14, .7, sx, 18, 2.55, WOOD, {cast:false});
  B(guild, 3, 4, .2, 0, 21, 2.56, "#4d8fd6", {cast:false});
  for(let i = 0; i < 6; i++) B(guild, 10.5 - i*1.8, 1.2, 10.5 - i*1.8, 0, 25.6 + i*1.2, -2, i % 2 ? ROOF_D : ROOF);
  B(guild, .4, 8, .4, 0, 36, -2, "#5a3418");
  // tháp tròn hai bên
  for(const sx of [-15.5, 15.5]){
    const t = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 17, 8), mat(WALL)); t.position.set(sx, 9.2, 8.5); t.castShadow = t.receiveShadow = true; guild.add(t);
    const c = new THREE.Mesh(new THREE.ConeGeometry(4, 7, 8), mat("#c9302c")); c.position.set(sx, 21.2, 8.5); c.castShadow = true; guild.add(c);
    B(guild, 1.2, 1.8, .3, sx, 13, 11.5, "#4d8fd6", {cast:false});
  }
  // cờ hội & băng rôn
  const bannerMat = new THREE.MeshLambertMaterial({map: bannerTexture("#d7263d"), side:THREE.DoubleSide});
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(6, 8), bannerMat); banner.position.set(0, 18, 2.62); guild.add(banner);
  const flagMat = new THREE.MeshLambertMaterial({map: flagTexture("#d7263d"), side:THREE.DoubleSide});
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.6, 12, 1), flagMat); flag.position.set(3.2, 38.2, -2); guild.add(flag);
  const sideFlags = [];
  for(const sx of [-15.5, 15.5]){
    B(guild, .25, 6, .25, sx, 27.5, 8.5, "#5a3418");
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8, 8, 1), flagMat); f.position.set(sx + 1.6, 29.5, 8.5); guild.add(f); sideFlags.push(f);
  }
  const signMat = new THREE.MeshBasicMaterial({map: signTexture("Hội quán"), transparent:true});
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.4), signMat); sign.position.set(0, 10.45, 9.2); guild.add(sign);
  // đèn lồng
  const lanterns = [];
  for(const sx of [-4, 4]) lanterns.push(B(guild, .7, .9, .7, sx, 6.3, 9.7, "#ffcf5a", {extra:{emissive:0xff9a2a}}));
  tagRoot(guild, "decrees");
  label(scene, "Hội quán", "Sắc lệnh Hội trưởng", 0, 41, -14, "decrees");
  label(scene, "Nhiệm vụ hạng S", "", 0, 7.6, -2.2, "questsS");

  /* ---- Bảng nhiệm vụ ngoài quảng trường ---- */
  const board = new THREE.Group(); board.position.set(-9, .5, 4); board.rotation.y = .35; scene.add(board);
  for(const sx of [-4.2, 4.2]) B(board, .7, 6.5, .7, sx, 3.25, 0, "#6b3f22");
  B(board, 9.2, 4.6, .5, 0, 4, 0, "#7a4e2b"); B(board, 8.4, 3.8, .3, 0, 4, .2, "#d9a866");
  for(let i = 0; i < 5; i++) B(board, 10 - i*2, .6, 1.4, 0, 6.6 + i*.6, 0, ROOF);
  const papers = new THREE.Group(); papers.position.set(0, 4, .4); board.add(papers);
  tagRoot(board, "quests");
  label(scene, "Bảng nhiệm vụ", "Bấm để chọn", -9, 11, 4, "quests");
  // đài phun nước
  const fount = new THREE.Group(); fount.position.set(6, .5, 6); scene.add(fount);
  B(fount, 7, 1, 7, 0, .5, 0, "#cfc7b8"); B(fount, 6, .3, 6, 0, 1.05, 0, "#4cc3e6", {cast:false});
  B(fount, 1.4, 3, 1.4, 0, 2, 0, "#cfc7b8"); B(fount, 3, .5, 3, 0, 3.6, 0, "#cfc7b8");
  const spray = B(fount, .8, 1.6, .8, 0, 4.6, 0, "#9fe6ff", {extra:{transparent:true, opacity:.7}, cast:false});
  // hàng quán quảng trường
  for(const [x, z] of [[14, 2], [-15, 12], [14, 13]]){
    const s = new THREE.Group(); s.position.set(x, .5, z); scene.add(s);
    B(s, 4, 1.2, 2, 0, .6, 0, "#a8754a");
    for(const sx of [-1.8, 1.8]) B(s, .25, 3.2, .25, sx, 1.6, -.8, "#6b3f22");
    for(let i = 0; i < 4; i++) B(s, .9, .25, 2.6, -1.5 + i, 3.3, 0, i % 2 ? "#ffffff" : "#d7263d");
  }

  /* ---- Mây ---- */
  const clouds = [];
  for(let i = 0; i < 14; i++){
    const g = new THREE.Group(); g.position.set((hash(i, 2) - .5) * 260, 92 + hash(i, 9) * 12, (hash(5, i) - .5) * 160 - 60);
    const n = 3 + Math.floor(hash(i, 4) * 4);
    for(let k = 0; k < n; k++) B(g, 6 + hash(k, i) * 8, 2.4, 5 + hash(i, k) * 6, k * 4 - n * 2, hash(k, k+i) * 1.5, (hash(i+k, 3) - .5) * 4, "#ffffff", {extra:{transparent:true, opacity:.92}, cast:false});
    scene.add(g); clouds.push(g);
  }

  /* ---- Rồng lửa bay quanh hội quán ---- */
  const dragon = new THREE.Group(); scene.add(dragon);
  const DR = "#d7263d", DD = "#9c1c1c", DB = "#ffb347";
  const body = new THREE.Group(); dragon.add(body);
  B(body, 2.4, 2.2, 6, 0, 0, 0, DR); B(body, 1.6, .6, 5, 0, -1.1, 0, DB);
  const head = new THREE.Group(); head.position.set(0, .8, 3.8); body.add(head);
  B(head, 2, 1.8, 2.4, 0, 0, 0, DR); B(head, 1.6, 1, 1.6, 0, -.3, 1.8, DR);
  for(const s of [-1, 1]){ B(head, .3, .3, .2, s*.55, .3, 1.15, "#ffe36e", {extra:{emissive:0xffb000}}); B(head, .3, 1.4, .3, s*.6, 1.3, -.6, "#f4e1b5"); }
  const fire = B(head, .9, .9, 2.2, 0, -.4, 3.2, "#ff9a1f", {extra:{emissive:0xff5a00, transparent:true, opacity:.9}, cast:false});
  const fire2 = B(head, .5, .5, 1.6, 0, -.4, 4.6, "#ffe36e", {extra:{emissive:0xffc000, transparent:true, opacity:.85}, cast:false});
  let tail = body;
  for(let i = 0; i < 5; i++){
    const seg = new THREE.Group(); seg.position.set(0, 0, i ? -1.6 : -3.4); tail.add(seg);
    B(seg, 1.8 - i*.3, 1.6 - i*.25, 1.8, 0, 0, -.6, i % 2 ? DD : DR);
    if(i === 4) B(seg, 1.4, .3, 1.4, 0, .3, -1.6, "#ffb347");
    tail = seg; seg.userData.seg = i;
  }
  const wings = [];
  for(const s of [-1, 1]){
    const w = new THREE.Group(); w.position.set(s * 1.2, .8, .5); body.add(w);
    B(w, 4.5, .25, 3, s * 2.4, 0, 0, DD); B(w, 3, .2, 2, s * 5.6, 0, -.6, DR);
    w.userData.side = s; wings.push(w);
  }
  dragon.scale.setScalar(1.1);
  const dragonLight = new THREE.PointLight(0xff7a2a, 30, 22); head.add(dragonLight); dragonLight.position.set(0, 0, 3);

  /* ---- Thành viên & Hội trưởng ---- */
  const chars = {};
  function person(key, cfg){
    const g = new THREE.Group();
    const skin = "#f6d1a8";
    const legs = [-.35, .35].map(sx => { const l = new THREE.Group(); l.position.set(sx, 1.4, 0); g.add(l); B(l, .6, 1.4, .6, 0, -.7, 0, cfg.pants); return l; });
    B(g, 1.5, 1.6, .9, 0, 2.2, 0, cfg.shirt);
    B(g, 1.55, .3, .95, 0, 1.55, 0, cfg.belt || "#5a3418");
    const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 1, 2.9, 0); g.add(a); B(a, .5, 1.5, .5, 0, -.65, 0, cfg.shirt); B(a, .5, .4, .5, 0, -1.55, 0, skin); return a; });
    const hd = new THREE.Group(); hd.position.set(0, 3.0, 0); g.add(hd);
    B(hd, 1.3, 1.3, 1.3, 0, .65, 0, skin);
    B(hd, 1.36, .45, 1.36, 0, 1.15, -.05, cfg.hair);
    for(const s of [-.3, .3]) B(hd, .22, .22, .05, s, .7, .66, "#1b1b1b", {cast:false});
    cfg.hat?.(hd);
    if(cfg.cape) B(g, 1.6, 2.6, .15, 0, 1.9, -.55, cfg.cape);
    g.userData = {key, legs, arms, home: cfg.home.slice(), target: cfg.home.slice(), wander: cfg.wander, phase: Math.random() * 6};
    g.position.set(cfg.home[0], .5, cfg.home[1]);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 24), new THREE.MeshBasicMaterial({color:0xd7263d, transparent:true, opacity:.9}));
    ring.rotation.x = -Math.PI/2; ring.position.y = .05; ring.visible = false; g.add(ring); g.userData.ring = ring;
    scene.add(g); tagRoot(g, key === "user" ? "decrees" : "member:" + key);
    const div = document.createElement("div"); div.className = "lbl char"; div.dataset.action = key === "user" ? "decrees" : "member:" + key;
    div.innerHTML = `<span class="bubble" style="display:none">…</span><span class="tag">${cfg.label}</span>`;
    const lo = new CSS2DObject(div); lo.position.set(0, 5.2, 0); g.add(lo); g.userData.div = div;
    chars[key] = g; return g;
  }
  person("user", {label:"Hội trưởng Vinh", shirt:"#1d2b53", pants:"#2b2118", hair:"#2b1d14", cape:"#d7263d", home:[0, -1.2], wander:0,
    hat: hd => { B(hd, 1.4, .35, 1.4, 0, 1.5, 0, "#f2c14e"); for(const [x, z] of [[-.5,.5],[.5,.5],[0,.5],[-.5,-.5],[.5,-.5]]) B(hd, .25, .5, .25, x, 1.85, z, "#f2c14e"); }});
  person("claude", {label:"Claude", shirt:"#e36d3d", pants:"#6b3f22", hair:"#6b3f22", home:[-4, 7], wander:7,
    hat: hd => { B(hd, 1.8, .25, 1.8, 0, 1.4, 0, "#b8471d"); B(hd, 1.1, .8, 1.1, 0, 1.9, 0, "#e36d3d"); B(hd, .6, .7, .6, 0, 2.6, -.1, "#e36d3d"); }});
  person("codex", {label:"Codex", shirt:"#3d4152", pants:"#24262f", hair:"#9aa0a8", home:[4, 10], wander:7,
    hat: hd => { B(hd, 1.5, .5, 1.5, 0, 1.25, 0, "#5d6275"); B(hd, .3, .7, .3, .75, .7, 0, "#9fe6ff", {extra:{emissive:0x2aa0c0}}); }});
  person("gemini", {label:"Gemini", shirt:"#3f7ae0", pants:"#24407a", hair:"#f2e2b0", home:[10, 0], wander:7, cape:"#9fd0ff",
    hat: hd => { for(const s of [-1, 1]){ const st = B(hd, .5, .5, .5, s*.5, 1.75, 0, "#ffe36e", {extra:{emissive:0xffb000}}); st.rotation.set(.6, .6, 0); } }});

  /* ---- Nhãn ---- */
  function label(parent, title, sub, x, y, z, action){
    const div = document.createElement("div"); div.className = "lbl";
    if(action) div.dataset.action = action; else div.style.pointerEvents = "none";
    div.innerHTML = `<span class="tag">${esc(title)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}`;
    const o = new CSS2DObject(div); o.position.set(x, y, z); parent.add(o); return div;
  }
  labelR.domElement.addEventListener("click", e => { const a = e.target.closest("[data-action]"); if(a) doAction(a.dataset.action); });
  labelR.domElement.style.pointerEvents = "none";

  /* ---- Bấm vào cảnh ---- */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", e => down = [e.clientX, e.clientY]);
  renderer.domElement.addEventListener("pointerup", e => {
    if(!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const hit = pick(e); if(hit) doAction(hit);
  });
  renderer.domElement.addEventListener("pointermove", e => { renderer.domElement.style.cursor = pick(e) ? "pointer" : "grab"; });
  function pick(e){
    mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(clickables, true);
    for(const h of hits){ let o = h.object; while(o && !o.userData.action) o = o.parent; if(o) return o.userData.action; }
    return null;
  }
  function doAction(a){
    if(a.startsWith("member:")){ toggleTo(a.slice(7)); toast((ctx.toSel.includes(a.slice(7)) ? "Đã gọi " : "Đã bỏ ") + NAMES[a.slice(7)] + " khỏi bàn tròn"); return; }
    if(a === "questsS") fly("guild");
    else if(a === "quests") fly("board");
    ctx.openTab(a);
  }

  /* ---- Bay camera ---- */
  const VIEWS = {all:[[78,70,96],[0,2,-6]], guild:[[26,28,40],[0,15,-10]], board:[[-2,10,22],[-9,4,4]]};
  let flight = null;
  function fly(name){
    const v = VIEWS[name]; if(!v) return;
    flight = {t:0, p0:camera.position.clone(), t0:controls.target.clone(), p1:new THREE.Vector3(...v[0]), t1:new THREE.Vector3(...v[1])};
  }

  /* ---- Đồng bộ trạng thái vào cảnh ---- */
  let guildColor = null, guildName = null, paperKey = "";
  function sync(s){
    const c = s.guild?.color || "#d7263d", n = s.guild?.name || "";
    if(c !== guildColor){ guildColor = c; bannerMat.map = bannerTexture(c); flagMat.map = flagTexture(c); bannerMat.needsUpdate = flagMat.needsUpdate = true; }
    if(n !== guildName){ guildName = n; signMat.map = signTexture(n ? "Hội quán " + n : "Hội quán"); signMat.needsUpdate = true; }
    const key = s.jobs.map(j => j.status).join();
    if(key !== paperKey){
      paperKey = key; papers.clear();
      const PC = {new:"#fff6dc", want:"#ffd36e", applied:"#a8e29a", skip:"#b9b0a0"};
      s.jobs.forEach((j, i) => {
        const x = -3.2 + (i % 5) * 1.6, y = i < 5 ? .85 : -.85;
        const p = B(papers, 1.2, 1.4, .06, x, y, 0, PC[j.status] || PC.new, {cast:false}); p.rotation.z = (hash(i, 3) - .5) * .25;
        B(papers, .22, .22, .22, x, y + .6, .08, rank(j) === "S" ? "#d7263d" : "#2f6fdf", {cast:false});
      });
    }
    syncSelection(); syncTyping(s);
    if(THEMES[curTheme].toon) applyMaterials();   // banner/giấy mới cũng phải theo nét anime
  }
  function syncSelection(){
    for(const [k, g] of Object.entries(chars)){ if(k === "user") continue; const on = ctx.toSel.includes(k); g.userData.ring.visible = on; g.userData.div.classList.toggle("sel", on); }
  }
  let typingNow = new Set();
  function syncTyping(s){
    typingNow = ctx.state ? waitingSet() : new Set();
    for(const [k, g] of Object.entries(chars)) g.userData.div.querySelector(".bubble").style.display = typingNow.has(k) ? "" : "none";
  }

  /* ---- Phong cách bản đồ ---- */
  // cột đèn lồng quanh quảng trường (sáng lên vào ban đêm)
  const lampLights = [];
  [[-14, -1], [14, -1], [-14, 17], [14, 17], [-3, 30], [3, 30]].forEach(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, .5, z); scene.add(g);
    B(g, .4, 5, .4, 0, 2.5, 0, "#3b2a1c"); B(g, 1.3, .3, 1.3, 0, 5.1, 0, "#3b2a1c");
    lanterns.push(B(g, .8, 1, .8, 0, 5.8, 0, "#ffcf5a", {extra:{emissive:0xff9a2a}}));
    B(g, 1.1, .25, 1.1, 0, 6.4, 0, "#c9302c");
    if(i < 4){ const l = new THREE.PointLight(0xffb347, 0, 20, 1.6); l.position.set(x, 6.3, z); scene.add(l); lampLights.push(l); }
  });
  lanterns.forEach(l => l.userData.lantern = true);
  const lanternGlow = new THREE.MeshBasicMaterial({color:0xffd46a});
  const windowMats = [mat("#4d8fd6"), mat("#7cc4ff")];
  const cloudMat = clouds[0].children[0].material;
  const THEMES = {
    day:    {sky:"day",    grad:["#3d9be9","#8fd3ff","#e8f7ff"], fog:[0xbfe6ff,170,330], hemi:[0xcfeaff,0x6b8f3a,1.25], sun:[0xfff1d0,2.4,[60,90,40]],   water:[.53,.65,.52], cloud:[0xffffff,.92]},
    anime:  {              grad:["#1f7bff","#69c6ff","#d4f3ff"], fog:[0xaee3ff,200,380], hemi:[0xe6f6ff,0x7fb050,1.6],  sun:[0xfff8e8,2.2,[50,100,30]],  water:[.52,.9,.55],  cloud:[0xffffff,1], toon:true},
    sunset: {sky:"sunset", grad:["#3b3a78","#e8795a","#ffc27a"], fog:[0xf0a070,110,300], hemi:[0xffc49a,0x5a3a40,.75],  sun:[0xff8a3c,2.8,[120,20,-30]], water:[.05,.55,.45], cloud:[0xffc9a8,.9]},
    night:  {sky:"night",  grad:["#050a1c","#0e1a3c","#1d2b53"], fog:[0x0b1430,80,250],  hemi:[0x3a5a9a,0x0b1018,.35],  sun:[0x9fc3ff,.55,[-60,80,-30]], water:[.62,.6,.16],  cloud:[0x2a3558,.7], glow:1, fireflies:true},
    winter: {sky:"winter", grad:["#9fb8d8","#d6e4f2","#f4f8ff"], fog:[0xdfe8f2,100,280], hemi:[0xeef4ff,0xb8c4d0,1.2],  sun:[0xf4f7ff,1.7,[40,70,60]],   water:[.55,.35,.6],  cloud:[0xf4f8ff,.95], snow:true},
    blossom:{              grad:["#78b8ff","#cfe8ff","#ffe1ee"], fog:[0xffe4f0,160,340], hemi:[0xffe6f2,0x7fa050,1.3],  sun:[0xfff0e0,2.3,[60,90,40]],   water:[.52,.6,.6],   cloud:[0xfff4fa,.95], pink:true},
    dusk:   {sky:"dusk",   grad:["#2a2350","#7a5a8f","#e59a7a"], fog:[0x8a7aa8,110,300], hemi:[0xb0a0d8,0x40384a,.7],   sun:[0xffb38a,1.4,[-90,28,40]],  water:[.7,.35,.35],  cloud:[0xd8b8d8,.9], glow:.6},
  };
  let curTheme = "day", waterHSL = THEMES.day.water;
  const skyCache = {}, texLoader = new THREE.TextureLoader();
  function setSky(T){
    const want = T.sky;
    if(want && skyCache[want]){ scene.background = skyCache[want]; return; }
    scene.background = gradTexture(T.grad);              // hiện ngay gradient, ảnh về thì thay
    if(!want) return;
    texLoader.load(`/assets/sky/${want}.jpg`, tex => {
      tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
      skyCache[want] = tex; if(THEMES[curTheme].sky === want) scene.background = tex;
    }, undefined, () => console.warn("Không tải được bầu trời " + want + " (server cần khởi động lại để có /assets)"));
  }
  const toonGrad = new THREE.DataTexture(new Uint8Array([80, 170, 255]), 3, 1, THREE.RedFormat);
  toonGrad.minFilter = toonGrad.magFilter = THREE.NearestFilter; toonGrad.needsUpdate = true;
  const toonCache = new Map();
  function toonOf(m){
    let t = toonCache.get(m);
    if(!t){ t = new THREE.MeshToonMaterial({color:m.color.clone(), emissive:m.emissive.clone(), transparent:m.transparent, opacity:m.opacity, side:m.side, gradientMap:toonGrad}); toonCache.set(m, t); }
    if(t.map !== m.map){ t.map = m.map; t.needsUpdate = true; }
    return t;
  }
  function applyMaterials(){
    const T = THEMES[curTheme];
    scene.traverse(o => {
      if(!o.isMesh || o === water) return;
      const base = o.userData.origMat ||= o.material;     // giữ vật liệu gốc để quay lại
      let m = T.toon && base.isMeshLambertMaterial ? toonOf(base) : base;
      if(o.userData.lantern && T.glow) m = lanternGlow;
      o.material = m;
    });
  }
  function paint(im, fn){ for(let i = 0; i < im.count; i++){ fn(i); im.setColorAt(i, col); } im.instanceColor.needsUpdate = true; }
  function restore(im){ im.instanceColor.array.set(im.userData.base); im.instanceColor.needsUpdate = true; }
  const PINK = ["#ffb7d5","#ff9ec7","#ffc9e0","#f7a8c8","#ffd6e8","#ff8fbf"];
  function setTheme(name){
    curTheme = THEMES[name] ? name : "day";
    const T = THEMES[curTheme];
    hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2];
    sun.color.set(T.sun[0]); sun.intensity = T.sun[1]; sun.position.set(...T.sun[2]);
    scene.fog.color.set(T.fog[0]); scene.fog.near = T.fog[1]; scene.fog.far = T.fog[2];
    waterHSL = T.water; cloudMat.color.set(T.cloud[0]); cloudMat.opacity = T.cloud[1];
    setSky(T);
    // màu địa hình & lá
    Object.values(terrain).forEach(restore); restore(leafIM);
    if(T.snow){
      if(terrain.grass) paint(terrain.grass, i => col.setHSL(.58, .3, .9 + (hash(i, 1) - .5) * .06));
      if(terrain.dirt) paint(terrain.dirt, i => col.setHSL(.07, .18, .5 + (hash(i, 2) - .5) * .06));
      paint(leafIM, i => col.setHSL(.58, .25, .88 + (hash(i, 3) - .5) * .08));
    }
    if(T.pink) paint(leafIM, i => leaves[i][3] ? col.fromArray(leafIM.userData.base, i * 3) : col.set(PINK[Math.floor(hash(i, 5) * PINK.length)]));
    // đèn & cửa sổ
    const glow = T.glow || 0;
    windowMats.forEach(m => { m.emissive.set(glow ? 0xffb347 : 0x000000); m.emissiveIntensity = glow * .9; });
    lampLights.forEach(l => l.intensity = glow * 40);
    applyMaterials();
    snow.visible = !!T.snow; petals.visible = !!T.pink; flies.visible = !!T.fireflies;
  }
  // hạt: tuyết, cánh hoa, đom đóm
  const dotTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d");
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.45, "rgba(255,255,255,.85)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  function particles(n, color, size, box, additive){
    const pos = new Float32Array(n * 3);
    for(let i = 0; i < n; i++){ pos[i*3] = box[0] + Math.random() * (box[1] - box[0]); pos[i*3+1] = box[2] + Math.random() * (box[3] - box[2]); pos[i*3+2] = box[4] + Math.random() * (box[5] - box[4]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({color, size, map:dotTex, transparent:true, depthWrite:false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog:!additive}));
    p.visible = false; p.frustumCulled = false;
    p.userData = {box, base: pos.slice(), seed: Float32Array.from({length:n}, () => Math.random() * 6.28)};
    scene.add(p); return p;
  }
  const snow = particles(3000, 0xffffff, .6, [-100, 100, 0, 90, -100, 70]);
  const petals = particles(900, 0xff9ec7, .75, [-90, 90, 0, 60, -90, 60]);
  const flies = particles(220, 0xfff27a, .8, [-55, 55, 1, 7, -40, 34], true);
  function fall(p, speed, sway, t, dt){
    const a = p.geometry.attributes.position, bx = p.userData.box, s = p.userData.seed;
    for(let i = 0; i < a.count; i++){
      let y = a.getY(i) - speed * dt * (.6 + s[i] / 15);
      if(y < bx[2]) y = bx[3];
      a.setX(i, a.getX(i) + Math.sin(t + s[i]) * sway * dt); a.setY(i, y);
    }
    a.needsUpdate = true;
  }
  function animFx(dt, t){
    if(snow.visible) fall(snow, 7, .6, t, dt);
    if(petals.visible) fall(petals, 2.6, 2.2, t, dt);
    if(flies.visible){
      const a = flies.geometry.attributes.position, b = flies.userData.base, s = flies.userData.seed;
      for(let i = 0; i < a.count; i++) a.setXYZ(i, b[i*3] + Math.sin(t * .6 + s[i]) * 2, b[i*3+1] + Math.sin(t * 1.1 + s[i] * 2) * .8, b[i*3+2] + Math.cos(t * .5 + s[i]) * 2);
      a.needsUpdate = true; flies.material.opacity = .7 + Math.sin(t * 3) * .3;
    }
  }
  function setAutoRotate(v){ controls.autoRotate = v; controls.autoRotateSpeed = .5; }
  function snapshot(){ renderer.render(scene, camera); return renderer.domElement.toDataURL("image/png"); }

  /* ---- Vòng lặp ---- */
  const clock = new THREE.Clock();
  let paused = false;   // đang ở bảng điều khiển: không vẽ cảnh 3D cho đỡ tốn GPU
  function setPaused(v){ paused = v; if(!v) clock.getDelta(); }
  function loop(){
    if(paused){ requestAnimationFrame(loop); return; }
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
    if(flight){
      flight.t = Math.min(1, flight.t + dt / 1.4); const k = 1 - Math.pow(1 - flight.t, 3);
      camera.position.lerpVectors(flight.p0, flight.p1, k); controls.target.lerpVectors(flight.t0, flight.t1, k);
      if(flight.t >= 1) flight = null;
    }
    controls.update();
    // rồng
    const a = t * .22, R = 30;
    dragon.position.set(Math.cos(a) * R, 40 + Math.sin(t * .7) * 3, -14 + Math.sin(a) * R);
    dragon.rotation.y = -a; body.rotation.z = Math.sin(t * .7) * .12;
    wings.forEach(w => w.rotation.z = w.userData.side * Math.sin(t * 5) * .55);
    let seg = body.children.find(c => c.userData.seg === 0), i = 0;
    while(seg){ seg.rotation.y = Math.sin(t * 2 - i * .7) * .25; i++; seg = seg.children.find(c => c.userData.seg === i); }
    const fl = .7 + Math.sin(t * 22) * .25 + Math.sin(t * 13) * .15;
    fire.scale.set(.9 * fl, .9 * fl, 2.2 * fl); fire2.scale.set(.5 * fl, .5 * fl, 1.6 * fl);
    dragonLight.intensity = 22 + fl * 14;
    // cờ bay
    for(const f of [flag, ...sideFlags]){ const pos = f.geometry.attributes.position; for(let v = 0; v < pos.count; v++){ const x = pos.getX(v); pos.setZ(v, Math.sin(x * 1.5 - t * 4) * .25 * (x + 3) / 6); } pos.needsUpdate = true; }
    // nhân vật
    for(const g of Object.values(chars)){
      const u = g.userData, busy = typingNow.has(u.key);
      const dx = u.target[0] - g.position.x, dz = u.target[1] - g.position.z, dist = Math.hypot(dx, dz);
      let walking = false;
      if(u.wander && !busy){
        if(dist < .3){ if(Math.random() < .006){ const an = Math.random() * 6.28, r = Math.random() * u.wander; u.target = [u.home[0] + Math.cos(an) * r, u.home[1] + Math.sin(an) * r]; } }
        else { const sp = 2.2 * dt; g.position.x += dx / dist * sp; g.position.z += dz / dist * sp; g.rotation.y = Math.atan2(dx, dz); walking = true; }
      } else if(busy) g.rotation.y += (Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) - g.rotation.y) * .1;
      else g.rotation.y = 0;
      const sw = walking ? Math.sin(t * 9 + u.phase) * .7 : busy ? Math.sin(t * 14) * .15 : 0;
      u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw;
      u.arms[0].rotation.x = -sw; u.arms[1].rotation.x = busy ? -1.2 + Math.sin(t * 16) * .3 : sw;
      g.position.y = .5 + (busy ? Math.abs(Math.sin(t * 8)) * .25 : 0);
    }
    clouds.forEach((c, k) => { c.position.x += dt * (1.2 + k % 3 * .4); if(c.position.x > 130) c.position.x = -130; });
    boats.forEach(b => { b.position.y = -1 + Math.sin(t * 1.3 + b.userData.bob) * .15; b.rotation.z = Math.sin(t + b.userData.bob) * .05; });
    spray.scale.y = 1 + Math.sin(t * 6) * .25;
    water.material.color.setHSL(waterHSL[0], waterHSL[1], waterHSL[2] + Math.sin(t * .8) * .02);
    animFx(dt, t);
    renderer.render(scene, camera); labelR.render(scene, camera);
    requestAnimationFrame(loop);
  }
  addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); labelR.setSize(innerWidth, innerHeight); });
  document.fonts.ready.then(() => { guildName = null; if(ctx.state) sync(ctx.state); });
  loop();
  return {sync, syncSelection, fly, setTheme, setAutoRotate, snapshot, setPaused};

  /* ---- Texture vẽ tay ---- */
  function gradTexture(stops){
    const c = document.createElement("canvas"); c.width = 4; c.height = 256; const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, stops[0]); gr.addColorStop(.55, stops[1]); gr.addColorStop(1, stops[2]);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function bannerTexture(color){
    const c = document.createElement("canvas"); c.width = 192; c.height = 256; const g = c.getContext("2d");
    g.fillStyle = color; g.fillRect(0, 0, 192, 224);
    g.beginPath(); g.moveTo(0, 224); g.lineTo(96, 256); g.lineTo(192, 224); g.fill();
    g.fillStyle = "#f2c14e"; g.fillRect(0, 0, 192, 10); g.fillRect(8, 10, 6, 210); g.fillRect(178, 10, 6, 210);
    g.fillStyle = "#fff6dc"; g.beginPath(); g.arc(96, 110, 70, 0, 7); g.fill();
    g.imageSmoothingEnabled = false; g.drawImage(dragonCanvas(160), 16, 30);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
  }
  function flagTexture(color){
    const c = document.createElement("canvas"); c.width = 160; c.height = 96; const g = c.getContext("2d");
    g.fillStyle = color; g.fillRect(0, 0, 160, 96); g.fillStyle = "#f2c14e"; g.fillRect(0, 0, 160, 6); g.fillRect(0, 90, 160, 6);
    g.imageSmoothingEnabled = false; g.drawImage(dragonCanvas(96), 32, 0);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
  }
  function signTexture(text){
    const c = document.createElement("canvas"); c.width = 1024; c.height = 176; const g = c.getContext("2d");
    g.fillStyle = "#6b3f22"; g.fillRect(0, 0, 1024, 176); g.fillStyle = "#8a5a36"; g.fillRect(10, 10, 1004, 156);
    g.fillStyle = "#ffd75e"; g.font = '800 104px "Grenze Gotisch", serif'; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#3b1c08"; g.shadowOffsetY = 6; g.fillText(text, 512, 92, 960);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
}
