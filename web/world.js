// Cảnh 3D «Quần đảo Ma pháp Hỏa Long» — Three.js 0.170 PBR + Sky + Water + Bloom + CC0 GLB Models:
// - Bầu trời tán xạ vật lý (Sky.js) + Đại dương phản chiếu thực (Water.js) + ACESFilmic + UnrealBloomPass
// - Tải mô hình .glb thật (Rồng Georgia-Tech Dragon.glb, chim biển GLB, prop Fantasy Town CC0) kèm phương án dự phòng chi tiết
// - Từng ngôi nhà (Tháp đồng hồ Bản đồ, Quán rượu Cối xay gió, Hải đăng Cảng, Nhà kính Hiệu sách) & từng loài cây (Sồi, Thông, Anh đào) là mô hình riêng biệt
// - Từng tờ nhiệm vụ 3D trên Bảng NV & Ban công Hạng S bấm vào mở ngay bảng chi tiết!
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { Sky } from "three/addons/objects/Sky.js";
import { Water } from "three/addons/objects/Water.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function buildWorld(ctx){
  const {$, esc, NAMES, rank, toast, waitingSet, toggleTo} = ctx;
  const host = $("#scene");
  const W = () => host.clientWidth || innerWidth, H = () => host.clientHeight || innerHeight;

  const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W(), H());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const labelR = new CSS2DRenderer();
  labelR.setSize(W(), H());
  labelR.domElement.style.position = "absolute";
  labelR.domElement.style.inset = "0";
  labelR.domElement.style.pointerEvents = "none";
  $("#labels").appendChild(labelR.domElement);

  // Tooltip nổi khi rê chuột qua tờ nhiệm vụ 3D
  const hoverTip = document.createElement("div");
  hoverTip.style.cssText = "position:fixed;pointer-events:none;z-index:20;display:none;background:rgba(15,21,38,.92);color:#fff;border:1.5px solid #f5bd3d;border-radius:10px;padding:6px 11px;font:600 12.5px/1.35 'Be Vietnam Pro',sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:290px";
  document.body.appendChild(hoverTip);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc7e6ff, 0.0021);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.48;

  const camera = new THREE.PerspectiveCamera(42, W() / H(), 0.5, 1200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = 1.44;
  controls.minDistance = 7;
  controls.maxDistance = 240;
  controls.target.set(0, 7, -4);
  camera.position.set(74, 48, 92);

  /* ---- Post-Processing ---- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.34, 0.45, 0.92);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  /* ---- Bầu trời vật lý Sky.js + Sao đêm ---- */
  const sky = new Sky();
  sky.scale.setScalar(4500);
  scene.add(sky);
  const sunVec = new THREE.Vector3();

  const hemi = new THREE.HemisphereLight(0xdff1ff, 0x4b633c, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left:-105, right:105, top:105, bottom:-105, near:10, far:340});
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const starPos = new Float32Array(700 * 3);
  for(let i = 0; i < 700; i++){
    const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.46, r = 480;
    starPos[i*3] = Math.sin(ph) * Math.cos(th) * r;
    starPos[i*3+1] = Math.cos(ph) * r;
    starPos[i*3+2] = Math.sin(ph) * Math.sin(th) * r;
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({color:0xffffff, size:1.8, transparent:true, opacity:0, fog:false, depthWrite:false});
  scene.add(new THREE.Points(starGeo, starMat));

  /* ---- Đại dương phản chiếu thực Water.js ---- */
  const water = new Water(new THREE.PlaneGeometry(1400, 1400), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: waterNormalFallback(),
    sunDirection: new THREE.Vector3(0.5, 0.7, 0.4).normalize(),
    sunColor: 0xfff0d0,
    waterColor: 0x0a5e78,
    distortionScale: 3.4,
    fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2.2;
  scene.add(water);

  new THREE.TextureLoader().load(
    "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/waternormals.jpg",
    tex => { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; water.material.uniforms.normalSampler.value = tex; },
    undefined, () => {}
  );

  /* ---- Vật liệu PBR & Texture chi tiết ---- */
  const TEX = {
    stone: masonryTexture("#cfc8b9", "#948c7e", 6, 4),
    cliff: masonryTexture("#747e91", "#4b5466", 4, 4),
    roof: tileRoofTexture("#b83929", "#7d2016"),
    roofBlue: tileRoofTexture("#375075", "#243652"),
    roofRose: tileRoofTexture("#c7466b", "#8a2947"),
    roofCopper: tileRoofTexture("#3d8f7e", "#286155"),
    wood: woodPlankTexture("#6e4122", "#472711"),
    plaster: plasterTexture("#f7ebd2", "#e8d7b7"),
    plasterRose: plasterTexture("#fbe6ec", "#ebd0d9"),
  };

  const matCache = {};
  const mat = (c, extra = {}) => {
    const k = c + (extra.map?.uuid || "") + JSON.stringify({...extra, map:undefined, bumpMap:undefined});
    return matCache[k] ||= new THREE.MeshStandardMaterial({color:c, roughness:0.78, metalness:0.05, ...extra});
  };
  const stoneMat = mat("#d5cdbe", {map:TEX.stone, bumpMap:TEX.stone, bumpScale:0.09, roughness:0.76});
  const woodMat = mat("#6e4122", {map:TEX.wood, bumpMap:TEX.wood, bumpScale:0.08, roughness:0.78});
  const roofMat = mat("#c43d2c", {map:TEX.roof, bumpMap:TEX.roof, bumpScale:0.13, roughness:0.62});
  const roofBlueMat = mat("#3b547a", {map:TEX.roofBlue, bumpMap:TEX.roofBlue, bumpScale:0.13, roughness:0.65});
  const roofRoseMat = mat("#c94a6f", {map:TEX.roofRose, bumpMap:TEX.roofRose, bumpScale:0.13, roughness:0.65});
  const roofCopperMat = mat("#429684", {map:TEX.roofCopper, bumpMap:TEX.roofCopper, bumpScale:0.1, roughness:0.52, metalness:0.25});
  const plasterMat = mat("#f9eed6", {map:TEX.plaster, bumpMap:TEX.plaster, bumpScale:0.05, roughness:0.85});
  const plasterRoseMat = mat("#fce7ed", {map:TEX.plasterRose, bumpMap:TEX.plasterRose, bumpScale:0.05, roughness:0.85});
  const goldMat = mat("#f5bd3d", {roughness:0.25, metalness:0.88, emissive:0x664000, emissiveIntensity:0.25});

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  function P(parent, geo, x, y, z, color, opts = {}){
    const m = new THREE.Mesh(geo, opts.mat || mat(color, opts.extra));
    if(opts.s) m.scale.set(...opts.s);
    m.position.set(x, y, z);
    if(opts.rx) m.rotation.x = opts.rx;
    if(opts.ry) m.rotation.y = opts.ry;
    if(opts.rz) m.rotation.z = opts.rz;
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.recv !== false;
    parent.add(m);
    return m;
  }
  const B = (parent, w, h, d, x, y, z, color, opts = {}) => P(parent, boxGeo, x, y, z, color, {...opts, s:[w, h, d]});

  function gableGeo(w, h, d){
    const sh = new THREE.Shape();
    sh.moveTo(-w/2, 0); sh.lineTo(0, h); sh.lineTo(w/2, 0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, {depth:d, bevelEnabled:false});
    g.translate(0, 0, -d/2);
    return g;
  }

  const clickables = [];
  const tagRoot = (obj, action, job = null) => { obj.userData.action = action; if(job) obj.userData.job = job; clickables.push(obj); };
  const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  const fbm = (x, z) => Math.sin(x*.11 + z*.09)*.5 + Math.cos(x*.23 - z*.19)*.28 + Math.sin(x*.47 + z*.41)*.14;
  const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  /* ---- Địa hình Đảo Chính ---- */
  function mainIslandHeight(x, z){
    const ang = Math.atan2(z, x), r = Math.hypot(x * 0.84, (z - 2) * 0.92);
    const edge = 43 + Math.sin(ang * 5) * 3.8 + Math.cos(ang * 3 + 0.6) * 2.8 + fbm(x, z) * 2.2;
    if(r > edge + 9) return -6.2;
    const cliff = 1 - smoothstep(edge - 4.5, edge + 7.5, r);
    let h = -6.2 + cliff * 6.9 + fbm(x * .7, z * .7) * 0.45 * cliff;
    const citDist = Math.hypot(x * 0.72, z + 17);
    h += (1 - smoothstep(14, 24, citDist)) * 2.6;
    h += Math.exp(-((x)**2 + (z + 34)**2) / 115) * 18.0;
    h += Math.exp(-((x + 19)**2 + (z + 29)**2) / 95) * 12.2;
    h += Math.exp(-((x - 20)**2 + (z + 28)**2) / 95) * 11.0;
    if(z > 23 && Math.abs(x) < 23){
      const bay = smoothstep(23, 35, z);
      h = h * (1 - bay * 0.72) + (-1.4) * (bay * 0.72);
    }
    const plazaFlat = 1 - smoothstep(14.5, 19, Math.hypot(x, z - 6));
    h = h * (1 - plazaFlat) + 0.7 * plazaFlat;
    const guildFlat = 1 - smoothstep(13.5, 18, Math.hypot(x * 0.78, z + 14));
    h = h * (1 - guildFlat) + 3.3 * guildFlat;
    return h;
  }

  const ISL_SIZE = 114, SEG = 128;
  const iGeo = new THREE.PlaneGeometry(ISL_SIZE, ISL_SIZE, SEG, SEG);
  iGeo.rotateX(-Math.PI / 2);
  const ipos = iGeo.attributes.position, icols = new Float32Array(ipos.count * 3), ibase = new Float32Array(ipos.count * 3), ikind = new Uint8Array(ipos.count);
  const col = new THREE.Color();
  for(let i = 0; i < ipos.count; i++){
    const x = ipos.getX(i), z = ipos.getZ(i), y = mainIslandHeight(x, z);
    ipos.setY(i, y);
    let k = 0;
    if(y < -0.35) k = 1; else if(y > 15.2) k = 3; else if(y > 5.0 || Math.hypot(x, z - 6) < 15.6) k = 2;
    ikind[i] = k;
    if(k === 1) col.set("#ebd294").offsetHSL(0, 0, (hash(x, z) - .5) * .04);
    else if(k === 2) col.set(y > 5.0 ? "#6e7787" : "#cfc4b0").offsetHSL(0, 0, (hash(x, z) - .5) * .05);
    else if(k === 3) col.set("#f2f7fc");
    else col.set("#4c9e45").offsetHSL((hash(x*.2, z*.2) - .5) * .035, .04, Math.min(.07, y * .005));
    ibase[i*3] = icols[i*3] = col.r; ibase[i*3+1] = icols[i*3+1] = col.g; ibase[i*3+2] = icols[i*3+2] = col.b;
  }
  iGeo.setAttribute("color", new THREE.BufferAttribute(icols, 3));
  iGeo.computeVertexNormals();
  const mainIsland = new THREE.Mesh(iGeo, new THREE.MeshStandardMaterial({color:0xffffff, vertexColors:true, roughness:0.88, metalness:0.02, bumpMap:TEX.stone, bumpScale:0.15}));
  mainIsland.receiveShadow = mainIsland.castShadow = true;
  scene.add(mainIsland);

  /* ---- Cỏ đung đưa theo gió (3.200 bụi Instanced Shader) ---- */
  const bladeGeo = new THREE.PlaneGeometry(0.24, 0.95, 1, 3); bladeGeo.translate(0, 0.475, 0);
  const bPos = bladeGeo.attributes.position;
  for(let i = 0; i < bPos.count; i++){ const t = bPos.getY(i) / 0.95; bPos.setX(i, bPos.getX(i) * (1 - t * 0.88)); }
  bladeGeo.computeVertexNormals();
  const grassUniforms = {uTime:{value:0}, uBaseColor:{value:new THREE.Color("#2e6f2b")}, uTipColor:{value:new THREE.Color("#88d45c")}};
  const grassMat = new THREE.ShaderMaterial({
    uniforms: grassUniforms, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; varying float vH; void main(){ vH = clamp(position.y / 0.95, 0.0, 1.0); vec4 wp = instanceMatrix * vec4(position, 1.0); float sw = sin(uTime*2.4 + wp.x*0.35 + wp.z*0.28) * 0.24 * vH * vH; wp.x += sw; wp.z += cos(uTime*1.9 + wp.z*0.3) * 0.12 * vH * vH; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uBaseColor; uniform vec3 uTipColor; varying float vH; void main(){ gl_FragColor = vec4(mix(uBaseColor, uTipColor, smoothstep(0.0, 1.0, vH)), 1.0); }`,
  });
  const grassOffsets = [];
  for(let i = 0; i < 3600; i++){
    const ang = hash(i, 41) * Math.PI * 2, rad = 16.5 + hash(i, 53) * 25;
    const gx = Math.cos(ang)*rad, gz = Math.sin(ang)*rad, gy = mainIslandHeight(gx, gz);
    if(gy < 0.35 || gy > 5.0 || (Math.abs(gx) < 15 && gz > -24 && gz < 26) || (Math.abs(gx) < 6 && gz > 18)) continue;
    grassOffsets.push([gx, gy - 0.05, gz, hash(gx, gz) * 3.14, 0.75 + hash(gz, gx) * 0.75]);
  }
  const grassIM = new THREE.InstancedMesh(bladeGeo, grassMat, grassOffsets.length);
  const dummy = new THREE.Object3D();
  grassOffsets.forEach(([x, y, z, ry, sc], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); grassIM.setMatrixAt(i, dummy.matrix); });
  scene.add(grassIM);

  /* ---- Thác nước ---- */
  const fallTex = waterFoamCanvas();
  const fallMat = new THREE.MeshStandardMaterial({color:0x7ee8ff, map:fallTex, emissive:0x1b6680, emissiveIntensity:0.55, transparent:true, opacity:0.86, roughness:0.2, side:THREE.DoubleSide});
  for(const [wx, wy, wz, wh, ww, ry] of [[-16, 8.6, -23.5, 11.8, 3.8, 0.25], [16, 8.0, -22.5, 11.0, 3.4, -0.25]]){
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), fallMat);
    wf.position.set(wx, wy - wh/2 + 1, wz); wf.rotation.y = ry; scene.add(wf);
    P(scene, new THREE.RingGeometry(1.5, 3.8, 18), wx, -2.05, wz + 0.8, "#e6fbff", {rx:-Math.PI/2, extra:{emissive:0x66ccff, emissiveIntensity:0.6, transparent:true, opacity:0.6}, cast:false});
  }

  /* ---- Quảng trường La bàn GIS & Đài phun nước (ưu tiên nạp CC0 GLB, dự phòng đài đá chạm) ---- */
  const compassFloor = new THREE.Mesh(
    new THREE.CircleGeometry(14.8, 48),
    new THREE.MeshStandardMaterial({map:compassRoseTexture(), roughness:0.65, metalness:0.15, bumpMap:TEX.stone, bumpScale:0.06})
  );
  compassFloor.rotation.x = -Math.PI/2; compassFloor.position.set(0, 0.72, 6); compassFloor.receiveShadow = true;
  scene.add(compassFloor);

  const fount = new THREE.Group(); fount.position.set(9.2, 0.7, 6); scene.add(fount);
  const fountFallback = new THREE.Group(); fount.add(fountFallback);
  P(fountFallback, new THREE.CylinderGeometry(3.4, 3.8, .9, 16), 0, .45, 0, "#d5cdbe", {mat:stoneMat});
  P(fountFallback, new THREE.CylinderGeometry(2.9, 2.9, .22, 16), 0, .85, 0, "#3ec8eb", {extra:{roughness:0.1, metalness:0.2, emissive:0x0f5c73, emissiveIntensity:0.5}, cast:false});
  P(fountFallback, new THREE.CylinderGeometry(.55, .85, 2.5, 12), 0, 1.9, 0, "#d5cdbe", {mat:stoneMat});
  P(fountFallback, new THREE.CylinderGeometry(1.75, 1.0, .45, 14), 0, 3.1, 0, "#d5cdbe", {mat:stoneMat});
  const spray = P(fount, new THREE.ConeGeometry(.95, 1.6, 12), 0, 4.4, 0, "#b8f4ff", {rx:Math.PI, extra:{emissive:0x6fe3ff, emissiveIntensity:0.8, transparent:true, opacity:.78}, cast:false});

  /* ---- Tải mô hình CC0 .glb thật qua GLTFLoader (có fallback nếu offline/CORS) ---- */
  const gltfLoader = new GLTFLoader();
  const codeAsync = [];   // g3.2: vật code tải muộn (quầy chợ, xe đẩy) – ẩn khi dùng cảnh bake
  const live = {glbOn: false};   // trạng thái đổi theo thời gian, dùng chung giữa các phần dựng cảnh bên dưới
  const HF_FTK = "https://huggingface.co/datasets/XXIautomate/realm-cc0-library/resolve/main/fantasy-town-kit/";
  function loadGLB(url, onOk){
    gltfLoader.load(url, gltf => {
      gltf.scene.traverse(c => { if(c.isMesh){ c.castShadow = true; c.receiveShadow = true; } });
      onOk(gltf);
    }, undefined, () => {});
  }

  // Nạp đài phun nước & quầy chợ / xe đẩy CC0 từ Fantasy Town Kit
  loadGLB(HF_FTK + "fountain-center.glb", gltf => {
    const m = gltf.scene; m.scale.setScalar(3.4);
    fountFallback.visible = false;
    fount.add(m);
  });
  for(const [sx, sz, sry, file] of [[14.5, -1, -0.4, "stall-red.glb"], [-15.5, 12, 0.6, "cart-high.glb"]]){
    loadGLB(HF_FTK + file, gltf => {
      const m = gltf.scene; m.position.set(sx, 0.72, sz); m.rotation.y = sry; m.scale.setScalar(2.4);
      scene.add(m); codeAsync.push(m); m.visible = !live.glbOn;   // g3.2: ẩn khi đang dùng cảnh bake
    });
  }

  /* ---- SẠP BẢNG NHIỆM VỤ QUẢNG TRƯỜNG (-10.5, 0.7, 6) ---- */
  const board = new THREE.Group(); board.position.set(-10.5, 0.7, 6); board.rotation.y = .48; scene.add(board);
  B(board, 10.6, .5, 2.4, 0, .25, 0, "#cfc8b9", {mat:stoneMat});
  for(const sx of [-4.5, 4.5]){ B(board, .62, 6.8, .62, sx, 3.6, 0, "#6e4122", {mat:woodMat}); B(board, .9, .5, .9, sx, .75, 0, "#cfc8b9", {mat:stoneMat}); }
  B(board, 9.6, 5.0, .46, 0, 4.2, 0, "#5c3419", {mat:woodMat});
  B(board, 8.8, 4.2, .25, 0, 4.2, .18, "#cfa163", {extra:{roughness:0.9}});
  P(board, gableGeo(3.2, 1.8, 11.4), 0, 6.8, 0, "#c43d2c", {ry:Math.PI/2, mat:roofMat});
  B(board, .16, .16, 1.3, 0, 6.65, .7, "#2a1d15");
  P(board, new THREE.SphereGeometry(.38, 10, 10), 0, 6.25, 1.25, "#ffd466", {extra:{emissive:0xff9a2a, emissiveIntensity:2.2}, cast:false});
  const papers = new THREE.Group(); papers.position.set(0, 4.2, .35); board.add(papers);
  tagRoot(board, "quests");
  label(scene, "Bảng nhiệm vụ", "Bấm từng tờ để xem chi tiết", -10.5, 11.4, 6, "quests");

  /* ---- ĐẠI HỘI QUÁN «HỎA LONG» (Kiến trúc nhiều gian + Trụ đá + Tháp chuông + Ban công Hạng S) ---- */
  const guild = new THREE.Group(); guild.position.set(0, 3.3, -14); scene.add(guild);
  for(let i = 0; i < 6; i++) B(guild, 11.4 - i*.35, 0.48, 1.45, 0, -2.45 + i*0.45, 16.0 - i*1.15, "#cfc8b9", {mat:stoneMat});
  for(const sx of [-6.0, 6.0]){
    B(guild, 1.3, 1.6, 1.3, sx, -1.6, 15.2, "#cfc8b9", {mat:stoneMat});
    P(guild, new THREE.SphereGeometry(.5, 10, 10), sx, -.5, 15.2, "#ff9d2e", {extra:{emissive:0xff5a00, emissiveIntensity:2.6}, cast:false});
  }
  B(guild, 32, 1.2, 21.5, 0, .6, 0, "#cfc8b9", {mat:stoneMat});
  B(guild, 26.4, 9.8, 16.2, 0, 6.1, 0, "#f9eed6", {mat:plasterMat});
  // Trụ đá chống tường (buttresses) tạo khối kiến trúc thật
  for(const sx of [-13.4, 13.4]) for(const sz of [-5, 0, 5]) B(guild, 1.1, 8.2, 1.2, sx, 4.8, sz, "#cfc8b9", {mat:stoneMat});
  for(let x = -12; x <= 12; x += 3) B(guild, .52, 9.8, .52, x, 6.1, 8.15, "#6e4122", {mat:woodMat, cast:false});
  for(const x of [-10.5, -7.5, 7.5, 10.5]){
    B(guild, .3, 4.0, .25, x, 8.7, 8.2, "#6e4122", {mat:woodMat, rz:.65, cast:false});
    B(guild, .3, 4.0, .25, x, 8.7, 8.2, "#6e4122", {mat:woodMat, rz:-.65, cast:false});
  }
  B(guild, 26.8, .6, .6, 0, 6.4, 8.2, "#6e4122", {mat:woodMat, cast:false});
  B(guild, 26.8, .6, .6, 0, 10.9, 8.2, "#6e4122", {mat:woodMat, cast:false});

  const windowMats = [
    mat("#5eb0ff", {roughness:0.15, metalness:0.3, emissive:0x1b457a, emissiveIntensity:0.4}),
    mat("#82ccff", {roughness:0.15, metalness:0.3, emissive:0x1b457a, emissiveIntensity:0.4}),
  ];
  for(const x of [-9.2, -4.8, 4.8, 9.2]){
    B(guild, 2.0, 2.7, .24, x, 3.8, 8.15, "#472711", {mat:woodMat, cast:false});
    B(guild, 1.6, 2.3, .26, x, 3.8, 8.18, "#5eb0ff", {mat:windowMats[0], cast:false});
    B(guild, 2.0, 2.7, .24, x, 8.7, 8.15, "#472711", {mat:woodMat, cast:false});
    B(guild, 1.6, 2.3, .26, x, 8.7, 8.18, "#5eb0ff", {mat:windowMats[0], cast:false});
  }

  B(guild, 5.6, 5.1, .42, 0, 3.7, 8.2, "#472711", {mat:woodMat});
  P(guild, new THREE.CylinderGeometry(2.8, 2.8, .42, 18, 1, false, 0, Math.PI), 0, 6.25, 8.2, "#472711", {mat:woodMat, rx:Math.PI/2, rz:Math.PI/2});
  const crest = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), new THREE.MeshBasicMaterial({map:crestReliefTexture(), transparent:true}));
  crest.position.set(0, 9.7, 8.42); guild.add(crest);

  P(guild, gableGeo(29.8, 9.4, 19.2), 0, 11.0, 0, "#c43d2c", {mat:roofMat});
  B(guild, 1.8, 4.2, 1.8, -8.8, 17.5, -5.2, "#cfc8b9", {mat:stoneMat});
  B(guild, 1.8, 4.2, 1.8, 8.8, 17.5, -5.2, "#cfc8b9", {mat:stoneMat});
  for(const dx of [-7.5, 7.5]){
    B(guild, 2.6, 2.2, 2.6, dx, 13.8, 5.9, "#f9eed6", {mat:plasterMat});
    P(guild, gableGeo(3.1, 1.8, 3.1), dx, 14.9, 5.9, "#c43d2c", {mat:roofMat});
    B(guild, 1.1, 1.3, .22, dx, 13.8, 7.25, "#82ccff", {mat:windowMats[1], cast:false});
  }

  B(guild, 12.6, .5, 3.4, 0, 6.65, 9.8, "#6e4122", {mat:woodMat});
  for(let x = -5.8; x <= 5.8; x += 1.16) B(guild, .18, 1.15, .18, x, 7.45, 11.3, "#6e4122", {mat:woodMat, cast:false});
  B(guild, 12.6, .25, .3, 0, 8.05, 11.3, "#6e4122", {mat:woodMat, cast:false});
  const sBoard = new THREE.Group(); sBoard.position.set(0, 8.5, 8.55); guild.add(sBoard);
  B(sBoard, 5.2, 2.9, .32, 0, 0, 0, "#f5bd3d", {mat:goldMat});
  B(sBoard, 4.6, 2.4, .22, 0, 0, .1, "#4a2010", {mat:woodMat});
  const sPapers = new THREE.Group(); sPapers.position.set(0, 0, .28); sBoard.add(sPapers);
  tagRoot(sBoard, "questsS");

  B(guild, 8.8, 15.2, 8.8, 0, 17.6, -1.5, "#f9eed6", {mat:plasterMat});
  for(const sx of [-4.4, 4.4]) B(guild, .65, 15.2, .65, sx, 17.6, 2.9, "#6e4122", {mat:woodMat, cast:false});
  P(guild, new THREE.CylinderGeometry(1.9, 1.9, .32, 20), 0, 22.6, 2.95, "#ff8eb8", {rx:Math.PI/2, extra:{emissive:0xff4d88, emissiveIntensity:1.5, roughness:0.15}});
  P(guild, new THREE.ConeGeometry(7.1, 8.8, 8), 0, 29.4, -1.5, "#b83124", {mat:roofMat});
  B(guild, .36, 7.4, .36, 0, 36.2, -1.5, "#472711", {mat:woodMat});

  const astrolabe = new THREE.Group(); astrolabe.position.set(0, 35.0, 4.3); guild.add(astrolabe);
  const astroRing1 = P(astrolabe, new THREE.TorusGeometry(2.35, .12, 10, 36), 0, 0, 0, "#f5bd3d", {mat:goldMat, cast:false});
  const astroRing2 = P(astrolabe, new THREE.TorusGeometry(1.72, .1, 10, 32), 0, 0, 0, "#ff9642", {mat:goldMat, cast:false});
  const lacrimaMat = new THREE.MeshStandardMaterial({color:0xffcf5a, emissive:0xff5e73, emissiveIntensity:2.4, roughness:0.1});
  const lacrima = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), lacrimaMat);
  astrolabe.add(lacrima);

  for(const sx of [-15.2, 15.2]){
    P(guild, new THREE.CylinderGeometry(3.0, 3.35, 17.2, 14), sx, 9.2, 7.8, "#f9eed6", {mat:plasterMat});
    P(guild, new THREE.ConeGeometry(4.2, 7.8, 14), sx, 21.4, 7.8, "#b83124", {mat:roofMat});
    B(guild, 1.1, 1.8, .3, sx, 13.0, 10.9, "#5eb0ff", {mat:windowMats[0], cast:false});
  }

  const bannerMat = new THREE.MeshStandardMaterial({map:bannerTexture("#d7263d"), side:THREE.DoubleSide, roughness:0.8});
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 7.2), bannerMat); banner.position.set(0, 17.4, 3.0); guild.add(banner);
  const flagMat = new THREE.MeshStandardMaterial({map:flagTexture("#d7263d"), side:THREE.DoubleSide, roughness:0.8});
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.6, 12, 1), flagMat); flag.position.set(3.2, 38.0, -1.5); guild.add(flag);
  const sideFlags = [];
  for(const sx of [-15.2, 15.2]){
    B(guild, .25, 5.8, .25, sx, 27.4, 7.8, "#472711", {mat:woodMat});
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8, 8, 1), flagMat); f.position.set(sx + 1.6, 29.2, 7.8); guild.add(f); sideFlags.push(f);
  }
  const signMat = new THREE.MeshBasicMaterial({map:signTexture("Hội quán"), transparent:true});
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.45), signMat); sign.position.set(0, 11.3, 8.55); guild.add(sign);

  const lanterns = [];
  for(const sx of [-4.0, 4.0]) lanterns.push(B(guild, .72, .95, .72, sx, 6.2, 8.9, "#ffcf5a", {extra:{emissive:0xffa030, emissiveIntensity:2.0}}));
  tagRoot(guild, "decrees");
  label(scene, "Đại Hội quán Hỏa Long", "Sắc lệnh Hội trưởng", 0, 44, -14, "decrees");
  label(scene, "Ban công Hạng S", "", 0, 11.8, -3.2, "questsS");

  /* ---- 4 NGÔI NHÀ ĐẶC TRƯNG RIÊNG BIỆT (MỖI NHÀ MỘT KIẾN TRÚC CÓ GU!) ---- */
  // 1) Nhà Tháp Đồng hồ Bản đồ (-23, -3)
  (function buildClockHouse(){
    const g = new THREE.Group(); g.position.set(-23, Math.max(0.7, mainIslandHeight(-23, -3)), -3); g.rotation.y = 1.25; scene.add(g);
    B(g, 6.4, 1.4, 6.0, 0, .7, 0, "#cfc8b9", {mat:stoneMat});
    B(g, 5.6, 4.2, 5.2, 0, 3.5, 0, "#f9eed6", {mat:plasterMat});
    B(g, 6.2, 4.0, 5.8, 0, 7.4, 0, "#f9eed6", {mat:plasterMat}); // Tầng 2 nhô rộng kiểu trung cổ (jettying)
    P(g, gableGeo(6.8, 3.6, 6.4), 0, 9.4, 0, "#3b547a", {mat:roofBlueMat});
    // Tháp đồng hồ nhô ở góc + mặt đồng hồ vàng
    B(g, 2.8, 9.5, 2.8, 2.2, 6.2, 1.8, "#cfc8b9", {mat:stoneMat});
    P(g, new THREE.ConeGeometry(2.2, 4.2, 6), 2.2, 13.0, 1.8, "#429684", {mat:roofCopperMat});
    P(g, new THREE.CylinderGeometry(0.95, 0.95, 0.18, 20), 2.2, 9.6, 3.25, "#fff4cf", {rx:Math.PI/2, extra:{emissive:0xffd26a, emissiveIntensity:0.8}});
    B(g, 1.5, 2.4, .18, -0.8, 2.2, 2.65, "#472711", {mat:woodMat});
    B(g, 4.2, .25, 1.8, -0.5, 3.9, 3.3, "#c43d2c", {mat:roofMat, rx:0.35}); // Mái hiên sạp bản đồ
    label(scene, "Xưởng Bản đồ", "", -23, 15, -3);
  })();

  // 2) Quán rượu Cối xay gió (23, -2) — có cánh quạt xoay
  const windmillBlades = new THREE.Group();
  (function buildWindmillTavern(){
    const g = new THREE.Group(); g.position.set(23, Math.max(0.7, mainIslandHeight(23, -2)), -2); g.rotation.y = -1.2; scene.add(g);
    B(g, 7.2, 1.2, 6.0, 0, .6, 0, "#cfc8b9", {mat:stoneMat});
    B(g, 6.6, 4.4, 5.4, -0.6, 3.4, 0, "#f9eed6", {mat:plasterMat});
    P(g, gableGeo(7.4, 3.2, 6.0), -0.6, 5.6, 0, "#c43d2c", {mat:roofMat});
    // Tháp cối xay gió tròn gắn bên hông
    P(g, new THREE.CylinderGeometry(2.1, 2.6, 10.5, 12), 3.4, 5.4, 0, "#f9eed6", {mat:plasterMat});
    P(g, new THREE.ConeGeometry(2.5, 3.6, 12), 3.4, 12.4, 0, "#c43d2c", {mat:roofMat});
    windmillBlades.position.set(3.4, 9.2, 2.4);
    for(let i = 0; i < 4; i++){
      const arm = new THREE.Group(); arm.rotation.z = i * Math.PI/2;
      B(arm, .22, 4.4, .16, 0, 2.2, 0, "#5c3419", {mat:woodMat});
      B(arm, 1.1, 3.4, .06, .6, 2.5, .06, "#fff4d9");
      windmillBlades.add(arm);
    }
    g.add(windmillBlades);
    // Thùng rượu gỗ ngoài hiên
    for(const bx of [-2.4, -1.4]) P(g, new THREE.CylinderGeometry(.42, .42, 1.0, 10), bx, 1.7, 3.1, "#6e4122", {mat:woodMat});
    label(scene, "Quán Rượu Gió", "", 23, 14.5, -2);
  })();

  // 3) Hải đăng Cảng & Xưởng đóng thuyền (-21, 21)
  const beaconArm = new THREE.Group();
  (function buildLighthouse(){
    const g = new THREE.Group(); g.position.set(-21, Math.max(0.4, mainIslandHeight(-21, 21)), 21); g.rotation.y = 0.7; scene.add(g);
    P(g, new THREE.CylinderGeometry(2.8, 3.4, 2.0, 12), 0, 1.0, 0, "#cfc8b9", {mat:stoneMat});
    for(let s = 0; s < 5; s++){
      P(g, new THREE.CylinderGeometry(2.3 - s*.18, 2.5 - s*.18, 2.2, 14), 0, 3.1 + s*2.2, 0, s % 2 ? "#c43d2c" : "#fff4df");
    }
    P(g, new THREE.CylinderGeometry(1.9, 1.9, .4, 14), 0, 13.2, 0, "#472711", {mat:woodMat});
    P(g, new THREE.CylinderGeometry(1.25, 1.25, 1.8, 12), 0, 14.2, 0, "#fff0a6", {extra:{emissive:0xffbe3b, emissiveIntensity:2.4}});
    P(g, new THREE.ConeGeometry(1.9, 2.2, 12), 0, 16.2, 0, "#c43d2c", {mat:roofMat});
    beaconArm.position.set(0, 14.2, 0); g.add(beaconArm);
    // Xưởng thuyền mái cong kế bên
    B(g, 5.4, 3.2, 4.6, 5.2, 1.6, 0, "#6e4122", {mat:woodMat});
    P(g, gableGeo(6.0, 2.2, 5.0), 5.2, 3.2, 0, "#3b547a", {mat:roofBlueMat});
  })();

  // 4) Hiệu sách & Nhà kính Vườn hoa (22, 16)
  (function buildConservatory(){
    const g = new THREE.Group(); g.position.set(22, Math.max(0.7, mainIslandHeight(22, 16)), 16); g.rotation.y = -0.9; scene.add(g);
    B(g, 6.2, 1.0, 5.6, 0, .5, 0, "#cfc8b9", {mat:stoneMat});
    B(g, 5.6, 4.2, 5.0, -0.8, 3.1, 0, "#fce7ed", {mat:plasterRoseMat});
    P(g, gableGeo(6.4, 3.4, 5.6), -0.8, 5.2, 0, "#c94a6f", {mat:roofRoseMat});
    // Gian nhà kính vòm bên phải
    P(g, new THREE.CylinderGeometry(2.1, 2.1, 3.8, 12), 3.0, 2.4, 0, "#8fe6ff", {extra:{transparent:true, opacity:0.62, roughness:0.1, metalness:0.2}});
    P(g, new THREE.SphereGeometry(2.1, 12, 8, 0, Math.PI*2, 0, Math.PI/2), 3.0, 4.3, 0, "#8fe6ff", {extra:{transparent:true, opacity:0.62, roughness:0.1}});
    B(g, 1.2, 5.8, 1.2, -2.5, 4.6, -1.6, "#cfc8b9", {mat:stoneMat});
  })();

  /* ---- 2 ĐẢO BAY & CẦU ÁNH SÁNG ---- */
  function floatingIsland(cx, cy, cz, rx, rz, depth, topColor){
    const grp = new THREE.Group(); grp.position.set(cx, cy, cz);
    const top = P(grp, new THREE.CylinderGeometry(rx, rx * 0.94, 1.7, 24), 0, 0, 0, topColor, {extra:{roughness:0.88, bumpMap:TEX.stone, bumpScale:0.12}});
    top.scale.z = rz / rx;
    const rock = P(grp, new THREE.ConeGeometry(rx * 0.92, depth, 14), 0, -depth/2 - 0.75, 0, "#6e7787", {mat:mat("#6e7787", {map:TEX.cliff, bumpMap:TEX.cliff, bumpScale:0.25, roughness:0.9}), rx:Math.PI});
    rock.scale.z = rz / rx;
    P(grp, new THREE.OctahedronGeometry(1.9, 0), 0, -depth - 1.3, 0, "#7ae8ff", {extra:{emissive:0x36c7ff, emissiveIntensity:2.3, roughness:0.1}, cast:false});
    scene.add(grp);
    return grp;
  }

  const skyIslEast = floatingIsland(41, 14.5, -22, 13.5, 10.5, 14.5, "#55ab4c");
  const dorm = new THREE.Group(); dorm.position.set(0, 0.85, 0); dorm.rotation.y = -0.38; skyIslEast.add(dorm);
  B(dorm, 13, 7.6, 8.6, 0, 3.8, 0, "#fce7ed", {mat:plasterRoseMat});
  P(dorm, gableGeo(14.4, 4.7, 9.8), 0, 7.6, 0, "#c94a6f", {mat:roofRoseMat});
  for(let f = 0; f < 2; f++) for(let k = -2; k <= 2; k++) B(dorm, 1.2, 1.4, .2, k*2.4, 2.3 + f*3.2, 4.35, "#82ccff", {mat:windowMats[1], cast:false});
  B(dorm, 2.0, 2.9, .3, 0, 1.45, 4.4, "#6e4122", {mat:woodMat});
  const skyFall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 17.5), fallMat);
  skyFall.position.set(-7.5, -8.8, 5.5); skyFall.rotation.y = -0.6; skyIslEast.add(skyFall);
  tagRoot(skyIslEast, "tasks");
  label(scene, "Đảo Ký túc xá", "Việc hội", 41, 28, -22, "tasks");

  const skyIslWest = floatingIsland(-39, 11.5, 18, 11.8, 11.8, 13.5, "#55ab4c");
  // Cổ thụ Cầu Vồng thân xoắn + rễ bạnh
  for(let b = 0; b < 4; b++){
    const a = b * Math.PI/2;
    P(skyIslWest, new THREE.CylinderGeometry(0.45, 0.85, 5.2, 8), Math.cos(a)*1.0, 2.6, Math.sin(a)*1.0, "#6e4122", {mat:woodMat, rx:Math.sin(a)*.25, rz:-Math.cos(a)*.25});
  }
  P(skyIslWest, new THREE.CylinderGeometry(0.95, 1.75, 8.5, 10), 0, 4.5, 0, "#6e4122", {mat:woodMat});
  const RAINBOW = ["#ff9ec7","#ffc7e0","#ff7eb6","#ffd4a3","#c5a6ff","#9ad9ff","#a8f0c6"];
  const leafGeo = new THREE.IcosahedronGeometry(1, 2);
  for(let k = 0; k < 12; k++){
    const ang = (k/12) * Math.PI * 2, rad = k === 0 ? 0 : 3.8;
    const m = P(skyIslWest, leafGeo, Math.cos(ang)*rad, 9.2 + (k%3)*1.1, Math.sin(ang)*rad, RAINBOW[k % RAINBOW.length], {extra:{emissive:0xff99cc, emissiveIntensity:0.28, roughness:0.75}});
    const sc = k === 0 ? 4.4 : 2.8; m.scale.set(sc, sc * .8, sc);
  }
  label(scene, "Đảo Cổ thụ Cầu Vồng", "", -39, 26, 18);

  const bridgeMatPink = new THREE.MeshStandardMaterial({color:0xffb8e6, emissive:0xff6ec7, emissiveIntensity:1.5, transparent:true, opacity:0.78});
  const bridgeMatCyan = new THREE.MeshStandardMaterial({color:0x8be4ff, emissive:0x36c7ff, emissiveIntensity:1.5, transparent:true, opacity:0.78});
  const bW = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-17, 1.3, 10), new THREE.Vector3(-23.5, 6.2, 13), new THREE.Vector3(-30, 12.2, 15.5)]), 24, 0.85, 8, false), bridgeMatPink);
  bW.scale.set(1, 0.25, 1); scene.add(bW);
  const bE = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(16, 2.9, -10), new THREE.Vector3(23.5, 8.8, -13.5), new THREE.Vector3(31, 14.8, -17.5)]), 24, 0.85, 8, false), bridgeMatCyan);
  bE.scale.set(1, 0.25, 1); scene.add(bE);

  /* ---- 3 LOÀI CÂY RIÊNG BIỆT (Sồi phân nhánh, Thông đa tầng, Anh đào uốn cong) ---- */
  const seasonalLeaves = [];
  function buildOakTree(x, y, z, s){
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
    P(g, new THREE.CylinderGeometry(.42, .72, 2.8, 8), 0, 1.4, 0, "#6e4122", {mat:woodMat});
    for(const [bx, bz, rx, rz] of [[-0.6, 0.4, 0.45, 0.5], [0.65, -0.3, -0.4, -0.5], [0.1, -0.6, -0.5, 0.2]]){
      P(g, new THREE.CylinderGeometry(.18, .3, 2.2, 6), bx, 2.9, bz, "#6e4122", {mat:woodMat, rx, rz});
      const lf = P(g, leafGeo, bx*2.1, 4.1, bz*2.1, "#459e48", {extra:{roughness:0.86}});
      lf.scale.set(1.55, 1.15, 1.55); lf.userData.baseCol = "#459e48"; seasonalLeaves.push(lf);
    }
    const top = P(g, leafGeo, 0, 4.6, 0, "#55b850", {extra:{roughness:0.86}});
    top.scale.set(1.9, 1.35, 1.9); top.userData.baseCol = "#55b850"; seasonalLeaves.push(top);
  }
  function buildPineTree(x, y, z, s){
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
    P(g, new THREE.CylinderGeometry(.25, .45, 2.4, 7), 0, 1.2, 0, "#5c3419", {mat:woodMat});
    for(let t = 0; t < 4; t++){
      const c = P(g, new THREE.ConeGeometry(1.9 - t*.35, 2.0, 9), 0, 2.4 + t*1.15, 0, t % 2 ? "#2f7842" : "#3b8c4e", {ry:t * 0.4, extra:{roughness:0.88}});
      c.userData.baseCol = t % 2 ? "#2f7842" : "#3b8c4e"; seasonalLeaves.push(c);
    }
  }
  function buildBlossomTree(x, y, z, s){
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
    P(g, new THREE.CylinderGeometry(.26, .48, 2.6, 7), 0, 1.2, 0, "#5c3419", {mat:woodMat, rz:0.14});
    P(g, new THREE.CylinderGeometry(.16, .26, 2.0, 6), -.45, 2.7, .15, "#5c3419", {mat:woodMat, rz:0.45});
    for(const [lx, ly, lz, sc, c] of [[0, 3.8, 0, 1.7, "#ff9ec7"], [-0.9, 3.5, 0.4, 1.35, "#ffb7d5"], [0.85, 3.4, -0.3, 1.25, "#ff87b8"]]){
      const lf = P(g, leafGeo, lx, ly, lz, c, {extra:{roughness:0.78}});
      lf.scale.set(sc, sc*0.72, sc); lf.userData.baseCol = c; seasonalLeaves.push(lf);
    }
  }

  for(let i = 0; i < 36; i++){
    const ang = hash(i, 11) * Math.PI * 2, rad = 18.5 + hash(i, 17) * 20;
    const x = Math.cos(ang)*rad, z = Math.sin(ang)*rad, y = mainIslandHeight(x, z);
    if(y < 0.3 || y > 7.5 || (Math.abs(x) < 16 && z > -24 && z < 26) || (Math.abs(x) < 6 && z > 20)) continue;
    if(Math.hypot(x + 23, z + 3) < 6 || Math.hypot(x - 23, z + 2) < 6 || Math.hypot(x + 21, z - 21) < 6 || Math.hypot(x - 22, z - 16) < 6) continue;
    const sc = 0.85 + hash(x, z) * 0.4;
    if(y > 3.2 || z < -18) buildPineTree(x, y, z, sc);
    else if(i % 4 === 0) buildBlossomTree(x, y, z, sc);
    else buildOakTree(x, y, z, sc);
  }

  /* ---- Bến cảng, Thuyền buồm, Khinh khí cầu & Chim biển GLB ---- */
  const pier = new THREE.Group(); scene.add(pier);
  B(pier, 4.4, .45, 14, 0, -0.8, 38, "#8c5b32", {mat:woodMat});
  B(pier, 16, .45, 3.6, 0, -0.8, 44, "#8c5b32", {mat:woodMat});
  for(let i = 0; i < 4; i++) for(const s of [-1.8, 1.8]) B(pier, .45, 3, .45, s, -2.0, 33 + i*3.2, "#5c3419", {mat:woodMat});

  const boats = [];
  function boat(x, z, sail){
    const g = new THREE.Group(); g.position.set(x, -1.9, z); scene.add(g);
    B(g, 2.7, 1.1, 6.2, 0, 0, 0, "#7d4b28", {mat:woodMat});
    P(g, new THREE.ConeGeometry(1.5, 2.4, 4), 0, .1, 3.9, "#7d4b28", {mat:woodMat, rx:Math.PI/2, ry:Math.PI/4});
    B(g, .26, 6.4, .26, 0, 3.7, 0, "#542e15", {mat:woodMat});
    P(g, gableGeo(3.8, 4.4, .16), 0, 1.7, .3, sail, {ry:Math.PI/2});
    g.userData.bob = Math.random() * 6; boats.push(g);
  }
  boat(-12, 48, "#d7263d"); boat(14, 47, "#2f6fdf"); boat(28, 36, "#f2b830");

  const airship = new THREE.Group(); scene.add(airship);
  const hull = P(airship, new THREE.SphereGeometry(4.2, 18, 14), 0, 3.8, 0, "#c92a3d", {extra:{roughness:0.45, metalness:0.1}});
  hull.scale.set(1.0, 0.9, 1.85);
  P(airship, new THREE.TorusGeometry(3.85, .22, 10, 28), 0, 3.8, 0, "#f5bd3d", {mat:goldMat, ry:Math.PI/2});
  B(airship, 2.8, 1.6, 5.2, 0, -.2, 0, "#6b3e20", {mat:woodMat});
  const prop = B(airship, 3.2, .32, .25, 0, -.2, -3.1, "#f5bd3d", {mat:goldMat});
  const shipGlow = new THREE.PointLight(0xff9a3c, 18, 22); airship.add(shipGlow); shipGlow.position.set(0, .5, 0);

  const mixers = [], birds = [];
  [["Parrot.glb", 0.045, 22, 28, 0.35], ["Stork.glb", 0.055, 29, 36, -0.25]].forEach(([fn, sc, rad, alt, spd], idx) => {
    loadGLB(`https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/${fn}`, gltf => {
      const m = gltf.scene; m.scale.setScalar(sc); scene.add(m);
      const mix = new THREE.AnimationMixer(m);
      if(gltf.animations[0]) mix.clipAction(gltf.animations[0]).play();
      mixers.push(mix);
      birds.push({m, rad, alt, spd, phase:idx * 3.1});
    });
  });

  /* ---- NGŨ HÀNH LONG HỘ PHÁP (HỎA · THỦY · MỘC · KIM · THỔ) ---- */
  function dragonScaleTexture(cMain, cMid, cDark, cRim){
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
    g.fillStyle = cDark; g.fillRect(0, 0, 128, 128);
    for(let row = 0; row < 8; row++){
      const y = row * 16, off = (row % 2) * 12;
      for(let col = -1; col < 7; col++){
        const x = col * 24 + off;
        const gr = g.createRadialGradient(x + 12, y + 7, 1, x + 12, y + 8, 13);
        gr.addColorStop(0, cMain); gr.addColorStop(0.65, cMid); gr.addColorStop(1, cDark);
        g.fillStyle = gr;
        g.beginPath(); g.arc(x + 12, y + 8, 11, 0, Math.PI, false); g.lineTo(x + 12, y - 2); g.closePath(); g.fill();
        g.strokeStyle = cRim; g.lineWidth = 1; g.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function taperedTube(points, rFn, tubularSegs = 14, radialSegs = 8){
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
    const pos = geo.attributes.position, ring = radialSegs + 1;
    for(let i = 0; i <= tubularSegs; i++){
      const u = i / tubularSegs, center = curve.getPointAt(u), r = Math.max(0.025, rFn(u));
      for(let j = 0; j < ring; j++){
        const idx = i * ring + j;
        pos.setXYZ(idx, center.x + (pos.getX(idx) - center.x) * r, center.y + (pos.getY(idx) - center.y) * r, center.z + (pos.getZ(idx) - center.z) * r);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }
  function flameGeo(rMax, len){
    const pts = [[0.06, 0], [rMax*0.48, len*0.14], [rMax*0.95, len*0.38], [rMax, len*0.58], [rMax*0.55, len*0.8], [0.02, len]];
    const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 10);
    g.rotateX(Math.PI/2);
    return g;
  }

  const DRAGONS_SPEC = [
    {
      id:"fire", name:"Hỏa Long", elem:"Hỏa Hành", roarMsg:"Hỏa Long gầm vang rực lửa!",
      scales:["#ef4151","#c41e32","#5c0912","rgba(255,195,90,0.25)"], main:"#d92638", ridge:"#690e1a", belly:"#f3c25b", horn:"#2b1b16", tip:"#f2dfba",
      wing:"#e83b28", wingEm:0x9e1b04, eye:0xffb800, breath:["#ff5514","#ff9e24","#fff4b0"], lightCol:0xff7a2a,
      hornStyle:"sweep", ridgeStyle:"spike", tailTip:"flameSpear", scale:1.36, metal:0.35, rough:0.34,
      orbit:{cx:0, cz:-10, rx:35, rz:18, alt:43, ampY:4.2, spd:0.24, fig8:true, phase:0}
    },
    {
      id:"water", name:"Thủy Long", elem:"Thủy Hành", roarMsg:"Thủy Long gầm vang sóng biếc!",
      scales:["#4fd6ff","#1478c9","#07325c","rgba(180,245,255,0.28)"], main:"#1b8be0", ridge:"#0b467a", belly:"#c8f1ff", horn:"#7de6ff", tip:"#e8fbff",
      wing:"#29a8f2", wingEm:0x0a5ea8, eye:0x7affff, breath:["#169cff","#6be5ff","#ffffff"], lightCol:0x36c7ff,
      hornStyle:"wave", ridgeStyle:"fin", tailTip:"caudalFin", scale:1.22, metal:0.28, rough:0.24,
      orbit:{cx:0, cz:16, rx:36, rz:23, alt:19, ampY:2.5, spd:-0.21, fig8:false, phase:1.3}
    },
    {
      id:"wood", name:"Mộc Long", elem:"Mộc Hành", roarMsg:"Mộc Long gầm vang bão lá!",
      scales:["#5ee382","#238f48","#0d421f","rgba(215,255,160,0.25)"], main:"#2ea855", ridge:"#16592b", belly:"#d4ed93", horn:"#5c3b22", tip:"#e4f7c8",
      wing:"#4bc768", wingEm:0x1b7a38, eye:0xaaff55, breath:["#2fd46a","#a6ff96","#f4fff0"], lightCol:0x4be37a,
      hornStyle:"antler", ridgeStyle:"leaf", tailTip:"leafSpade", scale:1.18, metal:0.15, rough:0.42,
      orbit:{cx:-16, cz:6, rx:27, rz:22, alt:27, ampY:3.1, spd:0.20, fig8:false, phase:2.6}
    },
    {
      id:"metal", name:"Kim Long", elem:"Kim Hành", roarMsg:"Kim Long gầm vang hào quang!",
      scales:["#ffe67a","#d6a52b","#6e4f09","rgba(255,255,235,0.38)"], main:"#ecc344", ridge:"#8a6612", belly:"#f5f7fc", horn:"#d8e1ed", tip:"#ffffff",
      wing:"#f5cf58", wingEm:0xa67408, eye:0xfff2a6, breath:["#ffbe2e","#fff199","#ffffff"], lightCol:0xffd75e,
      hornStyle:"blade", ridgeStyle:"blade", tailTip:"halberd", scale:1.25, metal:0.84, rough:0.18,
      orbit:{cx:16, cz:-12, rx:28, rz:22, alt:36, ampY:3.5, spd:0.23, fig8:false, phase:4.0}
    },
    {
      id:"earth", name:"Thổ Long", elem:"Thổ Hành", roarMsg:"Thổ Long gầm vang địa chấn!",
      scales:["#c48647","#8a5328","#3b200d","rgba(255,205,120,0.22)"], main:"#9e6334", ridge:"#4d311f", belly:"#e6b467", horn:"#3b2d26", tip:"#f2d69b",
      wing:"#b56d31", wingEm:0x6e3509, eye:0xffa229, breath:["#d9731e","#f5b841","#ffe8b3"], lightCol:0xf29f3d,
      hornStyle:"bull", ridgeStyle:"boulder", tailTip:"mace", scale:1.30, metal:0.25, rough:0.55,
      orbit:{cx:0, cz:-2, rx:42, rz:31, alt:30, ampY:2.7, spd:-0.17, fig8:false, phase:5.1}
    },
  ];

  const dragonRoarLight = new THREE.PointLight(0xff7a2a, 0, 42);
  const roarLightPos = new THREE.Vector3();
  scene.add(dragonRoarLight);

  function buildElementDragon(cfg){
    const tex = dragonScaleTexture(...cfg.scales);
    const scaleMat = new THREE.MeshStandardMaterial({color:cfg.main, map:tex, bumpMap:tex, bumpScale:0.11, roughness:cfg.rough, metalness:cfg.metal, emissive:cfg.wingEm, emissiveIntensity:0.18});
    const ridgeMat = new THREE.MeshStandardMaterial({color:cfg.ridge, roughness:0.42, metalness:Math.max(0.25, cfg.metal)});
    const bellyMat = new THREE.MeshStandardMaterial({color:cfg.belly, roughness:0.4, metalness:Math.max(0.2, cfg.metal * 0.6)});
    const hornMat = new THREE.MeshStandardMaterial({color:cfg.horn, roughness:0.28, metalness:cfg.hornStyle === "blade" ? 0.85 : 0.4});
    const tipMat = new THREE.MeshStandardMaterial({color:cfg.tip, roughness:0.28, metalness:0.22});
    const wingMemMat = new THREE.MeshStandardMaterial({color:cfg.wing, emissive:cfg.wingEm, emissiveIntensity:0.42, roughness:0.36, metalness:0.12, transparent:true, opacity:0.88, side:THREE.DoubleSide});
    const eyeMat = new THREE.MeshStandardMaterial({color:cfg.eye, emissive:cfg.eye, emissiveIntensity:3.4, roughness:0.1});

    const root = new THREE.Group(); scene.add(root);
    const torso = new THREE.Group(); root.add(torso);

    P(torso, taperedTube([
      new THREE.Vector3(0, -0.15, -2.8),
      new THREE.Vector3(0, -0.05, -1.2),
      new THREE.Vector3(0, 0.2, 0.8),
      new THREE.Vector3(0, 0.32, 2.3),
    ], u => 0.72 + Math.sin(u * Math.PI * 0.92) * 0.68 + (u > 0.5 ? (u - 0.5) * 0.35 : 0), 14, 9), 0, 0, 0, cfg.main, {mat:scaleMat});

    for(let i = 0; i < 8; i++){
      const z = -2.2 + i * 0.62, sc = 0.66 + Math.sin((i / 7) * Math.PI) * 0.48;
      const scute = P(torso, new THREE.SphereGeometry(1, 10, 6, 0, Math.PI*2, Math.PI*0.42, Math.PI*0.52), 0, -0.15 + i * 0.04, z, cfg.belly, {mat:bellyMat});
      scute.scale.set(sc * 0.92, sc * 0.82, 0.44);
      scute.rotation.x = 0.2;
    }

    // Sống lưng đặc trưng từng hành
    for(let i = 0; i < 6; i++){
      const z = -2.0 + i * 0.78, h = 0.72 + Math.sin((i / 5) * Math.PI) * 0.52, y = 0.92 + i * 0.06;
      if(cfg.ridgeStyle === "fin") B(torso, 0.1, h * 1.15, 0.55, 0, y, z, cfg.wing, {mat:wingMemMat, rx:-0.42});
      else if(cfg.ridgeStyle === "leaf") P(torso, new THREE.ConeGeometry(0.32, h * 1.05, 4), 0, y, z, cfg.wing, {mat:wingMemMat, rx:-0.65}).scale.set(0.35, 1, 1.35);
      else if(cfg.ridgeStyle === "blade") B(torso, 0.1, h * 1.25, 0.36, 0, y, z, cfg.horn, {mat:hornMat, rx:-0.62});
      else if(cfg.ridgeStyle === "boulder") B(torso, 0.45, h * 0.78, 0.52, 0, y - 0.1, z, cfg.ridge, {mat:ridgeMat, rx:-0.25});
      else P(torso, new THREE.ConeGeometry(0.24, h, 5), 0, y, z, cfg.ridge, {mat:ridgeMat, rx:-0.58});
    }

    const neck = new THREE.Group(); neck.position.set(0, 0.32, 2.15); torso.add(neck);
    P(neck, taperedTube([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.55, 1.05),
      new THREE.Vector3(0, 1.15, 2.05),
      new THREE.Vector3(0, 1.38, 3.05),
    ], u => 0.95 - u * 0.36, 12, 8), 0, 0, 0, cfg.main, {mat:scaleMat});
    for(let i = 0; i < 4; i++){
      const f = i / 3;
      if(cfg.ridgeStyle === "fin") B(neck, 0.08, 0.82, 0.42, 0, 0.55 + f * 1.05, 0.55 + f * 2.1, cfg.wing, {mat:wingMemMat, rx:-0.38});
      else P(neck, new THREE.ConeGeometry(0.18, 0.72, 5), 0, 0.55 + f * 1.05, 0.55 + f * 2.1, cfg.ridge, {mat:ridgeMat, rx:-0.45});
      P(neck, new THREE.SphereGeometry(0.45 - f * 0.1, 8, 5), 0, 0.1 + f * 0.9, 0.45 + f * 2.2, cfg.belly, {mat:bellyMat}).scale.set(0.95, 0.45, 0.7);
    }

    const head = new THREE.Group(); head.position.set(0, 1.42, 3.1); neck.add(head);
    P(head, new THREE.SphereGeometry(0.86, 12, 10), 0, 0.12, 0.18, cfg.main, {mat:scaleMat}).scale.set(0.96, 0.82, 1.15);
    P(head, new THREE.CylinderGeometry(0.32, 0.66, 1.85, 8), 0, 0.04, 1.25, cfg.main, {mat:scaleMat, rx:Math.PI/2}).scale.set(1.05, 1.0, 0.72);
    P(head, new THREE.ConeGeometry(0.16, 0.45, 5), 0, 0.35, 1.92, cfg.horn, {mat:hornMat, rx:0.38});

    for(const s of [-1, 1]){
      B(head, 0.24, 0.2, 0.88, s * 0.52, 0.42, 0.58, cfg.ridge, {mat:ridgeMat, ry:s * -0.22, rz:s * 0.35});
      P(head, new THREE.SphereGeometry(0.16, 8, 8), s * 0.52, 0.24, 0.66, cfg.tip, {mat:eyeMat, cast:false}).scale.set(0.65, 0.75, 1.25);

      // Sừng đặc trưng từng hành
      if(cfg.hornStyle === "antler"){
        P(head, taperedTube([new THREE.Vector3(s*0.42, 0.5, -0.05), new THREE.Vector3(s*0.85, 1.25, -0.55), new THREE.Vector3(s*1.25, 1.85, -1.35)], u => 0.2*(1-u*0.8), 10, 6), 0, 0, 0, cfg.horn, {mat:hornMat});
        P(head, taperedTube([new THREE.Vector3(s*0.75, 1.05, -0.38), new THREE.Vector3(s*1.25, 1.55, 0.15)], u => 0.14*(1-u*0.8), 6, 5), 0, 0, 0, cfg.horn, {mat:hornMat});
        P(head, taperedTube([new THREE.Vector3(s*1.02, 1.48, -0.9), new THREE.Vector3(s*1.55, 1.75, -0.55)], u => 0.11*(1-u*0.8), 6, 5), 0, 0, 0, cfg.horn, {mat:hornMat});
      } else if(cfg.hornStyle === "bull"){
        P(head, taperedTube([new THREE.Vector3(s*0.48, 0.44, 0.05), new THREE.Vector3(s*1.32, 0.75, 0.25), new THREE.Vector3(s*1.05, 0.95, 1.2)], u => 0.3*(1-u*0.82), 10, 6), 0, 0, 0, cfg.horn, {mat:hornMat});
      } else if(cfg.hornStyle === "blade"){
        B(head, 0.12, 0.32, 2.2, s*0.58, 0.85, -0.78, cfg.horn, {mat:hornMat, rx:0.32, ry:s*-0.2});
      } else if(cfg.hornStyle === "wave"){
        P(head, taperedTube([new THREE.Vector3(s*0.42, 0.48, -0.05), new THREE.Vector3(s*0.95, 0.95, -0.85), new THREE.Vector3(s*0.72, 1.38, -1.85)], u => 0.2*(1-u*0.85), 10, 6), 0, 0, 0, cfg.horn, {mat:hornMat});
        B(head, 0.08, 0.48, 0.95, s*0.76, 0.1, -0.45, cfg.wing, {mat:wingMemMat, ry:s*-0.25}); // Vây má Thủy Long
      } else {
        P(head, taperedTube([new THREE.Vector3(s*0.42, 0.48, -0.05), new THREE.Vector3(s*0.82, 1.05, -0.95), new THREE.Vector3(s*1.18, 1.48, -2.05)], u => 0.24*(1-u*0.86), 10, 6), 0, 0, 0, cfg.horn, {mat:hornMat});
      }
      if(cfg.hornStyle !== "wave") P(head, taperedTube([new THREE.Vector3(s*0.68, 0.05, -0.05), new THREE.Vector3(s*1.12, 0.16, -0.82)], u => 0.15*(1-u*0.82), 6, 5), 0, 0, 0, cfg.horn, {mat:hornMat});
      P(head, new THREE.ConeGeometry(0.06, 0.24, 5), s * 0.24, -0.14, 1.72, cfg.tip, {mat:tipMat, rx:Math.PI});
    }

    const jaw = new THREE.Group(); jaw.position.set(0, -0.2, 0.35); head.add(jaw);
    P(jaw, new THREE.CylinderGeometry(0.24, 0.52, 1.55, 8), 0, -0.06, 0.72, cfg.main, {mat:scaleMat, rx:Math.PI/2}).scale.set(1.0, 1.0, 0.55);
    for(const s of [-1, 1]) P(jaw, new THREE.ConeGeometry(0.05, 0.2, 5), s * 0.2, 0.1, 1.22, cfg.tip, {mat:tipMat});

    const fireGroup = new THREE.Group(); fireGroup.position.set(0, -0.12, 1.92); head.add(fireGroup);
    const fireOuter = P(fireGroup, flameGeo(1.02, 5.0), 0, 0, 0, cfg.breath[0], {extra:{emissive:new THREE.Color(cfg.breath[0]), emissiveIntensity:2.3, transparent:true, opacity:0.65}, cast:false});
    const fireMid = P(fireGroup, flameGeo(0.66, 3.85), 0, 0, 0, cfg.breath[1], {extra:{emissive:new THREE.Color(cfg.breath[1]), emissiveIntensity:2.8, transparent:true, opacity:0.84}, cast:false});
    const fireCore = P(fireGroup, flameGeo(0.35, 2.6), 0, 0, 0, cfg.breath[2], {extra:{emissive:new THREE.Color(cfg.breath[2]), emissiveIntensity:3.4, transparent:true, opacity:0.95}, cast:false});

    for(const s of [-1, 1]){
      P(torso, taperedTube([new THREE.Vector3(s*0.85, -0.35, 1.5), new THREE.Vector3(s*1.15, -1.05, 1.05), new THREE.Vector3(s*0.92, -1.35, 0.4)], u => 0.34 - u * 0.15, 8, 6), 0, 0, 0, cfg.main, {mat:scaleMat});
      P(torso, taperedTube([new THREE.Vector3(s*0.82, -0.35, -1.65), new THREE.Vector3(s*1.18, -1.1, -2.15), new THREE.Vector3(s*0.95, -1.55, -2.95)], u => 0.44 - u * 0.24, 8, 6), 0, 0, 0, cfg.main, {mat:scaleMat});
      for(const c of [-0.14, 0, 0.14]){
        P(torso, new THREE.ConeGeometry(0.06, 0.34, 5), s * 0.92 + c, -1.45, 0.22, cfg.tip, {mat:tipMat, rx:-1.2});
        P(torso, new THREE.ConeGeometry(0.07, 0.38, 5), s * 0.95 + c, -1.62, -3.15, cfg.tip, {mat:tipMat, rx:-1.3});
      }
    }

    const wingJoints = [];
    for(const s of [-1, 1]){
      const innerW = new THREE.Group(); innerW.position.set(s * 0.92, 0.72, 1.35); torso.add(innerW);
      P(innerW, taperedTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s*1.8, 0.28, 0.3), new THREE.Vector3(s*3.5, 0.35, 0.45)], u => 0.34 - u * 0.12, 8, 6), 0, 0, 0, cfg.ridge, {mat:ridgeMat});
      P(innerW, taperedTube([new THREE.Vector3(s*3.5, 0.35, 0.45), new THREE.Vector3(s*2.8, 0.0, -3.1)], u => 0.16*(1-u*0.6), 6, 5), 0, 0, 0, cfg.ridge, {mat:ridgeMat});

      const inSh = new THREE.Shape();
      inSh.moveTo(0, 0); inSh.lineTo(s*3.5, 0.45); inSh.lineTo(s*2.8, -3.1); inSh.quadraticCurveTo(s*1.3, -2.0, -s*0.12, -3.15); inSh.closePath();
      const inMem = new THREE.ShapeGeometry(inSh, 8); inMem.rotateX(Math.PI/2);
      P(innerW, inMem, 0, 0.12, 0, cfg.wing, {mat:wingMemMat, cast:false});

      const outerW = new THREE.Group(); outerW.position.set(s * 3.5, 0.35, 0.45); innerW.add(outerW);
      P(outerW, new THREE.ConeGeometry(0.14, 0.52, 5), s * 0.08, 0.28, 0.35, cfg.tip, {mat:tipMat, rx:0.65, rz:s * -0.25});
      P(outerW, taperedTube([new THREE.Vector3(0,0,0), new THREE.Vector3(s*2.3, 0.38, 0.55), new THREE.Vector3(s*5.2, 0.18, -0.55), new THREE.Vector3(s*7.4, -0.18, -1.85)], u => 0.24*(1-u*0.78), 10, 6), 0, 0, 0, cfg.ridge, {mat:ridgeMat});
      for(const [fx, fy, fz] of [[6.0, -0.22, -3.35], [3.9, -0.26, -4.0], [-0.7, -0.35, -3.55]]){
        P(outerW, taperedTube([new THREE.Vector3(s*0.2, 0, 0), new THREE.Vector3(s*fx*0.55, fy*0.4, fz*0.45), new THREE.Vector3(s*fx, fy, fz)], u => 0.15*(1-u*0.72), 8, 5), 0, 0, 0, cfg.ridge, {mat:ridgeMat});
      }
      const outSh = new THREE.Shape();
      outSh.moveTo(0, 0); outSh.quadraticCurveTo(s*2.3, 0.58, s*5.2, -0.55); outSh.lineTo(s*7.4, -1.85);
      outSh.quadraticCurveTo(s*6.2, -2.05, s*6.0, -3.35); outSh.quadraticCurveTo(s*4.7, -2.95, s*3.9, -4.0); outSh.quadraticCurveTo(s*1.7, -2.85, -s*0.7, -3.55); outSh.closePath();
      const outMem = new THREE.ShapeGeometry(outSh, 10); outMem.rotateX(Math.PI/2);
      P(outerW, outMem, 0, -0.05, 0, cfg.wing, {mat:wingMemMat, cast:false});
      wingJoints.push({s, innerW, outerW});
    }

    const tailSegs = [];
    let tailParent = torso;
    for(let i = 0; i < 6; i++){
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? -0.15 : 0, i === 0 ? -2.65 : -1.25);
      tailParent.add(seg);
      const r0 = 0.64 - i * 0.09, r1 = Math.max(0.11, r0 - 0.09);
      P(seg, new THREE.CylinderGeometry(r1, r0, 1.38, 8), 0, 0, -0.64, cfg.main, {mat:scaleMat, rx:Math.PI/2});
      if(i < 5){
        if(cfg.ridgeStyle === "fin") B(seg, 0.08, 0.45, 0.6, 0, r0*0.95, -0.55, cfg.wing, {mat:wingMemMat, rx:-0.35});
        else P(seg, new THREE.ConeGeometry(0.13 - i*0.015, 0.42 - i*0.04, 5), 0, r0*0.95, -0.55, cfg.ridge, {mat:ridgeMat, rx:-0.65});
      } else {
        if(cfg.tailTip === "caudalFin"){
          const fSh = new THREE.Shape(); fSh.moveTo(0,0); fSh.quadraticCurveTo(1.2, 0.2, 1.35, -1.6); fSh.lineTo(0, -0.85); fSh.lineTo(-1.35, -1.6); fSh.quadraticCurveTo(-1.2, 0.2, 0, 0);
          const fGeo = new THREE.ShapeGeometry(fSh, 8); fGeo.rotateX(Math.PI/2);
          P(seg, fGeo, 0, 0, -0.9, cfg.wing, {mat:wingMemMat, cast:false});
          P(seg, new THREE.SphereGeometry(0.3, 8, 8), 0, 0.06, -1.9, cfg.breath[1], {extra:{emissive:cfg.lightCol, emissiveIntensity:2.2}, cast:false});
        } else if(cfg.tailTip === "halberd"){
          const hGeo = new THREE.ConeGeometry(0.68, 1.55, 4); hGeo.rotateY(Math.PI/4); hGeo.scale(1.4, 1, 0.22); hGeo.rotateX(-Math.PI/2);
          P(seg, hGeo, 0, 0, -1.45, cfg.horn, {mat:hornMat});
          B(seg, 1.5, 0.16, 0.35, 0, 0, -1.15, cfg.belly, {mat:bellyMat});
        } else if(cfg.tailTip === "mace"){
          P(seg, new THREE.DodecahedronGeometry(0.55, 0), 0, 0, -1.45, cfg.ridge, {mat:ridgeMat});
          P(seg, new THREE.OctahedronGeometry(0.36, 0), 0, 0, -2.0, cfg.breath[1], {extra:{emissive:cfg.lightCol, emissiveIntensity:2.4}, cast:false});
        } else {
          const spGeo = new THREE.ConeGeometry(0.55, 1.45, 4); spGeo.rotateY(Math.PI/4); spGeo.scale(1.25, 1, 0.28); spGeo.rotateX(-Math.PI/2);
          P(seg, spGeo, 0, 0, -1.45, cfg.belly, {mat:bellyMat});
          P(seg, new THREE.SphereGeometry(0.35, 8, 8), 0, 0.08, -2.05, cfg.breath[0], {extra:{emissive:cfg.lightCol, emissiveIntensity:2.5}, cast:false});
        }
      }
      tailSegs.push(seg); tailParent = seg;
    }

    root.scale.setScalar(cfg.scale);
    tagRoot(root, "dragon:" + cfg.id);
    return {cfg, root, neck, head, jaw, wingJoints, tailSegs, fireGroup, fireOuter, fireMid, fireCore, roarBoost:0};
  }

  const dragons = DRAGONS_SPEC.map(buildElementDragon);
  const dragonsMap = Object.fromEntries(dragons.map(d => [d.cfg.id, d]));
  return worldDragonToggle({B, H, NAMES, P, W, airship, astroRing1, astroRing2, astrolabe, banner, bannerMat, beaconArm, birds, bloomPass, board, boats, camera, clickables, codeAsync, col, composer, controls, ctx, dragonRoarLight, dragons, dragonsMap, esc, fallTex, flag, flagMat, gableGeo, goldMat, grassUniforms, guild, hash, hemi, host, hoverTip, ibase, ikind, labelR, lacrima, lacrimaMat, lanterns, live, mainIsland, mainIslandHeight, mixers, papers, prop, rank, renderer, roarLightPos, sBoard, sPapers, scene, seasonalLeaves, sideFlags, sign, signMat, sky, skyIslEast, skyIslWest, spray, starMat, sun, sunVec, tagRoot, toast, toggleTo, waitingSet, water, windmillBlades, windowMats, woodMat});
}

// Nút Rồng + dựng nhân vật (person)
function worldDragonToggle(K){
  const {B, P, dragonRoarLight, dragons, gableGeo, live, scene, tagRoot} = K;
  // Nút "Rồng" trên thanh công cụ (07/12): ẩn cả 5 rồng và ánh lửa; ẩn thì không bấm trúng, không tính chuyển động.
  live.dragonsOn = true;
  function setDragons(v){
    live.dragonsOn = !!v;
    for(const d of dragons) d.root.visible = live.dragonsOn;
    if(!live.dragonsOn) dragonRoarLight.intensity = 0;
  }

  /* ---- 4 Nhân vật & Vòng tròn Ma thuật ---- */
  const magicTex = magicCircleTexture();
  const chars = {};
  function person(key, cfg){
    const g = new THREE.Group();
    const skin = "#f8d4af";
    const legs = [-.34, .34].map(sx => {
      const l = new THREE.Group(); l.position.set(sx, 1.35, 0); g.add(l);
      P(l, new THREE.CylinderGeometry(.28, .25, 1.35, 10), 0, -.67, 0, cfg.pants);
      return l;
    });
    P(g, new THREE.CylinderGeometry(.68, .84, 1.55, 12), 0, 2.15, 0, cfg.shirt);
    B(g, 1.55, .26, .92, 0, 1.55, 0, cfg.belt || "#5a3418");
    const arms = [-1, 1].map(s => {
      const a = new THREE.Group(); a.position.set(s * .95, 2.8, 0); g.add(a);
      P(a, new THREE.CylinderGeometry(.22, .2, 1.3, 10), 0, -.65, 0, cfg.shirt);
      P(a, new THREE.SphereGeometry(.24, 10, 10), 0, -1.35, 0, skin);
      return a;
    });

    const hd = new THREE.Group(); hd.position.set(0, 3.05, 0); g.add(hd);
    const faceMat = new THREE.MeshStandardMaterial({map:animeFaceTexture(cfg.eye || "#2b3248"), roughness:0.65});
    const headBase = P(hd, new THREE.SphereGeometry(.82, 16, 14), 0, .72, 0, skin);
    headBase.scale.set(1.04, 0.96, 0.96);
    const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.9), faceMat);
    facePlane.position.set(0, .68, .79); hd.add(facePlane);

    const hairCap = P(hd, new THREE.SphereGeometry(.86, 14, 12, 0, Math.PI*2, 0, Math.PI*.62), 0, .76, -.03, cfg.hair);
    hairCap.rotation.x = -0.18;
    for(let s = -2; s <= 2; s++) P(hd, new THREE.ConeGeometry(.24, .65, 6), s * .3, 1.25, .45 - Math.abs(s)*.12, cfg.hair, {rx:.55, rz:s * -.22});
    cfg.hat?.(hd);
    if(cfg.cape) P(g, gableGeo(1.7, 2.7, .14), 0, .4, -.55, cfg.cape, {rx:-.15});

    const mColor = cfg.magic || "#ff6a2b";
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 3.9), new THREE.MeshBasicMaterial({map:magicTex, color:new THREE.Color(mColor).multiplyScalar(1.8), transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide}));
    ring.rotation.x = -Math.PI/2; ring.position.y = .12; ring.visible = false; g.add(ring);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshBasicMaterial({map:magicTex, color:new THREE.Color(mColor).multiplyScalar(2.1), transparent:true, opacity:.85, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide}));
    halo.rotation.x = -Math.PI/2; halo.position.y = 1.65; halo.visible = false; g.add(halo);

    const prop = cfg.prop?.(g);
    g.userData = {key, legs, arms, ring, halo, prop, home:cfg.home.slice(), target:cfg.home.slice(), wander:cfg.wander, phase:Math.random() * 6, baseY:cfg.baseY};
    g.position.set(cfg.home[0], cfg.baseY, cfg.home[1]);
    scene.add(g);
    tagRoot(g, key === "user" ? "decrees" : "member:" + key);

    const div = document.createElement("div"); div.className = "lbl char"; div.dataset.action = key === "user" ? "decrees" : "member:" + key;
    div.innerHTML = `<span class="bubble" style="display:none">…</span><span class="tag">${cfg.label}</span>`;
    const lo = new CSS2DObject(div); lo.position.set(0, 5.4, 0); g.add(lo); g.userData.div = div;
    g.userData.name = cfg.label;   // nhóm Công ty: nhãn chỉ hiện khi đang làm (xem vòng vẽ)
    chars[key] = g;
    return g;
  }
  return worldCrew({...K, chars, person, setDragons});
}

// 4 nhân vật chính, nhân vật phiên Claude (nhóm Công ty)
function worldCrew(K){
  const {B, P, chars, clickables, ctx, goldMat, mainIslandHeight, person, scene} = K;
  person("user", {
    label:"Hội trưởng Vinh", shirt:"#1d2b53", pants:"#241c15", hair:"#261912", cape:"#d7263d", magic:"#f5b83d", eye:"#1b2336", home:[0, 6], baseY:0.72, wander:0,
    hat: hd => { P(hd, new THREE.CylinderGeometry(.55, .62, .35, 10), 0, 1.56, 0, "#f5c447", {mat:goldMat}); for(let i = 0; i < 5; i++){ const a = (i/5)*Math.PI*2; P(hd, new THREE.ConeGeometry(.14, .45, 5), Math.cos(a)*.46, 1.85, Math.sin(a)*.46, "#f5c447", {mat:goldMat}); } },
    prop: g => P(g, new THREE.SphereGeometry(.42, 14, 14), 1.3, 2.7, .8, "#56d6ff", {extra:{emissive:0x2bc4ff, emissiveIntensity:2.0, roughness:0.1}}),
  });
  person("claude", {
    label:"Claude", shirt:"#e36d3d", pants:"#5c371e", hair:"#6e4124", cape:"#c94a1f", magic:"#ff8a3d", eye:"#5a2d14", home:[-4.8, 10], baseY:0.7, wander:6,
    hat: hd => { P(hd, new THREE.CylinderGeometry(1.15, 1.25, .14, 16), 0, 1.38, -.05, "#a63d17", {rx:-.12}); P(hd, new THREE.ConeGeometry(.75, 1.65, 12), 0, 2.15, -.15, "#e36d3d", {rx:-.22}); },
    prop: g => { const bk = B(g, .9, .14, .65, 1.2, 2.5, .9, "#fff3cf", {extra:{emissive:0xffa040, emissiveIntensity:1.5}}); bk.rotation.set(.4, -.3, 0); return bk; },
  });
  person("codex", {
    label:"Codex", shirt:"#383e54", pants:"#20232e", hair:"#9fb0c7", magic:"#4ad4ff", eye:"#1d688a", home:[4.8, 12.5], baseY:0.7, wander:6,
    hat: hd => { const visor = B(hd, 1.25, .26, .12, 0, .74, .84, "#6be4ff", {extra:{emissive:0x42d6ff, emissiveIntensity:2.2, transparent:true, opacity:.85}, cast:false}); visor.position.x = .22; },
    prop: g => B(g, .7, .9, .08, -1.25, 2.7, .7, "#7be8ff", {extra:{emissive:0x42d6ff, emissiveIntensity:2.2, transparent:true, opacity:.85}, cast:false}),
  });
  person("gemini", {
    label:"Gemini", shirt:"#3b78e8", pants:"#213a73", hair:"#f5e1a4", cape:"#8fc9ff", magic:"#68a0ff", eye:"#1e4d9e", home:[0, 14], baseY:0.7, wander:6,
    prop: g => { const grp = new THREE.Group(); grp.position.set(0, 3.3, 0); g.add(grp); for(const s of [-1, 1]) P(grp, new THREE.OctahedronGeometry(.32, 0), s*1.35, 0, .2, "#ffe575", {extra:{emissive:0xffb82e, emissiveIntensity:2.5}}); return grp; },
  });

  /* ---- Nhóm Công ty: mỗi phiên Claude trên máy là một nhân vật Claude nhỏ quanh quảng trường ---- */
  const SESS_COLS = ["#e36d3d", "#d9822b", "#c2563a", "#e0a03d", "#b8442c", "#f08a5d", "#cf6f2e", "#a94a2a"];
  const SESS_ST = {dang_lam:"⚙ đang làm", cho_duyet:"⏳ chờ Hội trưởng", xong:"✓ vừa xong", loi:"⚠ lỗi", ranh:""};
  const sessChars = {};
  function syncSessions(list){
    const keep = new Set(list.map(s => s.id));
    for(const [id, g] of Object.entries(sessChars)) if(!keep.has(id)){
      scene.remove(g); delete chars["s:" + id]; delete sessChars[id];
      const i = clickables.indexOf(g); if(i >= 0) clickables.splice(i, 1);
    }
    list.forEach((s, i) => {
      const n = list.length, a = Math.PI * (0.15 + 0.7 * (n > 1 ? i / (n - 1) : 0.5));   // vòng cung phía trước quảng trường
      const x = Math.cos(a) * 11.5, z = 7 + Math.sin(a) * 9.5;
      let g = sessChars[s.id];
      if(!g){
        let h = 0; for(const ch of s.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        const col = SESS_COLS[h % SESS_COLS.length];
        g = person("s:" + s.id, {label:"Claude", shirt:col, pants:"#5c371e", hair:"#6e4124", magic:"#ff8a3d", eye:"#5a2d14",
          home:[x, z], baseY:Math.max(0.7, mainIslandHeight(x, z)), wander:1.5,
          hat: hd => P(hd, new THREE.ConeGeometry(.7, 1.4, 10), 0, 1.9, -.1, col, {rx:-.2})});
        g.scale.setScalar(.72);
        g.userData.action = "sess:" + s.id;   // bấm: mở trang Phiên Claude, chọn sẵn phiên này
        g.userData.div.dataset.action = "sess:" + s.id;
        sessChars[s.id] = g;
      } else { g.userData.home = [x, z]; }
      g.userData.sessBusy = s.status === "dang_lam";
      g.userData.name = (s.title || "Claude").slice(0, 24);
      g.userData.lblBusy = null;   // vòng vẽ viết lại nhãn
      const st = SESS_ST[s.status] || "";
      g.userData.div.querySelector(".tag").textContent = g.userData.name + (st ? " · " + st : "");
    });
  }
  // Công ty: bớt chữ, chỉ ai đang làm mới có nhãn trên đầu (vòng vẽ gọi mỗi khung).
  function syncBusyLabel(u, busy){
    if(ctx.state?.khong_gian !== "congty" || u.lblBusy === busy) return;
    u.lblBusy = busy;
    u.div.classList.toggle("idle", !busy);
    u.div.querySelector(".tag").textContent = busy ? `${u.name} · ⚙ đang làm` : u.name;
  }
  return worldPointer({...K, syncBusyLabel, syncSessions});
}

// Chuột: rê/bấm vật, hành động, bay camera
function worldPointer(K){
  const {NAMES, camera, clickables, controls, ctx, dragonsMap, esc, hoverTip, labelR, live, rank, renderer, toast, toggleTo} = K;
  labelR.domElement.addEventListener("click", e => { const a = e.target.closest("[data-action]"); if(a) doAction(a.dataset.action); });
  labelR.domElement.style.pointerEvents = "none";

  /* ---- Click & Hover từng tờ nhiệm vụ ---- */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let down = null, hoveredJobMesh = null;
  renderer.domElement.addEventListener("pointerdown", e => down = [e.clientX, e.clientY]);
  renderer.domElement.addEventListener("pointerup", e => {
    if(!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const hit = pick(e); if(hit) doAction(hit.action);
  });
  renderer.domElement.addEventListener("pointermove", e => {
    const hit = pick(e);
    renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    const nextJobMesh = hit?.action?.startsWith("job:") ? hit.obj : null;
    if(hoveredJobMesh && hoveredJobMesh !== nextJobMesh){
      hoveredJobMesh.position.z = hoveredJobMesh.userData.baseZ || 0;
      hoveredJobMesh.scale.setScalar(1);
    }
    hoveredJobMesh = nextJobMesh;
    if(hoveredJobMesh){
      hoveredJobMesh.position.z = (hoveredJobMesh.userData.baseZ || 0) + 0.25;
      hoveredJobMesh.scale.setScalar(1.1);
      const j = hoveredJobMesh.userData.job;
      if(j){
        hoverTip.innerHTML = `<span style="color:#ffd75e">[Hạng ${rank(j)}]</span> ${esc(j.title_vi || j.title)}<br><small style="color:#cbd5e1">${esc(j.pay)} · Bấm để xem chi tiết</small>`;
        hoverTip.style.left = Math.min(innerWidth - 310, e.clientX + 14) + "px";
        hoverTip.style.top = Math.min(innerHeight - 70, e.clientY + 14) + "px";
        hoverTip.style.display = "block";
      }
    } else if(hit?.action?.startsWith("dragon:")){
      const d = dragonsMap[hit.action.slice(7)];
      if(d){
        hoverTip.innerHTML = `<span style="color:${d.cfg.breath[1]}">${d.cfg.name} · ${d.cfg.elem}</span><br><small style="color:#cbd5e1">Bấm để rồng gầm vang &amp; khạc tuyệt kỹ</small>`;
        hoverTip.style.left = Math.min(innerWidth - 310, e.clientX + 14) + "px";
        hoverTip.style.top = Math.min(innerHeight - 70, e.clientY + 14) + "px";
        hoverTip.style.display = "block";
      }
    } else {
      hoverTip.style.display = "none";
    }
  });
  function pick(e){
    const rc = renderer.domElement.getBoundingClientRect();
    mouse.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    // Raycaster không bỏ qua vật ẩn → lọc theo cả chuỗi cha (g3.2: cảnh code/cảnh bake thay nhau ẩn).
    const shown = o => { for(; o; o = o.parent) if(!o.visible) return false; return true; };
    const hits = ray.intersectObjects(clickables.filter(shown), true);
    for(const h of hits){ if(!shown(h.object)) continue; let o = h.object; while(o && !o.userData.action) o = o.parent; if(o) return {action: o.userData.action, obj: o}; }
    return null;
  }
  function doAction(a){
    if(a.startsWith("dragon:")){
      const d = dragonsMap[a.slice(7)];
      if(d){ d.roarBoost = 2.8; toast(d.cfg.roarMsg); }
      return;
    }
    if(a.startsWith("job:")){ hoverTip.style.display = "none"; ctx.openJob?.(a.slice(4)); return; }
    if(a.startsWith("sess:")){ ctx.pickSession?.(a.slice(5)); return; }
    if(a.startsWith("member:")){ toggleTo(a.slice(7)); toast((ctx.toSel.includes(a.slice(7)) ? "Đã gọi " : "Đã bỏ ") + NAMES[a.slice(7)] + " khỏi bàn tròn"); return; }
    if(a === "questsS") fly("guild"); else if(a === "quests") fly("board");
    ctx.openTab(a);
  }

  /* ---- Bay camera ---- */
  const VIEWS = {all:[[74,48,92],[0,7,-4]], guild:[[22,23,36],[0,16,-11]], board:[[-4.5,6.8,14.5],[-10.5,4.8,6]]};
  live.flight = null;
  function fly(name){
    const v = VIEWS[name]; if(!v) return;
    live.flight = {t:0, p0:camera.position.clone(), t0:controls.target.clone(), p1:new THREE.Vector3(...v[0]), t1:new THREE.Vector3(...v[1])};
  }
  return worldSync({...K, fly});
}

// Đồng bộ dữ liệu bảng → cờ, biển hiệu, tờ nhiệm vụ, nhân vật
function worldSync(K){
  const {P, bannerMat, chars, clickables, ctx, flagMat, hash, lacrimaMat, live, papers, rank, sPapers, signMat, tagRoot, waitingSet} = K;
  /* ---- Đồng bộ dữ liệu & dựng 16 tờ nhiệm vụ 3D riêng biệt ---- */
  let guildColor = null, paperKey = "";
  Object.assign(live, {guildName: null, hasPendingDecree: false});
  function makeQuestCardMesh(j, x, y, w, h, zOffset){
    const grp = new THREE.Group();
    grp.position.set(x, y, zOffset);
    grp.rotation.z = (hash(x * 13, y * 17) - .5) * .12;
    grp.userData.baseZ = zOffset;
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), new THREE.MeshStandardMaterial({map:questPaperTexture(j, rank), roughness:0.82})));
    const sealCol = rank(j) === "S" ? "#d7263d" : rank(j) === "A" ? "#7b4fd6" : "#2563c9";
    P(grp, new THREE.CylinderGeometry(.11, .11, .08, 10), 0, h/2 - .12, .05, sealCol, {rx:Math.PI/2, cast:false});
    tagRoot(grp, "job:" + j.id, j);
    return grp;
  }

  function sync(s){
    const c = s.guild?.color || "#d7263d", n = s.guild?.name || "";
    if(c !== guildColor){ guildColor = c; bannerMat.map = bannerTexture(c); flagMat.map = flagTexture(c); bannerMat.needsUpdate = flagMat.needsUpdate = true; }
    if(n !== live.guildName){ live.guildName = n; signMat.map = signTexture(n ? "Hội quán " + n : "Hội quán"); signMat.needsUpdate = true; }
    live.hasPendingDecree = (s.decisions || []).some(d => !d.choice);
    lacrimaMat.color.setHex(live.hasPendingDecree ? 0xff4d63 : 0x4be37a);
    lacrimaMat.emissive.setHex(live.hasPendingDecree ? 0xff2e4c : 0x2fb859);

    const key = s.jobs.map(j => `${j.id}:${j.status}`).join("|");
    if(key !== paperKey){
      paperKey = key;
      for(let i = clickables.length - 1; i >= 0; i--) if(String(clickables[i].userData.action).startsWith("job:")) clickables.splice(i, 1);
      papers.clear(); sPapers.clear();

      const sorted = s.jobs.slice().sort((a, b) => ({S:0,A:1,B:2,C:3}[rank(a)] - {S:0,A:1,B:2,C:3}[rank(b)]));
      sorted.slice(0, 16).forEach((j, idx) => {
        const colIdx = idx % 8, rowIdx = Math.floor(idx / 8);
        papers.add(makeQuestCardMesh(j, -3.65 + colIdx * 1.04, rowIdx === 0 ? 0.96 : -0.96, 0.92, 1.55, 0.04));
      });
      sorted.filter(j => rank(j) === "S").slice(0, 4).forEach((j, idx, arr) => {
        const span = 1.05, start = -((arr.length - 1) * span) / 2;
        sPapers.add(makeQuestCardMesh(j, start + idx * span, 0, 0.94, 1.6, 0.05));
      });
    }
    syncSelection(); syncTyping();
    live.applyMode();   // g3.2: ctx.glb3d chỉ biết sau khi có state (nhóm Công ty)
  }
  function syncSelection(){ for(const [k, g] of Object.entries(chars)) if(k !== "user") g.userData.div.classList.toggle("sel", ctx.toSel.includes(k)); }
  live.typingNow = new Set();
  function syncTyping(){ live.typingNow = ctx.state ? waitingSet() : new Set(); for(const [k, g] of Object.entries(chars)) g.userData.div.querySelector(".bubble").style.display = live.typingNow.has(k) ? "" : "none"; }
  return worldLanterns({...K, sync, syncSelection});
}

// Đèn lồng + bảng màu 7 bản đồ
function worldLanterns(K){
  const {B, lanterns, live, scene, woodMat} = K;
  /* ---- Đèn lồng & Bảng màu 7 bản đồ ---- */
  const lampLights = [];
  [[-15, 0], [15, 0], [-14, 18], [14, 18], [-4, 30], [4, 30]].forEach(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, 0.5, z); scene.add(g);
    B(g, .38, 5.2, .38, 0, 2.6, 0, "#3b2a1c", {mat:woodMat});
    B(g, 1.25, .28, 1.25, 0, 5.2, 0, "#3b2a1c", {mat:woodMat});
    lanterns.push(B(g, .78, 1, .78, 0, 5.9, 0, "#ffcf5a", {extra:{emissive:0xff9a2a, emissiveIntensity:1.5}}));
    B(g, 1.15, .26, 1.15, 0, 6.5, 0, "#c9302c");
    if(i < 4){ const l = new THREE.PointLight(0xffb347, 0, 26, 1.5); l.position.set(x, 6.8, z); scene.add(l); lampLights.push(l); }
  });
  lanterns.forEach(l => l.userData.lantern = true);
  const lanternGlow = new THREE.MeshBasicMaterial({color:new THREE.Color("#ffe58a").multiplyScalar(1.9)});

  const THEMES = {
    anime:  {elev:26, azim:148, turb:2.4, rayleigh:1.4, mie:.005, mieG:.82, exp:0.96, fog:0xbbe2ff, hemi:[0xe8f6ff,0x5c7d48,0.95], sun:[0xfff2d2,2.8], water:0x0c6b8a, sunWater:0xfff0cc},
    day:    {elev:42, azim:160, turb:1.8, rayleigh:1.0, mie:.004, mieG:.78, exp:1.0,  fog:0xcce8ff, hemi:[0xffffff,0x64804a,1.0],  sun:[0xfff6e0,3.0], water:0x0c7896, sunWater:0xffffff},
    sunset: {elev:3.5,azim:205, turb:9.5, rayleigh:3.2, mie:.012, mieG:.88, exp:0.95, fog:0xe89c78, hemi:[0xffb98a,0x402a36,0.75], sun:[0xff8a3c,3.2], water:0x1b3f5e, sunWater:0xff9c4a, glow:1.2},
    night:  {elev:-3, azim:180, turb:1.0, rayleigh:0.4, mie:.002, mieG:.7,  exp:0.85, fog:0x0a1329, hemi:[0x4264ad,0x101624,0.45], sun:[0x9fc2ff,0.75],water:0x061a30, sunWater:0x9fc2ff, glow:2.4, fireflies:true, stars:0.9},
    winter: {elev:18, azim:135, turb:6.0, rayleigh:0.8, mie:.02,  mieG:.7,  exp:0.98, fog:0xdbe6f2, hemi:[0xf0f6ff,0xb0becf,1.05], sun:[0xf4f8ff,2.0], water:0x2b5e78, sunWater:0xe6f2ff, snow:true},
    blossom:{elev:24, azim:152, turb:3.5, rayleigh:1.8, mie:.008, mieG:.8,  exp:1.02, fog:0xfce2ef, hemi:[0xffeef6,0x6d8e52,0.95], sun:[0xfff0e6,2.6], water:0x167892, sunWater:0xffdfea, pink:true},
    dusk:   {elev:1.2,azim:230, turb:7.0, rayleigh:3.6, mie:.01,  mieG:.84, exp:0.9,  fog:0x6e5f8c, hemi:[0xa996d4,0x2e263b,0.68], sun:[0xffa77a,1.8], water:0x1a2847, sunWater:0xffb088, glow:1.4, stars:0.45},
  };
  live.curTheme = "anime";
  const PINK = ["#ffb7d5","#ff9ec7","#ffc9e0","#f7a8c8","#ffd6e8","#ff8fbf"];
  return worldThemes({...K, PINK, THEMES, lampLights, lanternGlow});
}

// Đổi bản đồ (setTheme) + hạt tuyết/hoa/đom đóm
function worldThemes(K){
  const {PINK, THEMES, col, grassUniforms, hemi, ibase, ikind, lampLights, lanternGlow, lanterns, live, mainIsland, renderer, scene, seasonalLeaves, sky, starMat, sun, sunVec, water, windowMats} = K;
  function setTheme(name){
    live.curTheme = THEMES[name] ? name : "anime";
    const T = THEMES[live.curTheme];
    const u = sky.material.uniforms;
    u.turbidity.value = T.turb; u.rayleigh.value = T.rayleigh; u.mieCoefficient.value = T.mie; u.mieDirectionalG.value = T.mieG;
    const phi = THREE.MathUtils.degToRad(90 - T.elev), theta = THREE.MathUtils.degToRad(T.azim);
    sunVec.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(sunVec);
    sun.position.copy(sunVec).multiplyScalar(140); sun.position.y = Math.max(25, sun.position.y);

    water.material.uniforms.sunDirection.value.copy(sunVec).normalize();
    water.material.uniforms.waterColor.value.setHex(T.water);
    water.material.uniforms.sunColor.value.setHex(T.sunWater);
    renderer.toneMappingExposure = T.exp;

    hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2];
    sun.color.set(T.sun[0]); sun.intensity = T.sun[1];
    scene.fog.color.set(T.fog); starMat.opacity = T.stars || 0;

    grassUniforms.uBaseColor.value.set(T.snow ? "#c8d6e6" : "#2e6f2b");
    grassUniforms.uTipColor.value.set(T.snow ? "#f4f8ff" : T.pink ? "#ffb8d8" : "#88d45c");

    const cAttr = mainIsland.geometry.attributes.color; cAttr.array.set(ibase);
    if(T.snow) for(let i = 0; i < ikind.length; i++) if(ikind[i] === 0){ col.setHSL(.58, .22, .90); cAttr.setXYZ(i, col.r, col.g, col.b); }
    cAttr.needsUpdate = true;

    seasonalLeaves.forEach((m, idx) => {
      if(T.snow) m.material.color.setHSL(.58, .18, .9);
      else if(T.pink) m.material.color.set(PINK[idx % PINK.length]);
      else m.material.color.set(m.userData.baseCol);
    });

    const glow = T.glow || 0;
    windowMats.forEach(m => { m.emissive.set(glow ? 0xffb347 : 0x1b457a); m.emissiveIntensity = glow ? glow : 0.35; });
    lampLights.forEach(l => l.intensity = glow * 28);
    lanterns.forEach(l => { const orig = l.userData.origMat ||= l.material; l.material = glow ? lanternGlow : orig; });

    snow.visible = !!T.snow; petals.visible = !!T.pink; flies.visible = !!T.fireflies;
    live.applyMode();   // g3.2: night/dusk + mức Phim → cảnh bake
  }

  /* ---- Hạt ---- */
  const dotTex = radialTex(["rgba(255,255,255,1)", "rgba(255,255,255,.85)", "rgba(255,255,255,0)"]);
  function particles(n, color, size, box, additive){
    const pos = new Float32Array(n * 3);
    for(let i = 0; i < n; i++){ pos[i*3] = box[0]+Math.random()*(box[1]-box[0]); pos[i*3+1] = box[2]+Math.random()*(box[3]-box[2]); pos[i*3+2] = box[4]+Math.random()*(box[5]-box[4]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({color, size, map:dotTex, transparent:true, depthWrite:false, blending:additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog:!additive}));
    p.visible = false; p.frustumCulled = false;
    p.userData = {box, base:pos.slice(), seed:Float32Array.from({length:n}, () => Math.random() * 6.28)};
    scene.add(p); return p;
  }
  const snow = particles(2200, 0xffffff, .75, [-110, 110, -2, 86, -110, 90]);
  const petals = particles(850, 0xffa6cf, .9, [-90, 90, -2, 65, -90, 75]);
  const flies = particles(260, 0xfff27a, 1.1, [-55, 55, 0, 24, -45, 45], true);
  return worldFx({...K, flies, particles, petals, setTheme, snow});
}

// Bụi, hạt rơi, xoay tự động, chụp ảnh, bay camera mỗi khung
function worldFx(K){
  const {camera, composer, controls, flies, live, particles, petals, renderer, snow} = K;
  const dust = particles(150, 0xffe49e, .85, [-55, 55, 1, 36, -45, 40], true); dust.visible = true;

  function fall(p, speed, sway, t, dt){
    const a = p.geometry.attributes.position, bx = p.userData.box, s = p.userData.seed;
    for(let i = 0; i < a.count; i++){
      let y = a.getY(i) - speed * dt * (.6 + s[i]/15); if(y < bx[2]) y = bx[3];
      a.setX(i, a.getX(i) + Math.sin(t + s[i]) * sway * dt); a.setY(i, y);
    }
    a.needsUpdate = true;
  }
  function animFx(dt, t){
    if(snow.visible) fall(snow, 7, .6, t, dt);
    if(petals.visible) fall(petals, 2.6, 2.2, t, dt);
    if(flies.visible){
      const a = flies.geometry.attributes.position, b = flies.userData.base, s = flies.userData.seed;
      for(let i = 0; i < a.count; i++) a.setXYZ(i, b[i*3] + Math.sin(t*.6 + s[i])*2, b[i*3+1] + Math.sin(t*1.1 + s[i]*2)*.9, b[i*3+2] + Math.cos(t*.5 + s[i])*2);
      a.needsUpdate = true; flies.material.opacity = .7 + Math.sin(t * 3) * .3;
    }
    const da = dust.geometry.attributes.position, db = dust.userData.base, ds = dust.userData.seed;
    for(let i = 0; i < da.count; i++){
      let y = da.getY(i) + dt * (.7 + (ds[i] % 1) * .5); if(y > 38) y = 1;
      da.setXYZ(i, db[i*3] + Math.sin(t*.4 + ds[i])*1.4, y, db[i*3+2] + Math.cos(t*.4 + ds[i])*1.4);
    }
    da.needsUpdate = true;
  }
  function setAutoRotate(v){ controls.autoRotate = v; controls.autoRotateSpeed = .55; }
  function snapshot(){ composer.render(); return renderer.domElement.toDataURL("image/png"); }
  function stepFlight(dt){   // bay camera tới góc đã chọn bằng fly(), gọi mỗi khung
    const f = live.flight; if(!f) return;
    f.t = Math.min(1, f.t + dt / 1.35);
    const k = 1 - Math.pow(1 - f.t, 3);
    camera.position.lerpVectors(f.p0, f.p1, k);
    controls.target.lerpVectors(f.t0, f.t1, k);
    if(f.t >= 1) live.flight = null;
  }
  return worldGlbSetup({...K, animFx, dust, setAutoRotate, snapshot, stepFlight});
}

// g3.2 · cảnh bake Blender: chuẩn bị vật thay thế, shader nghịch ACES
function worldGlbSetup(K){
  const {airship, astrolabe, banner, board, chars, dragons, dust, flag, flies, guild, live, papers, petals, renderer, sBoard, sPapers, scene, sideFlags, sign, sky, snow, starMat, water} = K;
  /* ---- g3.2 · CẢNH BAKE BLENDER (GLB) — chỉ nhóm Công ty, mức "Phim", theme night/dusk ----
     Phần tĩnh lấy từ blender/ket_qua/hoiquan_tinh.glb (ánh sáng Cycles đã bake vào texture).
     Phần động/bấm được vẫn là vật code: tờ nhiệm vụ, thiên cầu + ngọc sắc lệnh, cờ, băng rôn, biển hiệu,
     nhân vật (cả phiên Claude), nhãn, rồng, khinh khí cầu, chim, nước, trời, hạt. Không có GLB → giữ cảnh code. */
  const GLB_THEMES = new Set(["night", "dusk"]);
  const GLB_BO = /^DONG_(vong_thien_cau|ngoc_sac_lenh|co_ben|co_chinh|bang_ron|bien_hieu)/;   // trùng vật code đang đồng bộ dữ liệu
  const DRACO_DIR = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/";
  Object.assign(live, {quality: "chuan", glbState: "none", glbRoot: null});   // glbState: none | loading | ok | fail
  const glbAnim = {blades:null, q0:null, spray:null, boats:[], falls:[]};
  const BLOOM_STD = [0.34, 0.45, 0.92], BLOOM_PHIM = [0.5, 0.62, 1.15];   // [strength, radius, threshold]
  // Vật code bị cảnh bake thay thế: mọi thứ cấp cao nhất trừ vật động/ánh sáng/nhãn; hội quán & bảng chỉ ẩn phần tĩnh.
  const KEEP = new Set([sky, water, airship, board, guild, snow, petals, flies, dust, ...dragons.map(d => d.root), ...Object.values(chars)]);
  const codeStatic = scene.children.filter(o => !KEEP.has(o) && !o.isLight && !o.isCSS2DObject && o.material !== starMat);
  const guildKeep = new Set([sBoard, astrolabe, banner, flag, ...sideFlags, sign]);
  const codePartial = [
    ...board.children.filter(o => o !== papers),
    ...guild.children.filter(o => !guildKeep.has(o) && !o.isCSS2DObject),
    ...sBoard.children.filter(o => o !== sPapers),
  ];
  // Texture bake đã qua tone map AgX của Blender; OutputPass lại áp ACES cho cả khung hình
  // → phần unlit nhân nghịch đảo ACES để sau OutputPass ra đúng màu ảnh render.
  const acesExp = {value: renderer.toneMappingExposure};
  const INV_ACES = `
    uniform float uAcesExp;
    vec3 invAcesFit(vec3 y){
      y = clamp(y, 0.0, 0.985);
      vec3 A = 0.983729 * y - 1.0, Bq = 0.4329510 * y - 0.0245786, C = 0.238081 * y + 0.000090537;
      return (-Bq - sqrt(Bq * Bq - 4.0 * A * C)) / (2.0 * A);
    }
    vec3 invAces(vec3 c){
      const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      vec3 v = invAcesFit(inverse(OUT) * c);
      return max(inverse(IN) * v, 0.0) * (0.6 / uAcesExp);
    }`;
  function bakeMaterial(m){
    m.onBeforeCompile = sh => {
      sh.uniforms.uAcesExp = acesExp;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + INV_ACES)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\n  gl_FragColor.rgb = invAces(gl_FragColor.rgb);");
    };
    m.customProgramCacheKey = () => "g32invAces";
    m.needsUpdate = true;
  }
  return worldGlbLoad({...K, BLOOM_PHIM, BLOOM_STD, DRACO_DIR, GLB_BO, GLB_THEMES, acesExp, bakeMaterial, codePartial, codeStatic, glbAnim});
}

// g3.2 · nạp GLB, trời giờ xanh
function worldGlbLoad(K){
  const {DRACO_DIR, GLB_BO, bakeMaterial, clickables, ctx, glbAnim, live, scene} = K;
  function setupGlb(root){
    root.traverse(o => {
      const n = o.name || "";
      if(GLB_BO.test(n)){ o.visible = false; return; }
      if(o.userData?.action && n.startsWith("TINH_")) clickables.push(o);   // decrees / quests / questsS / tasks như cảnh cũ
      if(n.startsWith("DONG_canh_coi_xay") && !n.endsWith("_truc")){ glbAnim.blades = o; glbAnim.q0 = o.quaternion.clone(); }
      else if(n.startsWith("DONG_voi_phun")) glbAnim.spray = o;
      else if(/^DONG_thuyen_\d/.test(n) && !/^DONG_thuyen/.test(o.parent?.name || "")) glbAnim.boats.push({o, y0:o.position.y, ph:+n.match(/\d/)[0] * 2.1});
      if(!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach(m => {
        if(m.isMeshBasicMaterial) bakeMaterial(m);
        if(n.startsWith("DONG_thac") && m.map){ m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; glbAnim.falls.push(m.map); }
      });
    });
    // Không phủ thêm lớp ShadowMaterial: mặt trăng theme night nằm sát chân trời, bóng dài phủ tối cả nền
    // (đo thử: cát/cỏ tối hơn ảnh render ~25%). Bóng tĩnh đã có sẵn trong lightmap.
    root.name = "canh_bake_g32";
    scene.add(root);
    live.glbRoot = root;
  }
  async function ensureGlb(){
    if(live.glbState !== "none") return;
    live.glbState = "loading";
    try {
      const info = await fetch("/api/canh3d").then(r => r.ok ? r.json() : {});
      if(!info.glb) throw new Error("chưa có blender/ket_qua/hoiquan_tinh.glb");
      const { DRACOLoader } = await import("three/addons/loaders/DRACOLoader.js");
      const draco = new DRACOLoader(); draco.setDecoderPath(DRACO_DIR);
      const ld = new GLTFLoader(); ld.setDRACOLoader(draco);
      const gltf = await ld.loadAsync("/canh3d/hoiquan_tinh.glb");
      draco.dispose();
      setupGlb(gltf.scene);
      live.glbState = "ok";
    } catch(err){
      live.glbState = "fail";
      console.warn("[g3.2] Không nạp được cảnh bake, giữ cảnh dựng bằng code:", err?.message || err);
      ctx.onGlb?.("fail");
    }
    live.applyMode();
  }
  // Trời giờ xanh lấy màu từ ảnh render Blender (du_phong_toan_canh.jpg): chân trời (73,88,129), lên cao tối dần.
  // Màu nền cũng đi qua ACES ở OutputPass → đổi ngược trước, để ra đúng màu render.
  const M_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777).invert();
  const M_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
  function invAcesRGB(srgb, exp){
    const c = new THREE.Color().setRGB(srgb[0] / 255, srgb[1] / 255, srgb[2] / 255, THREE.SRGBColorSpace);
    const v = new THREE.Vector3(c.r, c.g, c.b).applyMatrix3(M_OUT);
    const fit = y => { y = Math.min(0.985, Math.max(0, y)); const A = 0.983729 * y - 1, Bq = 0.4329510 * y - 0.0245786, C = 0.238081 * y + 0.000090537; return (-Bq - Math.sqrt(Bq * Bq - 4 * A * C)) / (2 * A); };
    v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(M_IN).multiplyScalar(0.6 / exp);
    return [Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z)];
  }
  const SKY_STOPS = [[-90, [6, 10, 20]], [-4, [22, 30, 50]], [0, [70, 85, 126]], [4, [73, 88, 129]], [14, [58, 72, 107]], [35, [34, 44, 70]], [90, [16, 20, 34]]];   // [độ cao, sRGB]
  let skyTex = null, skyExp = 0;
  function bakeSky(exp){
    if(skyTex && skyExp === exp) return skyTex;
    const N = 128, data = new Uint16Array(N * 4);
    for(let i = 0; i < N; i++){
      const e = (i / (N - 1) - 0.5) * 180;
      let k = 0; while(k < SKY_STOPS.length - 2 && e > SKY_STOPS[k + 1][0]) k++;
      const [e0, c0] = SKY_STOPS[k], [e1, c1] = SKY_STOPS[k + 1], f = Math.min(1, Math.max(0, (e - e0) / (e1 - e0)));
      const lin = invAcesRGB(c0.map((x, j) => x + (c1[j] - x) * f), exp);
      for(let j = 0; j < 3; j++) data[i * 4 + j] = THREE.DataUtils.toHalfFloat(lin[j]);
      data[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    skyTex?.dispose();
    skyTex = new THREE.DataTexture(data, 1, N, THREE.RGBAFormat, THREE.HalfFloatType);
    skyTex.mapping = THREE.EquirectangularReflectionMapping; skyTex.magFilter = skyTex.minFilter = THREE.LinearFilter;
    skyTex.colorSpace = THREE.LinearSRGBColorSpace; skyTex.needsUpdate = true; skyExp = exp;
    return skyTex;
  }
  return worldGlbMode({...K, bakeSky, ensureGlb, invAcesRGB});
}

// g3.2 · bật/tắt cảnh bake theo mức đồ họa + bản đồ
function worldGlbMode(K){
  const {BLOOM_PHIM, BLOOM_STD, GLB_THEMES, THEMES, acesExp, bakeSky, bloomPass, codeAsync, codePartial, codeStatic, ctx, ensureGlb, glbAnim, invAcesRGB, live, renderer, scene, setTheme, sky, sync, water} = K;
  // Biển: Water.js cộng sàng vec3(0.1) + phản chiếu trời → ở cảnh bake biển xám nhạt hơn hẳn ảnh render.
  // Hệ số uSan (mặc định 1 = như cũ) chỉ hạ khi dùng cảnh bake.
  water.material.uniforms.uSan = {value: 1};
  water.material.fragmentShader = water.material.fragmentShader
    .replace("uniform vec3 waterColor;", "uniform vec3 waterColor; uniform float uSan;")
    .replace("vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight", "( vec3( 0.1 ) + reflectionSample * 0.9 ) * uSan + reflectionSample * specularLight");
  function applyMode(){
    const want = !!ctx.glb3d && live.quality === "phim" && GLB_THEMES.has(live.curTheme);
    if(want && live.glbState === "none") ensureGlb();
    const on = want && live.glbState === "ok";
    if(on !== live.glbOn || live.glbRoot && live.glbRoot.visible !== on){
      live.glbOn = on;
      for(const o of codeStatic) o.visible = !on;
      for(const o of codePartial) o.visible = !on;
      for(const o of codeAsync) o.visible = !on;
      if(live.glbRoot) live.glbRoot.visible = on;
      if(on) ctx.onGlb?.("ok");
    }
    sky.visible = !on;
    water.material.uniforms.uSan.value = on ? 0.32 : 1;
    scene.background = on ? bakeSky(renderer.toneMappingExposure) : null;
    if(on) scene.fog.color.setRGB(...invAcesRGB([60, 74, 110], renderer.toneMappingExposure));
    else scene.fog.color.set(THEMES[live.curTheme].fog);
    const b = on ? BLOOM_PHIM : BLOOM_STD;
    bloomPass.strength = b[0]; bloomPass.radius = b[1]; bloomPass.threshold = b[2];
  }
  live.applyMode = applyMode;   // phần trên (sync, setTheme, ensureGlb) gọi qua live vì khai báo ở đây
  function setQuality(q){ live.quality = q === "phim" ? "phim" : "chuan"; applyMode(); }
  const glbInfo = () => ({quality:live.quality, theme:live.curTheme, state:live.glbState, on:live.glbOn});
  const qz = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1);
  function animGlb(t){
    if(!live.glbOn) return;
    acesExp.value = renderer.toneMappingExposure;
    if(glbAnim.blades) glbAnim.blades.quaternion.copy(glbAnim.q0).multiply(qz.setFromAxisAngle(ZAX, -t * 1.4));
    if(glbAnim.spray) glbAnim.spray.scale.y = 1 + Math.sin(t * 6) * .25;
    for(const b of glbAnim.boats) b.o.position.y = b.y0 + Math.sin(t * 1.3 + b.ph) * .16;
    for(const m of glbAnim.falls) m.offset.y = -(t * 0.9) % 1;
  }
  document.fonts.ready.then(() => { live.guildName = null; if(ctx.state) sync(ctx.state); });
  setTheme(live.curTheme);
  return worldLoop({...K, animGlb, glbInfo, setQuality});
}

// Vòng lặp render + API trả về cho app.js
function worldLoop(K){
  const {H, W, airship, animFx, animGlb, astroRing1, astroRing2, beaconArm, birds, bloomPass, boats, camera, chars, composer, controls, ctx, dragonRoarLight, dragons, fallTex, flag, fly, glbInfo, grassUniforms, host, hoverTip, labelR, lacrima, live, mixers, prop, renderer, roarLightPos, scene, setAutoRotate, setDragons, setQuality, setTheme, sideFlags, skyIslEast, skyIslWest, snapshot, spray, stepFlight, sync, syncBusyLabel, syncSelection, syncSessions, water, windmillBlades} = K;
  /* ---- Vòng lặp render ---- */
  const clock = new THREE.Clock();
  let paused = false;
  function setPaused(v){ paused = v; if(!v) clock.getDelta(); if(v) hoverTip.style.display = "none"; }
  function loop(){
    if(paused){ requestAnimationFrame(loop); return; }
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
    stepFlight(dt);
    controls.update();

    water.material.uniforms.time.value += dt * 0.55;
    grassUniforms.uTime.value = t;
    fallTex.offset.y = -(t * 0.9) % 1;
    windmillBlades.rotation.z = -t * 1.4;
    beaconArm.rotation.y = t * 0.9;

    skyIslEast.position.y = 14.5 + Math.sin(t * .7) * .5;
    skyIslWest.position.y = 11.5 + Math.sin(t * .7 + 2.1) * .5;

    const aa = -t * .11, aR = 54;
    airship.position.set(Math.cos(aa) * aR, 28 + Math.sin(t * .9) * 1.4, Math.sin(aa) * aR);
    airship.rotation.y = -aa; prop.rotation.z = t * 14;

    mixers.forEach(m => m.update(dt));
    birds.forEach(b => {
      const ba = t * b.spd + b.phase;
      b.m.position.set(Math.cos(ba) * b.rad, b.alt + Math.sin(t * 1.3 + b.phase) * 2, Math.sin(ba) * b.rad);
      b.m.rotation.y = -ba;
    });

    let activeLightDragon = dragons[0], maxLightPow = 0;
    if(live.dragonsOn) dragons.forEach((d, idx) => {
      const o = d.cfg.orbit, a = t * o.spd + o.phase, da = 0.05 * Math.sign(o.spd);
      const x = o.cx + Math.cos(a) * o.rx, z = o.cz + (o.fig8 ? Math.sin(a * 2) : Math.sin(a)) * o.rz;
      const nx = o.cx + Math.cos(a + da) * o.rx, nz = o.cz + (o.fig8 ? Math.sin((a + da) * 2) : Math.sin(a + da)) * o.rz;
      const py = o.alt + Math.sin(t * 0.85 + o.phase) * o.ampY, ny = o.alt + Math.sin((t + 0.2) * 0.85 + o.phase) * o.ampY;
      d.root.position.set(x, py, z);
      d.root.rotation.y = Math.atan2(nx - x, nz - z);
      d.root.rotation.x = Math.atan2(py - ny, 2.2) * 0.42;
      d.root.rotation.z = (o.spd > 0 ? 1 : -1) * (o.fig8 ? Math.sin(a * 2) * 0.28 : 0.16);

      d.roarBoost = Math.max(0, d.roarBoost - dt);
      const flapSpd = d.roarBoost > 0 ? 7.6 : 4.5 + idx * 0.15, flapAmp = d.roarBoost > 0 ? 0.62 : 0.48;
      d.wingJoints.forEach(({s, innerW, outerW}) => {
        innerW.rotation.z = s * (0.12 + Math.sin(t * flapSpd + o.phase) * flapAmp);
        innerW.rotation.y = s * Math.cos(t * flapSpd + o.phase) * 0.14;
        outerW.rotation.z = s * (-0.16 + Math.sin(t * flapSpd + o.phase - 0.72) * flapAmp * 0.92);
      });
      d.neck.rotation.x = Math.sin(t * 2.1 + o.phase) * 0.08 - (d.roarBoost > 0 ? 0.14 : 0);
      d.head.rotation.x = -d.neck.rotation.x * 0.7;
      d.tailSegs.forEach((seg, si) => {
        seg.rotation.y = Math.sin(t * 3.0 + o.phase - si * 0.58) * (0.16 + si * 0.025);
        seg.rotation.x = Math.cos(t * 2.3 + o.phase - si * 0.5) * 0.06;
      });

      const breathPulse = d.roarBoost > 0 ? 1.15 : Math.max(0, Math.sin(t * 0.62 + idx * 1.35) * 0.95);
      const firePow = breathPulse > 0.14 ? (0.42 + breathPulse * 0.85) * (0.85 + Math.sin(t * 24 + idx) * 0.15) : 0.001;
      d.jaw.rotation.x = breathPulse > 0.14 ? (0.28 + breathPulse * 0.28) : 0.04;
      d.fireGroup.visible = breathPulse > 0.14;
      d.fireOuter.scale.set(firePow, firePow, firePow * 1.2);
      d.fireMid.scale.set(firePow, firePow, firePow * 1.15);
      d.fireCore.scale.set(firePow, firePow, firePow);
      const score = (d.roarBoost > 0 ? 10 : 0) + (breathPulse > 0.14 ? firePow : 0);
      if(score > maxLightPow){ maxLightPow = score; activeLightDragon = d; }
    });
    if(maxLightPow > 0){
      activeLightDragon.fireMid.getWorldPosition(roarLightPos);
      dragonRoarLight.position.copy(roarLightPos);
      dragonRoarLight.color.setHex(activeLightDragon.cfg.lightCol);
      dragonRoarLight.intensity = 28;
    } else {
      dragonRoarLight.intensity = 0;
    }

    astroRing1.rotation.y = t * .9; astroRing1.rotation.x = Math.sin(t * .5) * .4;
    astroRing2.rotation.x = t * 1.3; astroRing2.rotation.z = t * .7;
    lacrima.rotation.y = t * 1.8;
    lacrima.scale.setScalar(live.hasPendingDecree ? 1.1 + Math.sin(t * 5) * .18 : .95);
    for(const f of [flag, ...sideFlags]){
      const pos = f.geometry.attributes.position;
      for(let v = 0; v < pos.count; v++){ const x = pos.getX(v); pos.setZ(v, Math.sin(x * 1.5 - t * 4.2) * .28 * (x + 3)/6); }
      pos.needsUpdate = true;
    }

    for(const g of Object.values(chars)){
      const u = g.userData, busy = live.typingNow.has(u.key) || !!u.sessBusy, selected = u.key !== "user" && ctx.toSel.includes(u.key);
      syncBusyLabel(u, busy);
      const dx = u.target[0] - g.position.x, dz = u.target[1] - g.position.z, dist = Math.hypot(dx, dz);
      let walking = false;
      if(u.wander && !busy){
        if(dist < .3){ if(Math.random() < .006){ const an = Math.random()*6.28, r = Math.random()*u.wander; u.target = [u.home[0] + Math.cos(an)*r, u.home[1] + Math.sin(an)*r]; } }
        else { const sp = 2.2 * dt; g.position.x += dx/dist * sp; g.position.z += dz/dist * sp; g.rotation.y = Math.atan2(dx, dz); walking = true; }
      } else if(busy){
        g.rotation.y += (Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) - g.rotation.y) * .1;
      } else { g.rotation.y = 0; }
      const sw = walking ? Math.sin(t * 9 + u.phase) * .65 : busy ? Math.sin(t * 10) * .12 : 0;
      u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw;
      u.arms[0].rotation.x = -sw; u.arms[1].rotation.x = busy ? -1.1 + Math.sin(t * 12) * .22 : sw;
      g.position.y = u.baseY + (busy ? Math.sin(t * 5) * .18 + .25 : 0);

      u.ring.visible = selected || busy; u.halo.visible = busy;
      if(u.ring.visible){ u.ring.rotation.z = t*(busy ? 1.5 : 0.45); u.ring.material.opacity = busy ? (.74 + Math.sin(t*6)*.2) : .52; u.ring.scale.setScalar(busy ? (1.06 + Math.sin(t*4)*.08) : .92); }
      if(u.halo.visible){ u.halo.rotation.z = -t * 1.9; u.halo.position.y = 1.65 + Math.sin(t*4) * .25; }
      if(u.prop){ u.prop.rotation.y = t * (busy ? 2.8 : .9); u.prop.scale.setScalar(busy ? 1.28 : 1); }
    }

    boats.forEach(b => { b.position.y = -1.9 + Math.sin(t * 1.3 + b.userData.bob) * .16; b.rotation.z = Math.sin(t + b.userData.bob) * .05; });
    spray.scale.y = 1 + Math.sin(t * 6) * .25;
    animGlb(t);
    animFx(dt, t);
    composer.render();
    labelR.render(scene, camera);
    requestAnimationFrame(loop);
  }
  let lastWH = "";
  const fit = () => {
    const w = W(), h = H(); if(!w || !h || lastWH === w + "x" + h) return; lastWH = w + "x" + h;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h); composer.setSize(w, h); bloomPass.setSize(w, h); labelR.setSize(w, h);
  };
  addEventListener("resize", fit);
  new ResizeObserver(fit).observe(host);   // mở/đóng bàn tròn làm khung 3D đổi cỡ
  loop();
  return {sync, syncSelection, syncSessions, fly, setTheme, setAutoRotate, snapshot, setPaused, setQuality, glbInfo, setDragons};
}

/* ---- Nhãn 2D (CSS2D) — chữ đi vào textContent, không qua HTML ---- */
function label(parent, title, sub, x, y, z, action){
  const div = document.createElement("div"); div.className = "lbl";
  if(action) div.dataset.action = action; else div.style.pointerEvents = "none";
  const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = String(title ?? ""); div.append(tag);
  if(sub){ const sp = document.createElement("span"); sp.className = "sub"; sp.textContent = String(sub); div.append(sp); }
  const o = new CSS2DObject(div); o.position.set(x, y, z); parent.add(o); return div;
}

/* ---- Texture PBR & Tờ nhiệm vụ ---- */
function questPaperTexture(j, rank){
  const c = document.createElement("canvas"); c.width = 192; c.height = 300; const g = c.getContext("2d");
  const r = rank(j);
  const bgMap = {new:"#fff8e7", want:"#ffefc2", applied:"#e0f6e4", skip:"#dcd7cc"};
  const colMap = {S:"#d7263d", A:"#6f42c1", B:"#2563c9", C:"#2f8e42"};
  g.fillStyle = bgMap[j.status] || "#fff8e7"; g.fillRect(0, 0, 192, 300);
  g.strokeStyle = colMap[r]; g.lineWidth = 6; g.strokeRect(4, 4, 184, 292);
  g.fillStyle = colMap[r]; g.fillRect(16, 18, 48, 48);
  g.fillStyle = "#ffffff"; g.font = "bold 32px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(r, 40, 44);
  g.fillStyle = "#7a4e00"; g.font = "bold 20px sans-serif"; g.textAlign = "left"; g.fillText(String(j.pay || "").slice(0, 14), 74, 44);
  g.fillStyle = "#d9cbb0"; g.fillRect(16, 80, 160, 3);
  g.fillStyle = "#1a2238"; g.font = "bold 19px sans-serif";
  const words = String(j.title_vi || j.title).split(/\s+/);
  let line = "", y = 112;
  for(const w of words){
    const test = line ? line + " " + w : w;
    if(g.measureText(test).width > 160 && line){ g.fillText(line, 16, y); y += 25; line = w; if(y > 235) break; }
    else line = test;
  }
  if(line && y <= 235) g.fillText(line, 16, y);
  g.fillStyle = "#5c5040"; g.font = "14px sans-serif"; g.fillText(String(j.why || "").slice(0, 22), 16, 272);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function masonryTexture(base, mortar, cols, rows){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = mortar; g.fillRect(0, 0, 256, 256);
  const bw = 256/cols, bh = 256/rows;
  for(let ry = 0; ry < rows; ry++){
    const off = (ry % 2) * (bw / 2);
    for(let cx = -1; cx <= cols; cx++){
      const shade = ((cx * 17 + ry * 31) % 15) - 7;
      g.fillStyle = base; g.fillRect(cx*bw + off + 2, ry*bh + 2, bw - 4, bh - 4);
      g.fillStyle = shade > 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"; g.fillRect(cx*bw + off + 2, ry*bh + 2, bw - 4, bh - 4);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function tileRoofTexture(c1, c2){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = c2; g.fillRect(0, 0, 256, 256);
  for(let y = 0; y < 256; y += 32) for(let x = 0; x < 256; x += 32){
    g.fillStyle = ((x + y) / 32) % 2 ? c1 : c2; g.beginPath(); g.arc(x + 16, y + 16, 15, 0, Math.PI, false); g.fill();
    g.fillStyle = c1; g.fillRect(x + 1, y, 30, 16);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 3); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function woodPlankTexture(c1, c2){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = c1; g.fillRect(0, 0, 256, 256); g.fillStyle = c2;
  for(let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 3);
  for(let i = 0; i < 40; i++){ g.fillStyle = "rgba(0,0,0,0.08)"; g.fillRect(0, (i * 19) % 256, 256, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function plasterTexture(c1, c2){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = c1; g.fillRect(0, 0, 256, 256);
  for(let i = 0; i < 320; i++){ g.fillStyle = i % 2 ? c2 : "rgba(255,255,255,0.25)"; g.fillRect((i * 73) % 256, (i * 137) % 256, 8, 5); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function waterNormalFallback(){
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  g.fillStyle = "rgb(128,128,255)"; g.fillRect(0, 0, 128, 128);
  for(let y = 0; y < 128; y += 8) for(let x = 0; x < 128; x += 8){
    g.fillStyle = `rgb(${Math.round(128 + Math.sin(x*.2 + y*.1)*35)},${Math.round(128 + Math.cos(y*.2 - x*.1)*35)},255)`; g.fillRect(x, y, 8, 8);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function radialTex(stops){
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, stops[0]); gr.addColorStop(.45, stops[1]); gr.addColorStop(1, stops[2]);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function waterFoamCanvas(){
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = "#94ebff"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 4;
  for(let y = 16; y < 256; y += 32){ g.beginPath(); for(let x = 0; x <= 256; x += 16){ const wy = y + Math.sin((x/256)*Math.PI*4 + y)*5; if(x === 0) g.moveTo(x, wy); else g.lineTo(x, wy); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4); return t;
}
function compassRoseTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d");
  const cx = 256, cy = 256;
  g.fillStyle = "#dfd4be"; g.beginPath(); g.arc(cx, cy, 248, 0, 7); g.fill();
  g.strokeStyle = "#b58b35"; g.lineWidth = 8; g.beginPath(); g.arc(cx, cy, 236, 0, 7); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 195, 0, 7); g.stroke();
  for(let i = 0; i < 8; i++){
    const a = i * Math.PI/4, R = i % 2 === 0 ? 190 : 120;
    g.fillStyle = i % 2 === 0 ? "#c72238" : "#223366";
    g.beginPath(); g.moveTo(cx + Math.cos(a)*R, cy + Math.sin(a)*R); g.lineTo(cx + Math.cos(a+.22)*38, cy + Math.sin(a+.22)*38); g.lineTo(cx, cy); g.closePath(); g.fill();
    g.fillStyle = i % 2 === 0 ? "#f2b83a" : "#4e649c";
    g.beginPath(); g.moveTo(cx + Math.cos(a)*R, cy + Math.sin(a)*R); g.lineTo(cx + Math.cos(a-.22)*38, cy + Math.sin(a-.22)*38); g.lineTo(cx, cy); g.closePath(); g.fill();
  }
  g.fillStyle = "#fff4db"; g.beginPath(); g.arc(cx, cy, 32, 0, 7); g.fill(); g.strokeStyle = "#b58b35"; g.lineWidth = 5; g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function magicCircleTexture(){
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d");
  const cx = 256, cy = 256; g.strokeStyle = "#ffffff";
  [232, 210, 146, 74].forEach((r, idx) => { g.lineWidth = idx === 0 ? 7 : idx === 2 ? 5 : 3; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI*2); g.stroke(); });
  g.lineWidth = 4;
  for(let k = 0; k < 2; k++){ g.beginPath(); for(let i = 0; i < 4; i++){ const a = (i*Math.PI/2) + (k*Math.PI/4), x = cx + Math.cos(a)*208, y = cy + Math.sin(a)*208; if(i === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.closePath(); g.stroke(); }
  for(let i = 0; i < 24; i++){ const a = (i/24)*Math.PI*2; g.lineWidth = i%3===0 ? 5 : 2; g.beginPath(); g.moveTo(cx+Math.cos(a)*212, cy+Math.sin(a)*212); g.lineTo(cx+Math.cos(a)*228, cy+Math.sin(a)*228); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function animeFaceTexture(eyeCol){
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  g.fillStyle = "#f8d4af"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "rgba(242,120,120,0.35)"; g.beginPath(); g.ellipse(26, 76, 11, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(102, 76, 11, 6, 0, 0, 7); g.fill();
  [38, 90].forEach(ex => {
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(ex, 56, 13, 16, 0, 0, 7); g.fill();
    g.fillStyle = eyeCol; g.beginPath(); g.ellipse(ex, 57, 9, 12, 0, 0, 7); g.fill();
    g.fillStyle = "#121521"; g.beginPath(); g.arc(ex, 58, 5, 0, 7); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ex - 4, 51, 3.5, 0, 7); g.fill(); g.beginPath(); g.arc(ex + 3, 62, 1.8, 0, 7); g.fill();
    g.strokeStyle = "#2b1d14"; g.lineWidth = 3.5; g.beginPath(); g.arc(ex, 55, 13, Math.PI*1.15, Math.PI*1.85); g.stroke();
  });
  g.strokeStyle = "#8a422b"; g.lineWidth = 3; g.beginPath(); g.arc(64, 84, 9, 0.2, Math.PI - 0.2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function drawVectorCrest(g, cx, cy, sc){
  g.save(); g.translate(cx, cy); g.scale(sc, sc);
  const gr = g.createLinearGradient(0, -50, 0, 50); gr.addColorStop(0, "#ffe074"); gr.addColorStop(.55, "#ff7a29"); gr.addColorStop(1, "#d7263d");
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, -48); g.bezierCurveTo(-24, -24, -36, -2, -32, 22); g.bezierCurveTo(-28, 40, -12, 48, 0, 52); g.bezierCurveTo(12, 48, 28, 40, 32, 22); g.bezierCurveTo(36, -2, 24, -24, 0, -48); g.fill();
  g.fillStyle = "#fff4cf"; g.beginPath(); g.moveTo(-16, -20); g.lineTo(-34, -40); g.lineTo(-24, -8); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(16, -20); g.lineTo(34, -40); g.lineTo(24, -8); g.closePath(); g.fill(); g.restore();
}
function crestReliefTexture(){ const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#3b1c12"; g.beginPath(); g.arc(128, 128, 114, 0, 7); g.fill(); g.strokeStyle = "#f2c14e"; g.lineWidth = 10; g.stroke(); drawVectorCrest(g, 128, 128, 1.8); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function bannerTexture(color){ const c = document.createElement("canvas"); c.width = 192; c.height = 256; const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 192, 224); g.beginPath(); g.moveTo(0, 224); g.lineTo(96, 256); g.lineTo(192, 224); g.fill(); g.fillStyle = "#f2c14e"; g.fillRect(0, 0, 192, 10); g.fillRect(8, 10, 6, 210); g.fillRect(178, 10, 6, 210); g.fillStyle = "#261614"; g.beginPath(); g.arc(96, 110, 64, 0, 7); g.fill(); g.strokeStyle = "#f2c14e"; g.lineWidth = 4; g.stroke(); drawVectorCrest(g, 96, 110, 1.0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function flagTexture(color){ const c = document.createElement("canvas"); c.width = 160; c.height = 96; const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 160, 96); g.fillStyle = "#f2c14e"; g.fillRect(0, 0, 160, 6); g.fillRect(0, 90, 160, 6); drawVectorCrest(g, 80, 48, 0.72); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function signTexture(text){ const c = document.createElement("canvas"); c.width = 1024; c.height = 176; const g = c.getContext("2d"); g.fillStyle = "#4d2a16"; g.fillRect(0, 0, 1024, 176); g.fillStyle = "#754726"; g.fillRect(10, 10, 1004, 156); g.fillStyle = "#ffd75e"; g.font = '800 100px "Grenze Gotisch", serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "#291206"; g.shadowOffsetY = 6; g.fillText(text, 512, 92, 960); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
