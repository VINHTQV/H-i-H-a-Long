// Thư viện ngoài (CDN) được tải động: nếu CDN lỗi, bảng việc và bàn tròn vẫn chạy.
let marked = null, DOMPurify = null;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* Dựng phần tử DOM không qua chuỗi HTML: dom("b", {className: "x", dataset: {k: 1}}, "chữ", con…). Chữ đi vào text node, không bao giờ thành HTML. */
const dom = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for(const [k, v] of Object.entries(props)){
    if(k === "dataset") Object.assign(el.dataset, v);
    else if(k === "style") el.setAttribute("style", v);
    else if(k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false).map(x => x instanceof Node ? x : String(x)));
  return el;
};
const tiIcon = cls => dom("i", {className: "ti " + cls});
const NAMES = {claude:"Claude", codex:"Codex", gemini:"Gemini", user:"Hội trưởng"};
const OWNER_NAME = {claude:"Claude", codex:"Codex", gemini:"Gemini", ban:"Hội trưởng", user:"Hội trưởng"};
const INIT = {claude:"C", codex:"Cx", gemini:"G"};
let lost = 0;
const HEALTH_LABEL = {ok:"Đang trực", unknown:"Chưa rõ", quota:"Hết lượt dùng", auth:"Mất đăng nhập", net:"Mất mạng", error:"Gặp lỗi", down:"Không phản hồi"};
let state = null, lastJson = "", lastDashKey = "", lastChatKey = "", lastMsgKey = "";
let tab = "quests", qFilter = "all", lastMsgCount = 0;
const drafts = {};
let toSel = JSON.parse(localStorage.getItem("toSel") || '["claude"]');
const PAGES = [["home","Tổng quan","ti-layout-dashboard"], ["jobs","Nhiệm vụ Upwork","ti-briefcase"], ["tasks","Việc hội","ti-checklist"],
               ["decisions","Sắc lệnh","ti-crown"], ["log","Nhật ký","ti-history"], ["reports","Báo cáo","ti-file-text"], ["aitasks","Task AI","ti-robot"],
               ["checkup","Kiểm tra máy","ti-stethoscope"], ["activity","Hoạt động","ti-activity"],
               ["coord","Điều phối","ti-sitemap"], ["phien","Phiên Claude","ti-users-group"]];   // "phien": chỉ nhóm Công ty
// Trang theo nhóm: Công ty không có Nhiệm vụ Upwork; Freelance không có Phiên Claude.
const pagesNow = () => PAGES.filter(([k]) => wsNow() === "congty" ? k !== "jobs" : k !== "phien");
let view = localStorage.getItem("view") === "world" ? "world" : "dash";
let uiTheme = localStorage.getItem("uiTheme") === "dark" ? "dark" : "light";
let dPage = PAGES.some(p => p[0] === localStorage.getItem("dPage")) ? localStorage.getItem("dPage") : "home";
const dF = {jobs:"open", tasks:"open", group:"all", mine:false, log:"all", ai:"todo"};
const dSearchQ = {jobs:"", tasks:"", log:"", reports:"", aitasks:""};
let mdFiles = null, flashId = null, homeReturn = null;
let checkData = null, checkBusy = false;
let actData = null;
const goalDraft = {title: "", desc: ""};   // h13: ô giao việc lớn, giữ chữ khi bảng vẽ lại
const SUB_ST = {todo:["Chờ","ti-clock"], doing:["Đang làm","ti-loader-2 spin"], review:["Chờ Claude duyệt","ti-eye-check"], redo:["Cần sửa","ti-arrow-back-up"],
  done:["Xong","ti-circle-check"], escalated:["Chờ anh quyết","ti-crown"]};
const GOAL_ST = {planning:"Claude đang chia việc", running:"Đang làm", review:"Chờ anh duyệt cuối", escalated:"Có việc chờ anh quyết", done:"Xong"};   // h6: sổ lượt chạy và bước agent đang làm
const RUN_ST = {running:["Đang làm","ti-loader-2 spin"], ok:["Xong","ti-circle-check"], busy:["App đang giữ luồng","ti-lock"],
  cut:["Bị ngắt","ti-player-stop"], quota:["Hết lượt","ti-battery-off"], auth:["Mất đăng nhập","ti-key-off"], net:["Mất mạng","ti-wifi-off"],
  down:["Không phản hồi","ti-clock-x"], error:["Lỗi","ti-alert-triangle"]};
async function loadActivity(){
  try{ actData = await api("/api/activity"); }
  catch(e){ if(!actData) toast("Không đọc được hoạt động: " + e.message); }
  if(view === "dash" && dPage === "activity") renderDash(true);
}
setInterval(() => { if(view === "dash" && dPage === "activity" && !document.hidden) loadActivity(); }, 3000);   // h3/h4: kết quả kiểm tra máy và danh sách bản sao lưu

/* ---------- Huy hiệu Hỏa Long (SVG sắc nét cho Studio + pixel art cho 3D) ---------- */
const CREST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="fg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff6b3d"/><stop offset="55%" stop-color="#d7263d"/><stop offset="100%" stop-color="#9e1427"/>
    </linearGradient>
    <linearGradient id="gg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffe074"/><stop offset="100%" stop-color="#f29b2e"/>
    </linearGradient>
  </defs>
  <path d="M32 4C22 14 14 23 14 35c0 11 8 21 18 23 10-2 18-12 18-23 0-12-8-21-18-31z" fill="url(#fg)"/>
  <path d="M22 16l-7-9 3 13zm20 0l7-9-3 13z" fill="url(#gg)"/>
  <path d="M32 16c-6 7-10 13-10 21 0 6 4 12 10 14 6-2 10-8 10-14 0-8-4-14-10-21zm0 11c3 4 5 7 5 11 0 3-2 6-5 7-3-1-5-4-5-7 0-4 2-7 5-11z" fill="url(#gg)"/>
  <circle cx="27" cy="31" r="2.2" fill="#181b26"/><circle cx="37" cy="31" r="2.2" fill="#181b26"/>
</svg>`;
const crestURL = "data:image/svg+xml;utf8," + encodeURIComponent(CREST_SVG);

const DRAGON = [
  "......h.....h...",
  ".....hR....hR...",
  ".....RR...RRR...",
  "....RRRRRRRR....",
  "...RRrrrrrrRR...",
  "..RRrrrrkkrrRR..",
  "..RrrrrrkYrrrRR.",
  ".RRrrrrrrrrrrrRR",
  ".RrrrrrrrrrrrrrR",
  ".RrrrrrrrRwRwRw.",
  ".RRrrrrrR...oyYy",
  "..RrrrrrRwRw.oyY",
  "..RRrrrrrRRR.oy.",
  "...RRrrrrRR...o.",
  "....RRRRRR......",
  "......RR........"];
const PAL = {R:"#9c1c1c", r:"#e5402a", o:"#ff8a1f", y:"#ffd23f", Y:"#fff3c4", k:"#1b1b1b", w:"#ffffff", h:"#f4e1b5"};
function dragonCanvas(size, bg){
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), px = size / 20, off = px * 2;
  if(bg){ g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  DRAGON.forEach((row, y) => [...row.padEnd(16, ".")].forEach((ch, x) => {
    if(PAL[ch]){ g.fillStyle = PAL[ch]; g.fillRect(off + x*px, off + y*px, Math.ceil(px), Math.ceil(px)); }
  }));
  return c;
}
const logoURL = dragonCanvas(160).toDataURL();
$("#logoImg").src = crestURL; $("#charterLogo").src = crestURL; $("#dLogo").src = crestURL;
document.querySelector("link[rel=icon]")?.remove();
const fav = document.createElement("link"); fav.rel = "icon"; fav.href = crestURL; document.head.appendChild(fav);
/* Nhóm Công ty (07/12): logo riêng web/logo_hoi.png (ảnh Hội trưởng gửi, không đưa lên git công khai).
   Không có file thì giữ huy hiệu vẽ sẵn. */
let crestTried = false;
function tryOwnCrest(){
  if(crestTried || wsNow() !== "congty") return;
  crestTried = true;
  const im = new Image();
  im.onload = () => { ["#logoImg", "#charterLogo", "#dLogo"].forEach(s => { const el = $(s); if(el) el.src = im.src; }); fav.href = im.src; };
  im.src = "/logo_hoi.png";
}

function applyUiTheme(t){
  uiTheme = t === "dark" ? "dark" : "light";
  localStorage.setItem("uiTheme", uiTheme);
  document.body.dataset.uiTheme = uiTheme;
  const btn = $("#dThemeBtn");
  if(btn){
    btn.innerHTML = `<i class="ti ${uiTheme === "dark" ? "ti-sun" : "ti-moon"}"></i>`;
    btn.title = uiTheme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối";
  }
}
applyUiTheme(uiTheme);

/* ---------- API ---------- */
async function api(path, body){
  const r = await fetch(path, body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {cache:"no-store"});
  if(!r.ok) throw new Error((await r.json().catch(()=>({}))).error || r.status);
  return r.json();
}
function toast(t){ const el=$("#toast"); el.querySelector("span").textContent=t; el.classList.add("show"); clearTimeout(toast.h); toast.h=setTimeout(()=>el.classList.remove("show"),1900); }
async function act(body, msg){
  try{ apply(await api("/api/action", body)); toast(msg || "Đã truyền lệnh tới thành viên"); return true; }
  catch(e){ toast("Không gửi được: " + e.message); return false; }
}
const fmtTime = t => t ? new Date(t).toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"}) : "";
const fitOf = j => { const n = Math.round(Number(j?.fit)); return n >= 1 && n <= 5 ? n : 0; };
function rank(j){
  const nums = (j.pay.match(/\d+/g) || []).map(Number), max = nums.length ? Math.max(...nums) : 0;
  if(j.fit >= 5 && max >= 40) return "S";
  return j.fit >= 5 ? "A" : j.fit >= 4 ? "B" : "C";
}
const recipients = () => toSel.length ? toSel : ["claude"];

/* ---------- Markdown ---------- */
const md = t => marked && DOMPurify ? DOMPurify.sanitize(marked.parse(String(t ?? ""))) : esc(t).replace(/\n/g, "<br>");
Promise.all([import("marked"), import("dompurify")]).then(([mk, dp]) => {
  marked = mk.marked; DOMPurify = dp.default;
  marked.setOptions({gfm:true, breaks:true});
  DOMPurify.addHook("afterSanitizeAttributes", n => { if(n.tagName === "A"){ n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener"); } });
  if(state){ lastJson = ""; lastDashKey = ""; lastChatKey = ""; apply(state); }
}).catch(err => console.warn("Không tải được thư viện markdown, bàn tròn hiện chữ thường", err));
const MD_PATH = /(?:[A-Za-z]:[\\/])?[^\s`"'<>|*?()\[\]:]*[\w\-]\.md\b/g;
// Cùng một tệp hay được nhắc theo nhiều cách (E:\a\b.md, /E:/a/b.md, file:///E:/a/b.md, a/b.md): gộp lại, mỗi tệp một nút.
const mdKey = x => String(x).replace(/^file:\/+/i, "").replace(/\\/g, "/").replace(/^\/+(?=[a-z]:)/i, "").toLowerCase();
function mdLinks(t){
  const all = String(t).match(MD_PATH) || [], keys = [], seen = [];
  for(const x of all){
    const k = mdKey(x);
    if(keys.some(o => o === k || o.endsWith("/" + k) || k.endsWith("/" + o))){
      const i = keys.findIndex(o => k.endsWith("/" + o));   // giữ bản đầy đủ hơn
      if(i >= 0){ keys[i] = k; seen[i] = x; }
      continue;
    }
    keys.push(k); seen.push(x);
  }
  seen.splice(6);
  const names = seen.map(x => x.split(/[\\/]/).pop());
  const label = (x, i) => names.filter(n => n === names[i]).length > 1 ? x.split(/[\\/]/).filter(p => !["bao_cao", "nhap"].includes(p)).slice(-2).join("/") : names[i];   // trùng tên thì kèm thư mục (gemini/h9.md)
  return seen.length ? `<div class="mdfiles">${seen.map((x, i) => `<button class="mdf" data-md="${esc(x)}" title="${esc(x)}"><i class="ti ti-file-text"></i>${esc(label(x, i))}</button>`).join("")}</div>` : "";
}
async function openMd(path){
  try{
    const r = await api("/api/md?path=" + encodeURIComponent(path));
    $("#mdTitle").textContent = r.path; $("#mdBody").innerHTML = md(r.text); $("#mdBody").scrollTop = 0;
    $("#mdView").classList.remove("hide");
  }catch(e){ toast("Không mở được: " + e.message); }
}
async function openMdLib(){
  try{
    const r = await api("/api/mdlist");
    $("#mdTitle").textContent = "Thư viện báo cáo (" + r.files.length + " file)";
    $("#mdBody").innerHTML = r.files.length ? `<p class="lead">File .md trong thư mục ${wsNow() === "congty" ? "Hội quán" : "freelancers"}, file mới sửa nằm trên.</p><div class="mdlib">${r.files.map(f => `<button class="mdf" data-md="${esc(f.path)}"><i class="ti ti-file-text"></i><span>${esc(f.path)}</span><small>${new Date(f.mtime*1000).toLocaleString("vi-VN",{dateStyle:"short",timeStyle:"short"})}</small></button>`).join("")}</div>` : "<p>Chưa có file .md nào.</p>";
    $("#mdView").classList.remove("hide");
  }catch(e){ toast("Không đọc được thư viện: " + e.message); }
}

/* ---------- Bảng bên trái (chế độ 3D) ---------- */
function renderLeft(){
  document.querySelectorAll("#leftBody .note input").forEach(i => drafts[i.dataset.id] = i.value);
  const focused = document.activeElement?.closest?.("#leftBody") && document.activeElement?.dataset?.id ? document.activeElement.dataset.id : null;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === tab));
  const pend = state.decisions.filter(d => !d.choice).length;
  $("#decN").textContent = pend || ""; $("#decN").style.display = pend ? "" : "none";
  const B = $("#leftBody"), prevScroll = B.scrollTop;
  if(tab === "quests"){
    const order = {S:0, A:1, B:2, C:3};
    const list = state.jobs.filter(j => qFilter === "all" || (qFilter === "S" ? rank(j) === "S" : j.status === qFilter))
      .sort((a, b) => order[rank(a)] - order[rank(b)]);
    const stamp = {want:'<span class="stamp want">Đã nhận</span>', applied:'<span class="stamp applied">Đã nộp đơn</span>', skip:'<span class="stamp skip">Bỏ qua</span>'};
    B.innerHTML = `<h2 class="fantasy">Bảng nhiệm vụ</h2><p class="lead">Nhiệm vụ từ khách hàng Upwork. Hạng S để riêng trên ban công tầng 2 của hội quán.</p>
      <div class="filter">${[["all","Tất cả"],["S","Hạng S"],["want","Đã nhận"],["applied","Đã nộp đơn"],["skip","Bỏ qua"]].map(([k,v]) =>
        `<button class="fbtn ${qFilter===k?"on":""}" data-qf="${k}">${v}</button>`).join("")}</div>` +
      (list.length ? list.map(j => { const r = rank(j); return `
      <div class="quest ${j.status==="skip"?"skip":""}">
        <div class="rank ${r}">${r}</div>
        <h3><a href="${jobURL(j)}" target="_blank" rel="noopener" title="Mở trên Upwork">${esc(j.title_vi || j.title)}</a> ${stamp[j.status]||""}</h3>
        <div class="en">${esc(j.title)}</div>
        <div class="qmeta"><span class="reward"><i class="ti ti-coin" style="font-size:14px;vertical-align:0"></i>${esc(j.pay)}</span>${j.level?`<span class="why">· ${esc(j.level)}</span>`:""}<span class="why">· ${esc(j.why)}</span></div>
        <div class="qact">
          <button class="b ${j.status==="want"?"on":""}" data-job="${j.id}" data-st="want"><i class="ti ti-hand-grab"></i>Nhận nhiệm vụ</button>
          <button class="b g ${j.status==="applied"?"on g":""}" data-job="${j.id}" data-st="applied"><i class="ti ti-send"></i>Đã nộp đơn</button>
          <button class="b k ${j.status==="skip"?"on k":""}" data-job="${j.id}" data-st="skip">Bỏ qua</button>
          <button class="b main" data-prop="${j.id}"><i class="ti ti-sparkles"></i>Soạn proposal</button>
        </div>
      </div>`; }).join("") : `<p class="lead">Chưa có nhiệm vụ ở mục này.</p>`);
  } else if(tab === "decrees"){
    B.innerHTML = `<h2 class="fantasy">Sắc lệnh Hội trưởng</h2><p class="lead">Những việc chỉ Hội trưởng được quyết. Bấm chọn là cả hội nhận được ngay.</p>` +
      state.decisions.map(decreeCard).join("");
  } else {
    const groups = [["Hội quán","ti-building-castle"],["Upwork","ti-briefcase"],["Portfolio","ti-photo"],["LinkedIn","ti-brand-linkedin"]];
    B.innerHTML = `<h2 class="fantasy">Việc hội</h2><p class="lead">Bấm ô vuông để đổi: chưa làm → đang làm → xong.</p>` + groups.map(([g, ic]) => {
      const ts = state.tasks.filter(t => t.group === g), done = ts.filter(t => t.status === "done").length;
      return `<div class="group"><h3><i class="ti ${ic}"></i>${g}<span class="cnt">${done}/${ts.length}</span></h3><div class="prog"><i style="width:${Math.round(done/ts.length*100)}%"></i></div>
        ${ts.map(t => `<div class="task ${t.status}"><button class="cb" data-task="${t.id}" aria-label="Đổi trạng thái">${t.status==="done"?'<i class="ti ti-check"></i>':t.status==="doing"?'<i class="ti ti-dots" style="color:#b86a00"></i>':""}</button>
          <div class="tt">${esc(t.title)}<span class="who ${esc(t.owner)}">${esc(OWNER_NAME[t.owner] || "Hội trưởng")}</span></div>
          ${t.status!=="done"?`<button class="ask" data-asktask="${t.id}" title="Soạn lệnh giao việc"><i class="ti ti-message-2"></i></button>`:""}</div>`).join("")}</div>`;
    }).join("");
  }
  B.scrollTop = prevScroll;
  if(focused){ const el = B.querySelector(`.note input[data-id="${CSS.escape(focused)}"]`); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
}

function renderHud(){
  const g = state.guild;
  $("#gName").textContent = g ? "Hội quán " + g.name : "Hội quán";
  $("#gMotto").textContent = (g?.motto ? "“" + g.motto + "” · " : "") + "Hội trưởng: Trần Quốc Vinh";
  const want = state.jobs.filter(j => j.status === "want").length, applied = state.jobs.filter(j => j.status === "applied").length;
  const pend = state.decisions.filter(d => !d.choice).length, done = state.tasks.filter(t => t.status === "done").length;
  const CT = wsNow() === "congty";   // Công ty: đếm phiên Claude thay cho nhiệm vụ Upwork, bỏ Connects
  const chip = (ic, ...kids) => dom("div", {className: "chip"}, tiIcon(ic), ...kids);
  const pm = (d, label, ic) => dom("button", {className: "pm", dataset: {conn: d}, "aria-label": label}, tiIcon(ic));
  $("#chips").replaceChildren(
    CT ? chip("ti-users-group", "Phiên đang làm ", dom("b", {}, `${phList.filter(s => s.status === "dang_lam").length}/${phList.length}`))
       : chip("ti-clipboard-list", "Nhận ", dom("b", {}, want), " · nộp ", dom("b", {}, applied)),
    chip("ti-crown", "Sắc lệnh chờ ", dom("b", {}, pend)),
    chip("ti-checklist", "Việc xong ", dom("b", {}, `${done}/${state.tasks.length}`)),
    ...(CT ? [] : [chip("ti-diamond", "Connects ", dom("b", {}, state.connects), pm("-1", "Bớt", "ti-minus"), pm("1", "Thêm", "ti-plus"))]));
}

/* ---------- Bàn tròn (chat) ---------- */
/* Kênh (h12): "roundtable" = bàn tròn; tên agent = chat riêng Hội trưởng ↔ agent đó, lịch sử tách hẳn khỏi bàn tròn */
const CHANNELS = ["roundtable", "claude", "codex", "gemini"];
const chOf = m => m.dm || "roundtable";
const inputPh = $("#input").placeholder;
let curCh = CHANNELS.includes(localStorage.getItem("chatCh")) ? localStorage.getItem("chatCh") : "roundtable";
const inCh = (m, ch) => chOf(m) === ch;
const unreadIn = ch => state ? state.messages.filter(m => m.from !== "user" && inCh(m, ch) && (m.id || 0) > (seenMap[ch] || 0)).length : 0;
function renderChannels(){
  const chs = [["roundtable","Bàn tròn","ti-messages"], ["claude","Claude","ti-lock"], ["codex","Codex","ti-lock"], ["gemini","Gemini","ti-lock"]];
  $("#channels").innerHTML = chs.map(([k, lbl, ic]) => { const n = k === curCh && panels.right ? 0 : unreadIn(k);
    return `<button type="button" role="tab" aria-selected="${k === curCh}" class="chbtn ${k === curCh ? "on" : ""}" data-ch="${k}" title="${k === "roundtable" ? "Kênh chung của cả hội quán" : "Chat riêng anh ↔ " + NAMES[k] + ": thành viên khác không thấy, lịch sử tách khỏi bàn tròn"}"><i class="ti ${ic}"></i>${lbl}${n ? `<span class="chn">${n > 99 ? "99+" : n}</span>` : ""}</button>`;
  }).join("");
}
function setCh(ch){
  if(!CHANNELS.includes(ch) || ch === curCh) return;
  curCh = ch; localStorage.setItem("chatCh", ch);
  $("#right").classList.toggle("dmmode", ch !== "roundtable");
  $("#right .rhead-meta h2").textContent = ch === "roundtable" ? "Bàn tròn hội quán" : "Chat riêng · " + NAMES[ch];
  lastMsgCount = -1; hideDraftHint(); closeAt();
  if(state){ renderMembers(); renderChat(); markRead(); renderFab(); }
  renderChannels();
  $("#input").placeholder = ch === "roundtable" ? inputPh : `Nhắn riêng cho ${NAMES[ch]}…`;
}

function renderMembers(){
  const av = state.available || {};
  const hl = state.health || {};
  $("#members").innerHTML = Object.keys(INIT).map(a => { const h = hl[a] || {status:"ok"};
    return `<button class="mem ${toSel.includes(a)?"on":""} ${av[a]?"":"off"}" data-to="${a}" title="${esc(HEALTH_LABEL[h.status]||h.status)}${h.note?" – "+esc(h.note):""}"><span class="face ${a}">${INIT[a]}</span>${NAMES[a]}<span class="hdot ${esc(h.status)}"></span>${av[a]?"":" <small>chưa cài</small>"}</button>`; }).join("")
    + `<button class="mem all" data-to="all">Cả hội</button>`;
  previewTo();
}
function renderChat(){
  const box = $("#msgs"), atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60, msgs = state.messages.filter(m => inCh(m, curCh));
  box.innerHTML = msgs.map(m => {
    if(m.from === "user"){
      const isAct = m.kind && m.kind !== "ask", to = m.to || ["claude"], seen = m.seen_by || (m.seen ? ["claude"] : []);
      return `<div class="row me"><div class="bub ${isAct?"act":""}"><span class="nm user">Hội trưởng</span><div class="mdc">${md(m.text)}</div>${filesHtml(m.files)}${mdLinks(m.text)}<span class="t">${fmtTime(m.time)} · tới ${esc(to.map(a => NAMES[a] + (seen.includes(a) ? " ✓" : "")).join(", "))}</span></div></div>`;
    }
    if(m.from === "system" && m.kind === "debate") return `<div class="sys debate"><i class="ti ti-swords"></i><span><b>Trọng tài</b> · ${esc(m.text)}<span class="t">${fmtTime(m.time)}</span></span></div>`;
    if(m.from === "system") return `<div class="sys ${esc(m.status)}"><i class="ti ${m.status==="ok"?"ti-circle-check":"ti-alert-triangle"}"></i><span><b>Trạm canh</b> · ${esc(m.text)}<span class="t">${fmtTime(m.time)}</span></span></div>`;
    const priv = m.audience ? ` <span class="viaat" title="Chỉ Hội trưởng và ${esc([...new Set([m.from, ...m.audience])].map(a => NAMES[a]).join(", "))} thấy tin này">riêng</span>` : "";
    return `<div class="row"><span class="face ${esc(m.from)}">${INIT[m.from]||"?"}</span><div class="bub"><span class="nm ${esc(m.from)}">${esc(NAMES[m.from]||m.from)}${m.to ? ` → ${esc(m.to.map(a => NAMES[a]).join(", "))}` : ""}${priv}</span><div class="mdc">${md(m.text)}</div>${filesHtml(m.files)}${mdLinks(m.text)}${fixesHtml(m)}<span class="t">#${m.id} · ${fmtTime(m.time)}${curCh === "roundtable" ? ` · <button type="button" class="lnk chk" data-check="${m.id}" title="Nhờ thành viên khác kiểm tin này, sai thì đánh dấu Sửa sai">Nhờ kiểm</button>` : ""}</span></div></div>`;
  }).join("");
  if(!msgs.length && curCh !== "roundtable") box.innerHTML = `<p class="empty dmempty"><i class="ti ti-lock"></i>Chat riêng giữa anh và ${esc(NAMES[curCh])}. Codex, Gemini và Claude không thấy kênh của nhau; tin ở đây không hiện trên bàn tròn.</p>`;
  [...waitingSet(curCh)].forEach(a => box.innerHTML += `<div class="typing"><span class="face ${a}">${INIT[a]}</span><i class="ti ti-loader-2 spin"></i>${NAMES[a]} đang soạn…</div>`);
  highlightAt(box);
  if(atBottom || msgs.length !== lastMsgCount) box.scrollTop = box.scrollHeight;
  lastMsgCount = msgs.length;
}
/* h8: tin bị thành viên khác (hoặc chính người viết) đánh dấu sai */
function fixesHtml(m){
  if(!m.corrections?.length) return "";
  return `<div class="fixes">${m.corrections.map(c => `<div class="fix"><i class="ti ti-alert-triangle"></i><span><b>${esc(NAMES[c.by] || c.by)} sửa sai:</b> ${esc(c.reason)}${c.evidence ? ` <em>(bằng chứng: ${esc(c.evidence)})</em>` : ""}</span></div>`).join("")}</div>`;
}
function askCheck(id){
  const m = state?.messages.find(x => x.id === id); if(!m) return;
  const who = m.from === "codex" ? "gemini" : "codex";
  prepareDraftAsk(`@${NAMES[who]} kiểm tin #${id} của ${NAMES[m.from] || m.from}: có chỗ nào sai hoặc thiếu không? Sai thì ghi một dòng «SỬA SAI #${id}: lý do | bằng chứng: …».`, who,
    `Nhờ ${NAMES[who]} kiểm tin #${id}. Sửa lời nếu cần rồi nhấn Gửi.`);
}
async function startDebate(){
  const el = $("#input"), t = el.value.trim();
  if(!t){ toast("Gõ câu hỏi cần tranh luận vào ô nhập trước"); el.focus(); return; }
  try{ apply(await api("/api/debate", {text: t})); el.value = ""; el.style.height = ""; toast("Đã mở tranh luận: Codex và Gemini trả lời, rồi phản biện nhau"); }
  catch(e){ toast("Không mở được tranh luận: " + e.message); }
}
function waitingSet(ch){   // không truyền ch: mọi kênh (cảnh 3D)
  const chs = ch ? [ch] : CHANNELS, w = new Set();
  Object.entries(state.typing || {}).forEach(([k, v]) => { if(v && (!ch || v === ch || (v === true && ch === "roundtable"))) w.add(k); });
  for(const c of chs){
    const last = [...state.messages].reverse().find(m => m.from === "user" && inCh(m, c));
    if(last){ const seen = last.seen_by || (last.seen ? ["claude"] : []); (last.to || ["claude"]).forEach(a => { if(!seen.includes(a)) w.add(a); }); }
  }
  return w;
}
function toggleTo(a){
  if(a === "all") toSel = Object.keys(INIT).filter(k => state.available?.[k]);
  else { toSel = toSel.includes(a) ? toSel.filter(x => x !== a) : [...toSel, a]; if(!toSel.length) toSel = [a]; }
  localStorage.setItem("toSel", JSON.stringify(toSel)); renderMembers(); world?.syncSelection();
}

function showDraftHint(msg){
  $("#draftHintText").textContent = msg;
  $("#draftHint").classList.remove("hide");
}
function hideDraftHint(){ $("#draftHint").classList.add("hide"); }
function prepareDraftAsk(text, suggestedRecipient, hintMsg){
  setCh("roundtable");
  const picked = !suggestedRecipient || state?.available?.[suggestedRecipient];
  if(!picked) hintMsg = "";   // gợi ý không khả dụng: báo đúng người nhận thật
  if(suggestedRecipient && state?.available?.[suggestedRecipient]){
    toSel = [suggestedRecipient];
    localStorage.setItem("toSel", JSON.stringify(toSel));
  }
  setPanel("right", true, {focusInput: true});
  renderMembers();
  world?.syncSelection();
  const el = $("#input"), cur = el.value.trim();
  el.value = cur && cur !== text ? cur + "\n\n" + text : text;   // đang gõ dở thì nối thêm, không ghi đè
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 130) + "px";
  closeAt();
  const to = previewTo();
  showDraftHint(hintMsg || `Lệnh nháp đã điền — sẽ gửi tới ${to.map(a => NAMES[a]).join(", ")}. Kiểm tra rồi nhấn Gửi.`);
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
}

/* ---------- Lập hội quán ---------- */
const COLORS = ["#d7263d","#f28a2e","#2f6fdf","#7b4fd6","#1f9e6e","#1d2b53"];
let pickColor = COLORS[0];
function renderSwatches(){ $("#swatches").innerHTML = COLORS.map(c => `<button class="sw ${c===pickColor?"on":""}" style="background:${c}" data-sw="${c}" aria-label="Màu ${c}"></button>`).join(""); }
renderSwatches();
$("#found").onclick = () => {
  const name = $("#fName").value.trim();
  if(!name){ $("#fErr").textContent = "Nhập tên hội quán trước"; $("#fName").focus(); return; }
  act({kind:"guild", name, motto:$("#fMotto").value.trim(), color:pickColor, emblem:"dragon"}, "Hội quán đã được lập!");
  $("#charter").classList.add("hide");
};
$("#fName").addEventListener("input", () => $("#fErr").textContent = "");

/* ---------- Đồng bộ (tách cập nhật để không phá cuộn/bộ lọc) ---------- */
function apply(s){
  const j = JSON.stringify(s); if(j === lastJson) return;
  lastJson = j; state = s;
  // Gắn nhóm ngay khi có dữ liệu (mở thẳng vào cảnh 3D thì renderDash chưa chạy: nút nhanh, logo phải đúng nhóm)
  document.body.classList.toggle("ws-congty", wsNow() === "congty");
  tryOwnCrest();
  if(!s.guild) $("#charter").classList.remove("hide");
  $("#dSyncTime").textContent = fmtTime(new Date().toISOString());

  const dashKey = JSON.stringify({goals:s.goals, guild:s.guild, connects:s.connects, jobs:s.jobs, tasks:s.tasks, decisions:s.decisions, health:s.health, available:s.available,
    ai: s.messages.filter(m => m.from === "user").map(m => [m.seq, m.seen_by, m.ai_done]), typing:s.typing});
  const msgKey = s.messages.length + ":" + (s.messages.at(-1)?.id || 0);
  const chatKey = JSON.stringify({messages:s.messages, typing:s.typing, health:s.health, available:s.available});

  renderHud(); renderWatch(); previewTo();
  if(view === "dash"){
    if(dashKey !== lastDashKey){
      lastDashKey = dashKey; lastMsgKey = msgKey;
      renderDash(true);
    } else if(msgKey !== lastMsgKey){
      lastMsgKey = msgKey;
      if(dPage === "home" && $("#homeRecentFeed")){
        const recent = state.messages.filter(m => m.from !== "system").slice(-6).reverse();
        $("#homeRecentFeed").innerHTML = recent.map(feedRow).join("") || '<p class="empty">Chưa có hoạt động.</p>';
      } else if(dPage === "log" || dPage === "aitasks"){
        renderDash(true);
      }
    }
  } else if(dashKey !== lastDashKey){
    lastDashKey = dashKey;
    renderLeft();
  }

  if(chatKey !== lastChatKey){
    lastChatKey = chatKey;
    renderMembers();
    renderChat();
  }
  if(!seenId) markRead(true); else if(panels.right) markRead();
  renderChannels();
  renderFab();
  world?.sync(state);
  if(!gfxReady){ gfxReady = true; showGfxOff(); if(gfxOff()) world?.setPaused(true); }   // g3.2: biết nhóm (Công ty) mới áp Tắt 3D
}
let gfxReady = false;

async function poll(manual){
  try{
    apply(await api("/api/state"));
    if(lost){ lost = 0; $("#lostBar").classList.add("hide"); toast("Đã kết nối lại hội quán"); }
    const bad = Object.entries(state.health || {}).filter(([, h]) => !["ok","unknown"].includes(h.status)).map(([k]) => NAMES[k]);
    $("#dot").classList.toggle("off", bad.length > 0); $("#dot").classList.toggle("warn", bad.length > 0);
    $("#liveText").textContent = bad.length ? "Sự cố: " + bad.join(", ") : "Cả hội đang trực";
    if(manual) toast("Đã làm mới dữ liệu");
  } catch(e){
    lost++; $("#dot").classList.add("off"); $("#liveText").textContent = "Mất kết nối server";
    if(lost === 2) $("#lostBar").classList.remove("hide");
  }
  $("#dDot").className = $("#dot").className;
  $("#dLive").textContent = $("#liveText").textContent;
  $("#dLiveWrap").title = $("#liveText").textContent;
  if(!manual) setTimeout(() => poll(false), 1500);
}

document.addEventListener("click", async e => {
  if(!e.target.closest("#thMenu,[data-ui=theme],[data-sc=theme]")) toggleThemeMenu(false);
  if(!e.target.closest("#atMenu,#atBtn,#input")) closeAt();
  if(document.body.classList.contains("usage-open") && !e.target.closest("#usage,#dUsageBtn")) toggleUsagePop(false);
  const b = e.target.closest("button"); if(!b) return;
  if(b.id === "draftHintClose"){ hideDraftHint(); return; }
  if(b.dataset.sw){ pickColor = b.dataset.sw; renderSwatches(); return; }
  if(b.dataset.md){ openMd(b.dataset.md); return; }
  if(b.id === "mdLib" || b.dataset.lib){ openMdLib(); return; }
  if(b.id === "mdClose"){ $("#mdView").classList.add("hide"); return; }
  if(b.dataset.cam){ world?.fly(b.dataset.cam); return; }
  if(b.dataset.ui){ ui(b.dataset.ui); return; }
  if(b.dataset.theme){ pickTheme(b.dataset.theme); return; }
  if(b.dataset.gfx){ pickGfx(b.dataset.gfx); return; }
  if(b.dataset.sc){ sc(b.dataset.sc); return; }
  if(b.dataset.at){ insertMention(b.dataset.at); return; }
  if(b.id === "atBtn"){ atButton(); return; }
  if(b.dataset.close){ $("#" + b.dataset.close).classList.add("hide"); return; }
  if(b.dataset.pal){ runPal(Number(b.dataset.pal)); return; }
  if(b.id === "dSearch"){ openPalette(); return; }
  if(b.dataset.ws){ if(b.dataset.ws !== wsNow()) goWs(b.dataset.ws); return; }
  if(b.dataset.ch){ setCh(b.dataset.ch); $("#input").focus(); return; }
  if(!state) return;
  if(dashClick(b)) return;
  if(b.dataset.tab){ tab = b.dataset.tab; setPanel("left", true); renderLeft(); }
  else if(b.dataset.qf){ qFilter = b.dataset.qf; renderLeft(); }
  else if(b.dataset.dec){ const d = state.decisions.find(x => x.id === b.dataset.dec); const inp = b.closest(".decree")?.querySelector(".note input"); const note = (inp?.value || drafts[d.id] || "").trim();   // ô trống thì giữ ghi chú đã lưu
    act({kind:"decide", id:d.id, value:b.dataset.val, ...(note ? {note} : {})}, "Sắc lệnh đã ban").then(ok => { if(ok) drafts[d.id] = ""; }); }
  else if(b.dataset.note){ const id = b.dataset.note, d = state.decisions.find(x => x.id === id), inp = b.closest(".decree")?.querySelector(".note input");
    if(!inp || !inp.value.trim()){ inp?.focus(); toast("Nhập ghi chú trước"); return; }
    const note = inp.value.trim(); act({kind:"decide", id, value:d.choice, note}).then(ok => { if(ok){ drafts[id] = ""; inp.value = ""; } }); }
  else if(b.id === "jmClose"){ closeJobDetail(); return; }
  else if(b.id === "jmPrev"){ stepJobDetail(-1); return; }
  else if(b.id === "jmNext"){ stepJobDetail(1); return; }
  else if(b.dataset.jobdetail){ openJobDetail(b.dataset.jobdetail); return; }
  else if(b.dataset.openfolder){ api("/api/openfolder", {id: b.dataset.openfolder, sub: b.dataset.sub || ""}).then(() => toast("Đã mở thư mục trong Explorer")).catch(e => toast("Không mở được: " + e.message)); return; }
  else if(b.dataset.mkfolder){ const id = b.dataset.mkfolder; if(await act({kind:"jobfolder", id}, "Đã tạo thư mục dự án")) openJobDetail(id); return; }
  else if(b.dataset.job){ const j = state.jobs.find(x => x.id === b.dataset.job); await act({kind:"job", id:j.id, status: j.status === b.dataset.st ? "new" : b.dataset.st}); if(activeJobId === j.id && !$("#jobModal").classList.contains("hide")) openJobDetail(j.id); }
  else if(b.dataset.prop){
    const j = state.jobs.find(x => x.id === b.dataset.prop);
    closeJobDetail();
    prepareDraftAsk(
      `Viết proposal tiếng Anh cho nhiệm vụ hạng ${rank(j)} «${j.title_vi || j.title}» – ${j.title} (${j.pay}, hợp vì: ${j.why}).`,
      "claude",
      `Đã chọn gợi ý Claude để soạn proposal cho «${j.title_vi || j.title}» — kiểm tra rồi nhấn Gửi.`
    );
  }
  else if(b.dataset.task){ const t = state.tasks.find(x => x.id === b.dataset.task); act({kind:"task", id:t.id, status:{todo:"doing", doing:"done", done:"todo"}[t.status] || "todo"}); }
  else if(b.dataset.asktask){
    const t = state.tasks.find(x => x.id === b.dataset.asktask);
    const sug = ["claude","codex","gemini"].includes(t.owner) ? t.owner : null;
    prepareDraftAsk(
      `Giúp Hội trưởng việc [${t.group}] (${t.id}) «${t.title}».`,
      sug,
      sug ? `Đã chọn ${NAMES[sug]} theo người phụ trách thẻ ${t.id} — kiểm tra rồi nhấn Gửi.` : `Kiểm tra "Gửi tới" bên trên rồi nhấn Gửi cho thẻ ${t.id}.`
    );
  }
  else if(b.dataset.conn){ act({kind:"connects", value: state.connects + Number(b.dataset.conn)}, "Đã cập nhật Connects"); }
  else if(b.dataset.to){ toggleTo(b.dataset.to); }
  else if(b.dataset.debate){ startDebate(); }
  else if(b.dataset.check){ askCheck(Number(b.dataset.check)); }
  else if(b.dataset.q){ const el = $("#input"); el.value = b.dataset.q.replace("{connects}", state.connects); el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 130) + "px"; el.focus(); previewTo(); }
});

$("#chatBackdrop").addEventListener("click", () => setPanel("right", false, {restoreFocus: true}));
$("#mdView").addEventListener("click", e => { if(e.target.id === "mdView") $("#mdView").classList.add("hide"); });
$("#jobModal").addEventListener("click", e => { if(e.target.id === "jobModal") closeJobDetail(); });
$("#help").addEventListener("click", e => { if(e.target.id === "help") $("#help").classList.add("hide"); });
document.addEventListener("keydown", e => { if(e.key === "Enter" && e.target.matches(".note input")) e.target.closest(".decree")?.querySelector(`[data-note]`)?.click(); });

async function send(){
  const el = $("#input"), t = el.value.trim();
  if(pending.some(f => !f.url)) return toast("Đợi tệp tải lên xong đã");
  if(!t && !pending.length) return;
  const files = pending.map(({name, url}) => ({name, url}));
  el.value = ""; el.style.height = ""; pending = []; renderAttachs();
  closeAt(); hideDraftHint();
  if(curCh !== "roundtable"){ await act({kind:"ask", text:t, to:[curCh], dm:curCh, files}, "Đã nhắn riêng cho " + NAMES[curCh]); previewTo(); return; }
  const named = mentionsIn(t), to = named.length ? named : recipients();
  await act({kind:"ask", text:t, to, files}, "Đã gửi cho " + to.map(a => NAMES[a]).join(", "));
  previewTo();
}

/* ---------- Tệp: kéo thả, dán ảnh, nút kẹp giấy ---------- */
let pending = [];   // [{id, name, url?, image, thumb?}]
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
function renderAttachs(){
  const box = $("#attachs");
  box.classList.toggle("hide", !pending.length);
  box.innerHTML = pending.map(f => `<span class="achip ${f.url ? "" : "up"}">${f.thumb ? `<img src="${f.thumb}" alt="">` : `<i class="ti ti-file"></i>`}<b title="${esc(f.name)}">${esc(f.name)}</b><small>${f.url ? fmtSize(f.size) : "đang tải…"}</small><button type="button" data-unattach="${f.id}" aria-label="Bỏ tệp"><i class="ti ti-x"></i></button></span>`).join("");
}
async function addFiles(list){
  for(const file of list){
    if(file.size > 25 * 1048576){ toast(file.name + " quá 25 MB"); continue; }
    let name = file.name || "";
    if(!name || (/^image\.(png|jpe?g)$/i.test(name) && file.lastModified && Date.now() - file.lastModified < 5000))
      name = "anh-dan-" + new Date().toTimeString().slice(0, 8).replace(/:/g, "") + "." + ((file.type.split("/")[1] || "png").replace("jpeg", "jpg"));
    const f = {id: Math.random().toString(36).slice(2), name, image: file.type.startsWith("image/"), size: file.size,
               thumb: file.type.startsWith("image/") ? URL.createObjectURL(file) : ""};
    pending.push(f); renderAttachs();
    try{
      const r = await fetch("/api/upload?name=" + encodeURIComponent(name), {method:"POST", body:file});
      const j = await r.json(); if(!r.ok) throw new Error(j.error || r.status);
      Object.assign(f, {url: j.url, name: j.name, size: j.size});
    }catch(e){ toast("Không tải được " + name + ": " + e.message); pending = pending.filter(x => x !== f); }
    renderAttachs();
  }
}
$("#fileBtn").onclick = () => $("#fileIn").click();
$("#fileIn").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; };
$("#attachs").addEventListener("click", e => { const b = e.target.closest("[data-unattach]"); if(b){ pending = pending.filter(f => f.id !== b.dataset.unattach); renderAttachs(); } });
$("#input").addEventListener("paste", e => {
  const fs = [...(e.clipboardData?.files || [])];
  if(fs.length){ e.preventDefault(); addFiles(fs); }
});
{ const pane = $("#right"); let depth = 0;
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
  pane.addEventListener("dragenter", e => { if(!hasFiles(e)) return; e.preventDefault(); depth++; $("#dropzone").classList.remove("hide"); });
  pane.addEventListener("dragover", e => { if(hasFiles(e)) e.preventDefault(); });
  pane.addEventListener("dragleave", e => { if(!hasFiles(e)) return; if(--depth <= 0){ depth = 0; $("#dropzone").classList.add("hide"); } });
  pane.addEventListener("drop", e => { if(!hasFiles(e)) return; e.preventDefault(); depth = 0; $("#dropzone").classList.add("hide"); addFiles([...e.dataTransfer.files]); $("#input").focus(); });
}
const filesHtml = fs => fs && fs.length ? `<div class="mfiles">${fs.map(f => f.image
  ? `<a href="${esc(f.url)}" target="_blank" rel="noopener" title="${esc(f.name)}"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy"></a>`
  : `<a class="mfile" href="${esc(f.url)}" download="${esc(f.name)}"><i class="ti ti-file-download"></i>${esc(f.name)}<small>${fmtSize(f.size || 0)}</small></a>`).join("")}</div>` : "";
$("#send").onclick = send;
$("#input").addEventListener("keydown", e => {
  if(e.isComposing) return;
  if(atState){
    if(e.key === "ArrowDown" || e.key === "ArrowUp"){ e.preventDefault(); const n = atState.items.length; atState.i = (atState.i + (e.key === "ArrowDown" ? 1 : -1) + n) % n; renderAt(); return; }
    if(e.key === "Enter" || e.key === "Tab"){ e.preventDefault(); insertMention(atState.items[atState.i][0]); return; }
    if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); closeAt(); return; }
  }
  if(e.key === "Enter" && !e.shiftKey){ e.preventDefault(); send(); }
});
$("#input").addEventListener("input", e => {
  e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 130) + "px";
  if(!e.target.value.trim()) hideDraftHint();
  const tok = atToken(); tok ? openAt(tok) : closeAt();
  previewTo();
});

/* ---------- @ gọi tên thành viên ---------- */
const AT_ITEMS = [["claude","Claude"],["codex","Codex"],["gemini","Gemini"],["all","Cả hội"]];
const MENTION_RE = /(?<![\p{L}\d_.@\/\\-])@(claude|codex|gemini|cả\s?hội|ca\s?hoi|all)(?![\p{L}\d_@.\/-]*[\p{L}\d_])/giu;
const stripCode = t => String(t).replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, " ").replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, " ");
const fold = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, "");
const foldText = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const mentionKey = name => { const k = fold(name); return ["claude","codex","gemini"].includes(k) ? k : "all"; };
function mentionsIn(t){
  const out = new Set();
  for(const m of stripCode(t).matchAll(MENTION_RE)){
    const k = mentionKey(m[1]);
    if(k === "all") Object.keys(INIT).filter(a => state?.available?.[a]).forEach(a => out.add(a)); else out.add(k);
  }
  return [...out];
}
const watchOn = () => (state?.watch || {on: true}).on !== false;
function renderWatch(){
  const b = $("#watchBtn"); if(!b) return;
  const on = watchOn();
  b.classList.toggle("on", on); b.classList.toggle("off", !on);
  b.innerHTML = `<i class="ti ${on ? "ti-eye" : "ti-eye-off"}"></i><span>${on ? "Trực" : "Tắt trực"}</span>`;
  b.title = on ? "Claude đang trực bàn tròn (tốn token khi có lệnh). Bấm để tắt khi không cần." : "Claude đang tắt trực: lệnh gửi Claude sẽ chờ, không tốn token. Bấm để bật.";
  b.setAttribute("aria-pressed", String(on));
}
$("#watchBtn")?.addEventListener("click", async () => {
  const on = !watchOn();
  try{ apply(await api("/api/watch", {on})); toast(on ? "Claude bắt đầu trực bàn tròn" : "Đã tắt trực: Claude không theo dõi, đỡ tốn token"); }
  catch(e){ toast("Không đổi được: " + e.message); }
});
function previewTo(){
  if(curCh !== "roundtable"){
    $("#chatSub").innerHTML = `Chat riêng với <b>${esc(NAMES[curCh])}</b> <span class="viaat" title="Thành viên khác không thấy, không hiện trên bàn tròn">chỉ anh và ${esc(NAMES[curCh])} thấy</span>` +
      (curCh === "claude" && !watchOn() ? ' <span class="viaat off" title="Bật lại nút Trực để Claude nhận lệnh">Claude đang tắt trực, lệnh sẽ chờ</span>' : "");
    return [curCh];
  }
  const t = $("#input").value, named = mentionsIn(t), to = named.length ? named : recipients();
  $("#chatSub").innerHTML = `Gửi tới: <b>${esc(to.map(a => NAMES[a]).join(", "))}</b>${named.length ? ' <span class="viaat">theo @</span>' : ""}` +
    (to.includes("claude") && !watchOn() ? ' <span class="viaat off" title="Bật lại nút Trực để Claude nhận lệnh">Claude đang tắt trực, lệnh sẽ chờ</span>' : "");
  return to;
}
function highlightAt(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {acceptNode: n => n.nodeValue.includes("@") && n.parentElement.closest(".mdc") && !n.parentElement.closest("code,pre,a,.at") ? 1 : 3});
  const nodes = []; while(w.nextNode()) nodes.push(w.currentNode);
  for(const n of nodes){
    const plain = esc(n.nodeValue), html = plain.replace(MENTION_RE, (m, name) => `<span class="at ${mentionKey(name)}">${m}</span>`);
    if(html === plain) continue;
    const tmp = document.createElement("span"); tmp.innerHTML = html; n.replaceWith(...tmp.childNodes);
  }
}
let atState = null;
function atToken(){
  const el = $("#input"), before = el.value.slice(0, el.selectionStart), m = before.match(/(?:^|\s)@([^\s@]{0,14})$/);
  return m ? {start: before.length - m[1].length - 1, q: m[1]} : null;
}
function openAt(tok){
  if(!tok){ closeAt(); return; }
  const q = fold(tok.q), items = AT_ITEMS.filter(([k, n]) => fold(n).startsWith(q) || k.startsWith(q));
  if(!items.length){ closeAt(); return; }
  atState = {start: tok.start, end: tok.start + 1 + tok.q.length, items, i: Math.min(atState?.i || 0, items.length - 1)};
  renderAt();
}
function renderAt(){
  const hl = state?.health || {};
  $("#atMenu").innerHTML = atState.items.map(([k, n], i) => `<button type="button" role="option" data-at="${k}" class="${i === atState.i ? "on" : ""}">${k === "all" ? '<span class="face user"><i class="ti ti-users" style="font-size:12px;vertical-align:0"></i></span>' : `<span class="face ${k}">${INIT[k]}</span>`}${n}<small>${k === "all" ? "mọi thành viên" : esc(HEALTH_LABEL[hl[k]?.status || "unknown"] || "")}</small></button>`).join("");
  $("#atMenu").classList.remove("hide"); $("#atBtn").classList.add("on");
}
function closeAt(){ atState = null; $("#atMenu").classList.add("hide"); $("#atBtn").classList.remove("on"); }
function insertMention(k){
  const el = $("#input"), n = AT_ITEMS.find(x => x[0] === k)[1];
  const s0 = atState ? atState.start : el.selectionStart, e0 = atState ? atState.end : el.selectionEnd;
  const pre = el.value.slice(0, s0), post = el.value.slice(e0).replace(/^ /, ""), ins = "@" + n + " ";
  el.value = pre + ins + post; closeAt();
  const c = pre.length + ins.length; el.focus(); el.setSelectionRange(c, c);
  previewTo();
}
function atButton(){
  if(atState){ closeAt(); return; }
  setPanel("right", true, {focusInput: true});
  const el = $("#input"), s0 = el.selectionStart ?? el.value.length, pre = el.value.slice(0, s0), lead = pre && !/\s$/.test(pre) ? " " : "";
  el.value = pre + lead + "@" + el.value.slice(el.selectionEnd ?? s0);
  const c = pre.length + lead.length + 1; el.focus(); el.setSelectionRange(c, c); openAt(atToken());
}

/* ---------- Bảng: đóng/mở, nhớ trạng thái ---------- */
const NARROW = () => innerWidth <= 1100;
const panels = Object.assign({left:true, right:true}, JSON.parse(localStorage.getItem("panels") || "{}"));
if(NARROW() && (panels.left || view === "dash") && panels.right) panels.right = false;
let seenMap = {};
try{ seenMap = JSON.parse(localStorage.getItem("chatSeen") || "{}") || {}; }catch{ seenMap = {}; }
if(!("roundtable" in seenMap) && localStorage.getItem("chatSeenId")) seenMap.roundtable = Number(localStorage.getItem("chatSeenId"));
let seenId = seenMap.roundtable || 0;   // 0 = máy mới: lần đầu coi như đã đọc hết
if(curCh !== "roundtable"){ const c = curCh; curCh = "roundtable"; setCh(c); } else renderChannels();
$("#msgs").addEventListener("load", e => {   // ảnh trong tin tải xong làm cao thêm: đang ở cuối thì giữ ở cuối
  if(e.target.tagName !== "IMG") return;
  const b = $("#msgs"); if(b.scrollHeight - b.scrollTop - b.clientHeight < e.target.offsetHeight + 160) b.scrollTop = b.scrollHeight;
}, true);
function setPanel(p, open, opts = {}){
  panels[p] = open;
  if(open && NARROW()) panels[p === "left" ? "right" : "left"] = false;
  localStorage.setItem("panels", JSON.stringify(panels));
  applyPanels();
  if(p === "right"){
    if(open) requestAnimationFrame(() => { const b = $("#msgs"); b.scrollTop = b.scrollHeight; });   // mở ra là thấy tin mới nhất
    if(open && opts.focusInput) $("#input").focus();
    else if(!open && opts.restoreFocus && view === "dash") $("#dChat").focus();
  }
}
function applyPanels(){
  $("#left").classList.toggle("closed", !panels.left);
  $("#right").classList.toggle("closed", !panels.right);
  document.querySelectorAll('.dock [data-ui="quests"]').forEach(b => b.classList.toggle("on", panels.left));
  document.querySelectorAll('.dock [data-ui="chat"]').forEach(b => b.classList.toggle("on", panels.right));
  if(panels.right) markRead();
  document.body.classList.toggle("chatopen", panels.right);
  $("#dChat").setAttribute("aria-expanded", String(panels.right));
  renderFab();
}
function markRead(all){
  if(!state) return;
  for(const ch of all ? CHANNELS : [curCh]){
    const last = state.messages.filter(m => m.from !== "user" && inCh(m, ch)).at(-1);
    if(last?.id > (seenMap[ch] || 0)) seenMap[ch] = last.id;
  }
  seenId = seenMap.roundtable || seenId || 1;
  try{ localStorage.setItem("chatSeen", JSON.stringify(seenMap)); localStorage.setItem("chatSeenId", seenId); }catch{}
  renderChannels();
}
function renderFab(){
  const fab = $("#chatFab"), n = !panels.right ? CHANNELS.reduce((s, c) => s + unreadIn(c), 0) : 0;
  fab.hidden = panels.right;
  fab.querySelector(".badge").textContent = n ? (n > 99 ? "99+" : n) : "";
  fab.title = n ? `Bàn tròn – ${n} tin chưa đọc (C)` : "Mở bàn tròn (C)";
  $("#dChatN").textContent = n ? (n > 99 ? "99+" : n) : "";
  $("#dChat").classList.toggle("on", panels.right);
}
function syncUsageHost(){
  const slot = view === "dash" && !NARROW() ? $("#dUsageSlot") : document.body;
  if($("#usage").parentElement !== slot) slot.appendChild($("#usage"));
  if(view !== "dash" || !NARROW()) toggleUsagePop(false);
}
function toggleUsagePop(force){
  const open = force ?? !document.body.classList.contains("usage-open");
  document.body.classList.toggle("usage-open", open && view === "dash" && NARROW());
  const isOpen = document.body.classList.contains("usage-open");
  $("#dUsageBtn").classList.toggle("on", isOpen);
  $("#dUsageBtn").setAttribute("aria-expanded", String(isOpen));
}
addEventListener("resize", () => {
  if(NARROW() && panels.left && panels.right){ panels.right = false; applyPanels(); }
  syncUsageHost();
  fitUsage();
});
applyPanels();
requestAnimationFrame(() => setTimeout(() => document.body.classList.add("ready"), 50));

function ui(n){
  if(n === "quests") setPanel("left", !panels.left);
  else if(n === "chat") setPanel("right", !panels.right, {focusInput: !panels.right, restoreFocus: panels.right});
  else if(n === "closeLeft") setPanel("left", false);
  else if(n === "closeChat") setPanel("right", false, {restoreFocus: true});
  else if(n === "scenic"){ if(view === "dash") setView("world"); setScenic(!scenic); }
  else if(n === "dash") setView("dash");
  else if(n === "world") setView("world");
  else if(n === "chatOpen") setPanel("right", true, {focusInput: true});
  else if(n === "usagePop") toggleUsagePop();
  else if(n === "uiTheme") applyUiTheme(uiTheme === "dark" ? "light" : "dark");
  else if(n === "refresh"){ poll(true); pollUsage(true); if(dPage === "reports") loadMdFiles(); }
  else if(n === "mdReload"){ mdFiles = null; renderDash(); loadMdFiles(); }
  else if(n === "theme") toggleThemeMenu();
  else if(n === "dragons"){ rongOn = !rongOn; localStorage.setItem("rongOn", rongOn ? "1" : "0"); world?.setDragons?.(rongOn); renderDragonBtn(); toast(rongOn ? "Đã bật rồng" : "Đã tắt rồng"); }
  else if(n === "help") $("#help").classList.toggle("hide");
}
/* Nút bật/tắt 5 rồng Ngũ hành trong cảnh 3D (07/12), nhớ trong trình duyệt */
let rongOn = localStorage.getItem("rongOn") !== "0";
function renderDragonBtn(){
  const b = $("#dragonBtn"); if(!b) return;
  b.classList.toggle("off", !rongOn); b.title = rongOn ? "Tắt rồng" : "Bật rồng";
  b.querySelector("i").className = "ti " + (rongOn ? "ti-flame" : "ti-flame-off");
}
renderDragonBtn();

/* ---------- Phong cách bản đồ 3D ---------- */
const THEME_LIST = [["anime","Anime","#ff7eb6"],["day","Ban ngày","#6ec6ff"],["sunset","Hoàng hôn","#f28a2e"],["night","Đêm đèn lồng","#1d2b53"],["winter","Mùa đông","#eef5ff"],["blossom","Hoa anh đào","#ffc2dc"],["dusk","Chạng vạng","#8a7aa8"]];
let theme = localStorage.getItem("theme") || "anime";
if(!THEME_LIST.some(t => t[0] === theme)) theme = "anime";
function renderThemeMenu(){
  const themes = THEME_LIST.map(([k, n, c]) => dom("button", {dataset: {theme: k}, className: k === theme ? "on" : ""}, dom("span", {className: "sw2", style: "background:" + c}), n));
  const gfxPart = wsNow() !== "congty" ? [] : [dom("b", {className: "gfxh"}, "Đồ họa"),
    dom("div", {className: "gfx"}, GFX_LIST.map(([k, n, tip]) => dom("button", {dataset: {gfx: k}, className: k === gfx ? "on" : "", title: tip}, n)))];
  $("#thMenu").replaceChildren(dom("b", {}, "Phong cách bản đồ ", dom("kbd", {}, "M")), ...themes, ...gfxPart);
}
function pickTheme(k){ theme = k; localStorage.setItem("theme", k); world?.setTheme(k); renderThemeMenu(); toast("Bản đồ: " + THEME_LIST.find(t => t[0] === k)[1] + (wsNow() === "congty" && gfx === "phim" && GFX_THEMES.includes(k) ? " · cảnh phim (bake Blender)" : "")); }
/* g3.2 · Mức đồ họa (chỉ nhóm Công ty): Phim = cảnh bake Blender khi bản đồ Đêm/Chạng vạng, Chuẩn = cảnh cũ, Tắt 3D = ảnh tĩnh. */
const GFX_LIST = [["phim", "Phim", "Cảnh bake Blender (bản đồ Đêm đèn lồng / Chạng vạng) + bloom mềm"], ["chuan", "Chuẩn", "Cảnh 3D dựng bằng code như trước"], ["tat", "Tắt 3D", "Không vẽ 3D, chỉ hiện ảnh tĩnh – bảng việc vẫn dùng bình thường"]];
const GFX_THEMES = ["night", "dusk"];
let gfx = localStorage.getItem("doHoa") || "phim";
if(!GFX_LIST.some(g => g[0] === gfx)) gfx = "phim";
const gfxOff = () => state?.khong_gian === "congty" && gfx === "tat";   // không gọi wsNow(): hàm đó khai báo phía dưới
function showGfxOff(){
  document.body.classList.toggle("tat3d", gfxOff());
  if(!gfxOff()) return;
  let el = $("#tat3dImg");
  if(!el){
    el = document.createElement("div"); el.id = "tat3dImg"; el.className = "tat3d";
    el.innerHTML = `<span>Đã tắt 3D · bật lại trong menu bản đồ (<kbd>M</kbd>) → Đồ họa</span>`;
    $("#scene").appendChild(el);
    fetch("/api/canh3d").then(r => r.ok ? r.json() : {}).then(i => { if(i.anh) el.style.backgroundImage = "url(/canh3d/du_phong_toan_canh.jpg)"; }).catch(() => {});
  }
}
function pickGfx(k){
  gfx = k; localStorage.setItem("doHoa", k); showGfxOff(); renderThemeMenu();
  if(k === "tat"){ world?.setPaused(true); toast("Đã tắt cảnh 3D – bảng việc vẫn dùng bình thường"); return; }
  const done = () => { world?.setQuality?.(k); world?.setPaused(view === "dash"); };
  if(world) done(); else if(view !== "dash") ensureWorld()?.then(done);
  toast(k === "phim" ? (GFX_THEMES.includes(theme) ? "Đồ họa Phim: cảnh bake Blender" : "Đồ họa Phim: cảnh bake hiện khi chọn bản đồ Đêm đèn lồng / Chạng vạng") : "Đồ họa Chuẩn: cảnh 3D như trước");
}
function cycleTheme(){ const i = THEME_LIST.findIndex(t => t[0] === theme); pickTheme(THEME_LIST[(i + 1) % THEME_LIST.length][0]); }
function toggleThemeMenu(force){
  const m = $("#thMenu"), open = force ?? m.classList.contains("hide");
  if(open) renderThemeMenu();
  m.classList.toggle("hide", !open);
}

/* ---------- Chế độ ngắm cảnh ---------- */
let scenic = false, autoFly = localStorage.getItem("scFly") !== "0", scLabels = localStorage.getItem("scLabels") !== "0";
function setScenic(on){
  scenic = on; document.body.classList.toggle("scenic", on); if(on) ensureWorld();
  toggleThemeMenu(false); closeAt(); $("#help").classList.add("hide");
  world?.setAutoRotate(on && autoFly); renderScenicBar();
  if(on) toast("Ngắm cảnh · Esc để thoát");
}
function renderScenicBar(){
  document.body.classList.toggle("nolabels", !scLabels);
  $("#scFly").classList.toggle("on", autoFly); $("#scLbl").classList.toggle("on", scLabels);
}
function sc(k){
  if(k === "exit") setScenic(false);
  else if(k === "fly"){ autoFly = !autoFly; localStorage.setItem("scFly", autoFly ? "1" : "0"); world?.setAutoRotate(scenic && autoFly); renderScenicBar(); }
  else if(k === "labels"){ scLabels = !scLabels; localStorage.setItem("scLabels", scLabels ? "1" : "0"); renderScenicBar(); }
  else if(k === "theme") cycleTheme();
  else if(k === "shot") snapshot();
}
function snapshot(){
  const url = world?.snapshot();
  if(!url){ toast("Chưa có cảnh 3D để chụp"); return; }
  const a = document.createElement("a"); a.href = url;
  a.download = `hoi-quan-${theme}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
  document.body.appendChild(a); a.click(); a.remove(); toast("Đã chụp ảnh cảnh hội quán");
}
renderScenicBar();

/* ---------- Phím tắt ---------- */
function escClose(){
  if(palOpen()) closePalette();
  else if(atState) closeAt();
  else if(document.body.classList.contains("usage-open")){ toggleUsagePop(false); $("#dUsageBtn").focus(); }
  else if(!$("#thMenu").classList.contains("hide")) toggleThemeMenu(false);
  else if(!$("#help").classList.contains("hide")) $("#help").classList.add("hide");
  else if(!$("#jobModal").classList.contains("hide")) closeJobDetail();
  else if(!$("#mdView").classList.contains("hide")) $("#mdView").classList.add("hide");
  else if(scenic) setScenic(false);
  else if(panels.right) setPanel("right", false, {restoreFocus: true});
  else if(panels.left && view === "world") setPanel("left", false);
}
document.addEventListener("keydown", e => {
  const tg = e.target, typing = tg?.matches?.("input,textarea,select,[contenteditable],[contenteditable] *");
  if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k"){ e.preventDefault(); palOpen() ? closePalette() : openPalette(); return; }
  if(e.key === "Escape"){ if(typing) tg.blur(); else escClose(); return; }
  if(typing || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if(!$("#charter").classList.contains("hide")) return;
  if(!$("#jobModal").classList.contains("hide")){   // hộp chi tiết đang mở: chỉ ← → đổi tờ, chặn phím tắt nền
    if(e.key === "ArrowLeft" || e.key === "ArrowRight"){ e.preventDefault(); stepJobDetail(e.key === "ArrowLeft" ? -1 : 1); }
    return;
  }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, TABS = {"1":"quests", "2":"decrees", "3":"tasks"};
  if(scenic && !["h","m","?"].includes(k)) return;
  if(view === "dash" && /^[0-9]$/.test(k) && pagesNow()[(Number(k) + 9) % 10]){ homeReturn = null; goPage(pagesNow()[(Number(k) + 9) % 10][0]); }
  else if(TABS[k]){ tab = TABS[k]; setPanel("left", true); if(state) renderLeft(); }
  else if(k === "v") setView(view === "dash" ? "world" : "dash");
  else if(k === "q" && wsNow() !== "congty"){ if(view === "dash"){ homeReturn = null; goPage("jobs"); } else ui("quests"); }
  else if(k === "c") ui("chat");
  else if(k === "h") ui("scenic");
  else if(k === "m"){ if(view === "dash") return; cycleTheme(); }
  else if(k === "/"){ setPanel("right", true, {focusInput: true}); }
  else if(k === "?") ui("help");
  else return;
  e.preventDefault();
});

/* ---------- Thanh sức lực (usage) ---------- */
const uMini = () => $("#usage").classList.contains("mini");
const fitUsage = () => document.documentElement.style.setProperty("--uh", ($("#usage").offsetHeight + 28) + "px");
addEventListener("resize", fitUsage);
function setUMini(v){ $("#usage").classList.toggle("mini", v); localStorage.setItem("uMini", v ? "1" : ""); fitUsage(); }
setUMini(!!localStorage.getItem("uMini"));
$("#uToggle").onclick = () => setUMini(!uMini());
const rel = ts => { if(!ts) return ""; const m = Math.round((ts * 1000 - Date.now()) / 60000); if(m <= 0) return "đã làm mới"; return m < 60 ? `làm mới sau ${m} phút` : m < 1440 ? `làm mới sau ${Math.floor(m/60)} giờ ${m%60} phút` : `làm mới sau ${Math.round(m/1440)} ngày`; };
const bar = (w, label) => { if(!w) return ""; const p = Math.min(100, w.pct); const c = p >= 80 ? "hi" : p >= 50 ? "mid" : ""; return `<div class="ubar" title="${esc(label)} – ${p}% đã dùng${w.resets_at ? ", " + rel(w.resets_at) : ""}"><i class="${c}" style="width:${p}%"></i><span>${esc(label)} ${p}%${w.resets_at ? " · " + rel(w.resets_at) : ""}</span></div>`; };
const MODEL_NAME = {"claude-opus-5-5":"Opus 5.5", "claude-sonnet-5-5":"Sonnet 5.5", "claude-fable-5-2":"Fable 5.2"};
const mdl = a => { const m = state?.agents?.[a]?.model; return `<span class="umodel" title="Model đang dùng"><i class="ti ti-cpu"></i>${esc(m ? (MODEL_NAME[m] || m) : a === "gemini" ? "Pro · Antigravity" : "chưa rõ")}</span>`; };
async function pollUsage(once){
  if(!state){ if(!once) setTimeout(() => pollUsage(false), 800); return; }
  try{
    const u = await api("/api/usage"), rows = [], free = {};
    const c = u.claude || {};
    rows.push(`<div class="urow"><span class="nm"><span class="face claude">C</span>Claude</span><div>${c.five ? bar(c.five, "5 giờ") + bar(c.week, "Tuần") : `<div class="ubar"><i style="width:0"></i><span>${c.tokens5h != null ? (c.tokens5h/1e6).toFixed(1) + " triệu token / 5 giờ" : "chưa có số"}</span></div>`}</div><span class="usub">${mdl("claude")} ${esc(c.source || "")}</span></div>`);
    if(c.five) free.claude = 100 - Math.max(c.five.pct, c.week?.pct || 0);
    const x = u.codex;
    rows.push(`<div class="urow"><span class="nm"><span class="face codex">Cx</span>Codex</span><div>${x ? bar(x.five, "5 giờ") + bar(x.week, "Tuần") : '<div class="ubar"><span>chưa có phiên Codex</span></div>'}</div><span class="usub">${mdl("codex")} ${x ? "cập nhật " + fmtTime(x.updated * 1000) + " · hôm nay hội gọi " + (u.calls_today?.codex || 0) + " lượt" : ""}</span></div>`);
    if(x?.five) free.codex = 100 - Math.max(x.five.pct, x.week?.pct || 0);
    const g = u.gemini || {}, gOk = state?.available?.gemini && !["auth","quota"].includes(state?.health?.gemini?.status);
    rows.push(`<div class="urow"><span class="nm"><span class="face gemini">G</span>Gemini</span><div>${bar(g.day, "Hôm nay")}</div><span class="usub">${mdl("gemini")} ${gOk ? `${g.today}/${g.limit} lượt hôm nay` : "Antigravity chưa mở – chưa giao việc được"}</span></div>`);
    if(gOk) free.gemini = 100 - g.day.pct;
    const best = Object.entries(free).sort((a, b) => b[1] - a[1])[0];
    $("#uTip").textContent = best ? `Nên giao: ${NAMES[best[0]]}` : "";
    $("#uTip").title = best ? "Thành viên còn nhiều sức nhất (theo % hạn mức còn lại)" : "";
    $("#dUsageBtn span").textContent = best ? `Pin · ${NAMES[best[0]]}` : "Sức lực";
    $("#dUsageBtn").title = best ? `Sức lực hội viên (Nên giao: ${NAMES[best[0]]})` : "Xem sức lực hội viên";
    $("#uBody").innerHTML = rows.join("");
  }catch(e){ $("#uBody").innerHTML = '<div class="urow">Không đọc được hạn mức</div>'; }
  fitUsage();
  if(!once) setTimeout(() => pollUsage(false), 60000);
}
pollUsage(false);

/* =================================================================
   THẾ GIỚI KHỐI VUÔNG (3D)
   ================================================================= */
let world = null;
const worldCtx = {
  $, esc, NAMES, rank, dragonCanvas, toast, waitingSet, toggleTo,
  get state(){ return state; }, get toSel(){ return toSel; },
  openJob(id){ openJobDetail(id); },
  pickSession(id){ phTarget = id; phManual = true; setView("dash"); goPage("phien"); },
  get glb3d(){ return wsNow() === "congty"; },   // g3.2: chỉ nhóm Công ty dùng cảnh bake Blender
  onGlb(st){ if(st === "fail") toast("Chưa nạp được cảnh bake – dùng cảnh 3D thường"); },   // nhóm Công ty: bấm nhân vật phiên Claude trong cảnh 3D
  openTab(a){
    if(a === "questsS"){ tab = "quests"; qFilter = "S"; }
    else if(a === "quests"){ tab = "quests"; qFilter = "all"; }
    else tab = a;
    setPanel("left", true);
    if(state) renderLeft();
  },
};
// Cảnh 3D chỉ dựng khi cần (lần đầu sang cảnh 3D / ngắm cảnh): mở bảng điều khiển không tốn GPU và tải mô hình.
let worldLoading = null;
function ensureWorld(){
  if(world || worldLoading) return worldLoading;
  if(gfxOff()){ showGfxOff(); return null; }   // g3.2: Tắt 3D → không dựng cảnh, không tốn GPU
  worldLoading = (async () => {
    try {
      const { buildWorld } = await import("./world.js");
      world = buildWorld(worldCtx); world.setQuality(gfx === "tat" ? "chuan" : gfx); world.setTheme(theme); world.setPaused(view === "dash" || gfxOff());
      world.setDragons?.(rongOn);
      if(state) world.sync(state);
      if(wsNow() === "congty"){ phKey = ""; loadPhien(); }   // nhân vật phiên Claude
    } catch(err){ console.error(err); worldLoading = null; toast("Không tải được cảnh 3D – bảng việc và bàn tròn vẫn dùng bình thường"); }
  })();
  return worldLoading;
}
if(view !== "dash") ensureWorld();

/* =================================================================
   BẢNG ĐIỀU KHIỂN STUDIO
   ================================================================= */
const ORDER = {S:0, A:1, B:2, C:3};
const JOB_ST = {new:"Mới", want:"Đã nhận", applied:"Đã nộp", skip:"Bỏ qua"};
const TASK_ST = {todo:"chưa làm", doing:"đang làm", done:"xong"};
const TASK_ST_UP = {todo:"Chưa làm", doing:"Đang làm", done:"Xong"};
const jobOpen = j => !j.status || j.status === "new" || j.status === "want";
const jobURL = j => /^https:\/\/www\.upwork\.com\//.test(j.url || "") ? esc(j.url) : "https://www.upwork.com/nx/search/jobs/?q=" + encodeURIComponent(j.title);
const stBadge = s => `<span class="st ${esc(s || "new")}">${esc(JOB_ST[s || "new"] || s)}</span>`;
const plain = t => String(t ?? "").replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, " [mã] ").replace(/[#*_>`|~]+/g, " ").replace(/\s+/g, " ").trim();
const fmtWhen = t => { if(!t) return ""; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? fmtTime(t) : d.toLocaleString("vi-VN", {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}); };
const dayLabel = t => { const d = new Date(t), y = new Date(Date.now() - 864e5); return d.toDateString() === new Date().toDateString() ? "Hôm nay" : d.toDateString() === y.toDateString() ? "Hôm qua" : d.toLocaleDateString("vi-VN", {weekday:"long", day:"2-digit", month:"2-digit"}); };
const tiles = (items, cur, attr) => `<div class="tiles">${items.map(([k, n, c]) => `<button class="tile ${k === cur ? "on" : ""}" data-${attr}="${esc(k)}"><b>${c}</b><span>${esc(n)}</span></button>`).join("")}</div>`;
const matchQuery = (q, ...parts) => { if(!q) return true; const words = foldText(q).trim().split(/\s+/).filter(Boolean); if(!words.length) return true; const hay = foldText(parts.join(" ")); return words.every(w => hay.includes(w)); };
const searchBox = (key, placeholder) => `<div class="subsearch"><i class="ti ti-search"></i><input data-subq="${key}" placeholder="${esc(placeholder)}" value="${esc(dSearchQ[key] || "")}" autocomplete="off"><button type="button" class="subclear" data-clearq="${key}" aria-label="Xoá lọc" ${dSearchQ[key] ? "" : "hidden"}><i class="ti ti-x"></i></button></div>`;

function decreeCard(d){
  return `
      <div class="decree ${d.choice?"done":""}" data-row="${esc(d.id)}">
        <h3><i class="ti ${esc(d.icon||"ti-crown")}"></i>${esc(d.question)}</h3><p>${esc(d.hint)}</p>
        <div class="opts">${d.options.map(o => `<button class="opt ${d.choice===o.value?"on":""}" data-dec="${esc(d.id)}" data-val="${esc(o.value)}">${d.recommended===o.value?'<span class="rec">Gợi ý</span>':""}<b>${esc(o.label)}</b>${o.note?`<span>${esc(o.note)}</span>`:""}</button>`).join("")}</div>
        <div class="note"><input data-id="${esc(d.id)}" placeholder="${d.note?esc("Ghi chú: "+d.note):"Ghi chú thêm (tuỳ chọn)"}" value="${esc(drafts[d.id]||"")}"><button class="b" data-note="${esc(d.id)}"><i class="ti ti-send"></i>Gửi</button></div>
      </div>`;
}
function feedRow(m){
  const who = m.from, sys = who === "system", to = who === "user" ? (m.to || ["claude"]) : m.to;
  const face = who === "user" ? '<i class="ti ti-flame" style="font-size:13px;vertical-align:0"></i>' : sys ? '<i class="ti ti-alert-triangle" style="font-size:13px;vertical-align:0"></i>' : INIT[who] || "?";
  return `<button class="frow" data-msg="${m.id}" title="Bấm để đọc đầy đủ"><span class="face ${sys ? "user" : esc(who)}">${face}</span><span class="fx"><b>${sys ? "Trạm canh" : esc(NAMES[who] || who)}${to ? ` → ${esc(to.map(a => NAMES[a] || a).join(", "))}` : ""}${m.audience ? ' <span class="viaat">riêng</span>' : ""}${m.dm ? ` <span class="viaat" title="Chat riêng anh ↔ ${esc(NAMES[m.dm] || m.dm)}">chat riêng</span>` : ""}</b><span>${esc(plain(m.text).slice(0, 220))}</span></span><time>${fmtWhen(m.time)}</time></button>`;
}
function openMsg(id){
  const m = state?.messages.find(x => x.id === id); if(!m) return;
  $("#mdTitle").textContent = `${m.from === "system" ? "Trạm canh" : NAMES[m.from] || m.from} · ${new Date(m.time).toLocaleString("vi-VN")}`;
  $("#mdBody").innerHTML = md(m.text) + mdLinks(m.text); highlightAt($("#mdBody"));
  $("#mdBody").scrollTop = 0; $("#mdView").classList.remove("hide");
}

let activeJobId = null;
const sortedJobs = () => (state?.jobs || []).slice().sort((a, b) => ORDER[rank(a)] - ORDER[rank(b)] || (b.fit || 0) - (a.fit || 0));
let jobReturnFocus = null;
function closeJobDetail(){
  activeJobId = null; $("#jobModal").classList.add("hide");
  const back = jobReturnFocus; jobReturnFocus = null;
  if(back && document.contains(back)) back.focus();
}
function stepJobDetail(dir){
  const list = sortedJobs(); if(!list.length) return;
  const i = Math.max(0, list.findIndex(x => x.id === activeJobId));
  openJobDetail(list[(i + dir + list.length) % list.length].id);
}
function jobTalkingPoints(j){
  const why = (j.why + " " + j.title).toLowerCase(), pts = [];
  if(/postgis|osm|postgres/.test(why)) pts.push("Kinh nghiệm thực tế xây dựng mô hình không gian trên PostGIS kết hợp dữ liệu OSM (tối ưu truy vấn mạng lưới đường & thửa đất).");
  if(/routing|định tuyến|map-matching/.test(why)) pts.push("Nền tảng xử lý mạng lưới đường giao thông thực tế ở công việc trước — khớp trực tiếp với bài toán định tuyến / khớp bản đồ.");
  if(/qgis|python|streamlit/.test(why)) pts.push("Thành thạo QGIS và tự động hóa quy trình GIS bằng Python (xử lý dữ liệu, kết nối database & trực quan hóa).");
  if(/cad|dwg|gdb|autocad|civil/.test(why)) pts.push("Đã làm công cụ chuyển đổi DWG sang GDB ở công việc trước và quy trình CAD-to-GIS sạch cấu trúc thuộc tính.");
  if(/thửa|bất động sản|địa chính/.test(why)) pts.push("Kinh nghiệm số hóa, chuẩn hóa ranh thửa & định giá bất động sản theo thửa.");
  if(!pts.length) pts.push("4+ năm kinh nghiệm GIS Specialist (PostGIS, QGIS, ArcGIS, Python, CAD-to-GIS) tập trung đúng mảng " + j.why + ".");
  return pts;
}
function openJobDetail(id){
  const j = state?.jobs.find(x => x.id === id); if(!j) return;
  activeJobId = id;
  const r = rank(j), ACT = [["want","ti-hand-grab","Nhận nhiệm vụ"], ["applied","ti-send","Đã nộp đơn"], ["skip","ti-x","Bỏ qua"]];
  const verifyDec = state.decisions.find(d => d.id === "verify"), engDec = state.decisions.find(d => d.id === "english"), rateDec = state.decisions.find(d => d.id === "rate");
  const list = sortedJobs(), pos = list.findIndex(x => x.id === id) + 1;
  const rankBadge = $("#jmRank"); rankBadge.className = "jm-rank " + r; rankBadge.textContent = r;
  $("#jmTitle").textContent = j.title_vi || j.title;
  $("#jmEn").innerHTML = `${esc(j.title)} · ${stBadge(j.status)} · <span style="color:var(--text-3)">Tờ ${pos}/${list.length} (${esc(j.id)})</span>`;

  const warnings = [];
  if(!verifyDec?.choice || verifyDec.choice !== "done") warnings.push("Xác minh danh tính (ID) trên Upwork chưa chốt xong — nên hoàn tất trước khi bấm nộp đơn.");
  if(!engDec?.choice) warnings.push("Mức tiếng Anh trên profile chưa chốt (để Basic dễ bị bộ lọc loại sớm).");
  const readiness = warnings.length
    ? warnings.map(w => `<div class="jm-warn"><i class="ti ti-alert-triangle"></i><span>${esc(w)}</span></div>`).join("")
    : `<div class="jm-ok"><i class="ti ti-circle-check"></i><span>Các lựa chọn hồ sơ đã chốt trên bảng (ID, tiếng Anh${rateDec?.choice ? ", giá $" + esc(rateDec.choice) + "/hr" : ""}). Nhớ kiểm lại trên Upwork đã cập nhật chưa.</span></div>`;

  const pts = jobTalkingPoints(j);
  $("#jmBody").innerHTML = `
    <div class="jm-stats">
      <div class="jm-stat"><small>Thù lao đề xuất</small><b>${esc(j.pay)}</b></div>
      <div class="jm-stat"><small>Cấp độ yêu cầu</small><b>${esc(j.level || "Chưa ghi")}</b></div>
      <div class="jm-stat"><small>Độ phù hợp</small><b>${fitOf(j) ? `${fitOf(j)}/5 sao · Hạng ${r}` : `Hạng ${r}`}</b></div>
      <div class="jm-stat"><small>Connects hiện có</small><b>${state.connects} Connects</b></div>
    </div>
    ${readiness}
    <div class="jm-box">
      <h3><i class="ti ti-target-arrow"></i>Lý do khớp hồ sơ (${esc(j.why)})</h3>
      <ul class="jm-list">${pts.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
    </div>
    <div class="jm-box">
      <h3><i class="ti ti-checklist"></i>Lưu ý trước khi gửi Proposal</h3>
      <ul class="jm-list">
        <li>Đọc kỹ mô tả gốc trên Upwork, trả lời thẳng vào bài toán đầu tiên của khách trong 2 dòng đầu.</li>
        <li>Mức giá đã chốt trên bảng: <b>${rateDec?.choice ? "$" + esc(rateDec.choice) + "/hr" : "Chưa chốt"}</b> (Hội trưởng tự sửa trên Upwork) — cân đối theo thù lao job (${esc(j.pay)}).</li>
        <li>Đính kèm ảnh/demo từ dự án cá nhân; không dùng tài liệu, dữ liệu hay demo của công ty (h16).</li>
      </ul>
    </div>
    <div class="jm-box jm-folder" id="jmFolder">${j.folder
      ? `<h3><i class="ti ti-folder"></i>Thư mục dự án</h3><p class="jm-path" title="${esc(j.folder)}">${esc(j.folder)}</p>
         <div class="jm-fbtns"><button class="b" data-openfolder="${esc(j.id)}"><i class="ti ti-folder-open"></i>Mở thư mục</button>${["yeu_cau","lam","giao_khach"].map(x => `<button class="b ghost" data-openfolder="${esc(j.id)}" data-sub="${x}">${x}/</button>`).join("")}</div>
         <div class="jm-files" id="jmFiles"><small>Đang đọc tệp…</small></div>`
      : `<h3><i class="ti ti-folder-plus"></i>Thư mục dự án</h3><p class="jm-path">Bấm <b>Nhận nhiệm vụ</b> là tự tạo thư mục (yeu_cau, lam, giao_khach) để cả hội làm việc trong đó.</p>
         <div class="jm-fbtns"><button class="b ghost" data-mkfolder="${esc(j.id)}"><i class="ti ti-folder-plus"></i>Tạo thư mục ngay</button></div>`}</div>
    <div class="jm-actions">
      <div class="seg">${ACT.map(([s, ic, n]) => `<button class="${j.status === s ? "on" : ""}" data-job="${esc(j.id)}" data-st="${s}"><i class="ti ${ic}"></i>${n}</button>`).join("")}</div>
      <a class="upbtn" href="${jobURL(j)}" target="_blank" rel="noopener"><i class="ti ti-external-link"></i>Mở trên Upwork</a>
      <button class="propbtn" data-prop="${esc(j.id)}"><i class="ti ti-sparkles"></i>Soạn Proposal (→ Claude)</button>
    </div>`;
  if(j.folder) loadJobFiles(j.id);
  const wasOpen = !$("#jobModal").classList.contains("hide");
  if(!wasOpen) jobReturnFocus = document.activeElement;
  $("#jobModal").classList.remove("hide");
  if(!wasOpen) $("#jmClose")?.focus();
}
$("#jobModal").addEventListener("keydown", e => {   // giữ Tab trong hộp chi tiết
  if(e.key !== "Tab") return;
  const f = [...$("#jobModal").querySelectorAll("button,a[href],input,textarea,select,[tabindex]:not([tabindex='-1'])")].filter(x => !x.disabled && x.offsetParent);
  if(!f.length) return;
  if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
  else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
});
async function loadJobFiles(id){
  let html;
  try{
    const r = await api("/api/jobfiles?id=" + encodeURIComponent(id));
    const fs = r.files.filter(f => !["README.md", "NHAT_KY.md"].includes(f.path));
    html = fs.length ? `<ul>${fs.slice(0, 30).map(f => `<li><i class="ti ti-file"></i>${esc(f.path)}<small>${fmtSize(f.size)}</small></li>`).join("")}</ul>${fs.length > 30 ? `<small>… và ${fs.length - 30} tệp nữa</small>` : ""}`
      : `<small>Chưa có tệp nào ngoài README và NHAT_KY. Thả mô tả của khách vào yeu_cau/.</small>`;
  }catch(e){ html = `<small>Không đọc được thư mục: ${esc(e.message)}</small>`; }
  if(activeJobId === id && $("#jmFiles")) $("#jmFiles").innerHTML = html;
}
async function loadCheckup(){
  checkBusy = true; if(view === "dash" && dPage === "checkup") renderDash(true);
  try{ checkData = await api("/api/checkup"); }
  catch(e){ toast("Không kiểm tra được: " + e.message); }
  checkBusy = false;
  if(view === "dash" && dPage === "checkup") renderDash(true);
}
/* ---------- Nhóm Công ty: phiên Claude trên máy (mỗi phiên một nhân vật Claude) + chuyển tin qua Claude trực ---------- */
let phList = [], phBox = {tin:[], truc:false}, phGoiY = [], phDraft = "", phTarget = "", phManual = false, phSgTimer = null, phBusy = false, phKey = "";
const PH_ST = {dang_lam:["Đang làm","#2563c9"], cho_duyet:["Chờ Hội trưởng","#c2410c"], xong:["Vừa xong","#15803d"], loi:["Lỗi","#b91c1c"], ranh:["Rảnh","#64748b"]};
const PH_OB = {cho:["ti-clock","chờ Claude trực"], da_chuyen:["ti-circle-check","đã chuyển"], xep_hang:["ti-hourglass","xếp hàng"], loi:["ti-alert-triangle","lỗi"]};
const phClip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
async function loadPhien(){
  if(wsNow() !== "congty") return;
  try{
    const [p, h] = await Promise.all([api("/api/phien"), api("/api/phien/hop-thu")]);
    phList = p.phien || []; phBox = h;
    const key = JSON.stringify([phList.map(s => [s.id, s.status, s.updated]), h]);
    if(key === phKey) return;
    phKey = key;
    world?.syncSessions?.(phList);
    if(state) renderHud();
    if(view === "dash" && dPage === "phien") renderPhienParts();
    else if(view === "dash" && dPage === "home") renderDash(true);
  }catch(e){ /* bảng Freelance hoặc mất kết nối: bỏ qua lượt này */ }
}
setInterval(() => { if(!document.hidden && wsNow() === "congty" && (dPage === "phien" || dPage === "home" || view !== "dash")) loadPhien(); }, 4000);
function phCrewHtml(){
  if(!phList.length) return `<p class="lead">Chưa thấy phiên Claude nào trên máy trong 14 ngày gần đây.</p>`;
  return `<div class="ph-grid">${phList.map(s => { const [lb, c] = PH_ST[s.status] || [esc(s.status), "#64748b"]; return `
    <div class="ph-card ${s.id === phTarget ? "on" : ""}" data-ph-pick="${esc(s.id)}" title="Bấm để chọn làm phiên nhận tin">
      <div class="ph-head"><b>${esc(phClip(s.title, 40))}</b><span class="ph-st" style="--c:${c}">${lb}</span></div>
      <small class="ph-proj">${esc(s.project || "")} · ${fmtWhen(s.updated)}</small>
      ${s.prompt ? `<div class="ph-line"><i class="ti ti-message"></i>${esc(phClip(s.prompt, 140))}</div>` : ""}
      ${s.reply ? `<div class="ph-line reply"><i class="ti ti-robot"></i>${esc(phClip(s.reply, 220))}</div>` : ""}
    </div>`; }).join("")}</div>`;
}
function phOutHtml(){
  const list = (phBox.tin || []).slice(0, 6);
  return `<div class="ph-truc ${phBox.truc ? "on" : ""}"><i class="ti ${phBox.truc ? "ti-eye" : "ti-eye-off"}"></i>${phBox.truc ? "Claude trực đang canh hộp thư" : "Claude trực chưa canh (bật Trực trên bàn tròn) – tin sẽ chờ"}</div>` +
    (list.length ? list.map(m => { const [ic, lb] = PH_OB[m.status] || ["ti-point", esc(m.status)]; return `<div class="ph-ob ${esc(m.status)}" title="${esc(m.note || "")}"><i class="ti ${ic}"></i><b>${esc(phClip(m.target_title, 26))}</b> · ${lb} · ${esc(phClip(m.text, 70))}</div>`; }).join("") : `<small>Chưa có tin nào.</small>`);
}
function phSuggestHtml(){
  return phGoiY.length ? `<span class="ph-hint">Hợp với:</span>` + phGoiY.map(g => `<button class="ph-sg ${g.id === phTarget ? "on" : ""}" data-ph-pick="${esc(g.id)}" title="Khớp: ${esc(g.hits.join(", "))}">${esc(phClip(g.title, 22))} ${g.pct}%</button>`).join("")
    : phDraft.trim() ? `<span class="ph-hint">Chưa đoán được phiên nào – bấm chọn một phiên bên dưới</span>` : "";
}
/* Ô chọn phiên nhận: dựng bằng new Option (chữ là text, không qua HTML). */
function fillPhTarget(sel){
  const opt = (text, value, on) => new Option(text, value, on, on);
  sel.replaceChildren(opt("— chọn phiên nhận —", "", false), ...phList.map(s => opt(`${phClip(s.title, 40)} · ${s.project || ""}`, s.id, s.id === phTarget)));
}
function renderPhienParts(){
  // HTML ghép từ esc(); lọc thêm qua DOMPurify khi thư viện đã tải (CDN lỗi thì vẫn dùng chuỗi đã esc)
  const set = (id, html) => { const el = $("#" + id); if(el) el.innerHTML = DOMPurify ? DOMPurify.sanitize(html) : html; };
  set("phCrew", phCrewHtml()); set("phOut", phOutHtml()); set("phSg", phSuggestHtml());
  const sel = $("#phTarget"); if(sel && document.activeElement !== sel) fillPhTarget(sel);
}
async function phSuggest(){
  if(!phDraft.trim()){ phGoiY = []; renderPhienParts(); return; }
  try{
    phGoiY = (await api("/api/phien/phan-loai?text=" + encodeURIComponent(phDraft))).goi_y || [];
    if(!phManual && phGoiY[0]) phTarget = phGoiY[0].id;
  }catch(e){ phGoiY = []; }
  renderPhienParts();
}
async function phSend(){
  const text = phDraft.trim();
  if(phBusy) return;
  if(!text || !phTarget) return toast(!text ? "Chưa có nội dung" : "Chưa chọn phiên nhận");
  phBusy = true;
  try{
    const r = await api("/api/phien/chuyen", {text, target: phTarget});
    phDraft = ""; phGoiY = []; phManual = false; phKey = "";
    const ta = $("#phMsg"); if(ta) ta.value = "";
    toast("Đã bỏ vào hộp thư → " + r.tin.target_title);
    await loadPhien(); renderPhienParts();
  }catch(e){ toast("Không gửi được: " + e.message); }
  finally{ phBusy = false; }
}
document.addEventListener("click", e => {
  const p = e.target.closest("[data-ph-pick]");
  if(p){ phTarget = p.dataset.phPick; phManual = true; renderPhienParts(); return; }
  const g = e.target.closest("[data-ph-go]");   // từ Tổng quan: mở trang Phiên Claude, chọn sẵn phiên
  if(g){ phTarget = g.dataset.phGo; phManual = true; goPage("phien"); return; }
  if(e.target.closest("#phSend")) phSend();
});
document.addEventListener("input", e => {
  if(e.target.id === "phMsg"){ phDraft = e.target.value; clearTimeout(phSgTimer); phSgTimer = setTimeout(phSuggest, 300); }
});
document.addEventListener("change", e => { if(e.target.id === "phTarget"){ phTarget = e.target.value; phManual = true; renderPhienParts(); } });
document.addEventListener("keydown", e => { if(e.target.id === "phMsg" && e.key === "Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); phSend(); } });

async function loadMdFiles(){
  try{ mdFiles = (await api("/api/mdlist")).files; }
  catch(e){ mdFiles = []; toast("Không đọc được thư viện báo cáo: " + e.message); }
  if(view === "dash" && dPage === "reports") renderDash();
}

/* ---------- Task AI: lệnh Hội trưởng giao và các bạn làm chưa ---------- */
const AI_ST = {wait:["Chờ nhận","ti-clock"], doing:["Đang làm","ti-loader-2"], rep:["Đã trả lời","ti-message-check"], done:["Xong","ti-circle-check"]};
function aiTasks(){
  const ms = state?.messages || [], typing = state?.typing || {}, out = [];
  ms.forEach((m, i) => {
    if(m.from !== "user" || (m.kind && m.kind !== "ask")) return;
    const to = m.to || ["claude"], seen = m.seen_by || (m.seen ? ["claude"] : []);
    const per = to.map(a => {
      const r = seen.includes(a) ? ms.slice(i + 1).find(x => x.from === a && chOf(x) === chOf(m)) : null;
      return {a, r, st: seen.includes(a) ? "rep" : typing[a] ? "doing" : "wait"};
    });
    const st = m.ai_done ? "done" : per.every(p => p.st === "rep") ? "rep" : per.some(p => p.st !== "wait") ? "doing" : "wait";
    out.push({m, per, st});
  });
  return out.reverse();
}

const DASH = {
  phien(){
    if(wsNow() !== "congty") return `<p class="lead">Trang này chỉ có ở nhóm Công ty.</p>`;
    if(!phList.length && !phKey) loadPhien();
    return `<div class="card ph-send"><h3><i class="ti ti-send"></i>Nhắn một phiên Claude</h3>
        <p class="lead">Mỗi phiên Claude trên máy là một nhân vật Claude. Viết tin, bảng tự đoán phiên hợp nhất; Claude trực chuyển nguyên văn vào phiên đó. Kết quả hiện ở thẻ phiên bên dưới.</p>
        <textarea id="phMsg" rows="3" placeholder="Vd: kiểm tra GSM phường mới nhận…">${esc(phDraft)}</textarea>
        <div id="phSg" class="ph-sgs">${phSuggestHtml()}</div>
        <div class="ph-row"><select id="phTarget"></select><button id="phSend" class="b main"><i class="ti ti-send"></i>Gửi</button></div>
        <div id="phOut" class="ph-out">${phOutHtml()}</div></div>
      <div class="card"><h3><i class="ti ti-users-group"></i>Nhân vật Claude (${phList.length}) · Codex · Gemini ở bàn tròn</h3><div id="phCrew">${phCrewHtml()}</div></div>`;
  },
  aitasksList(){
    const q = dSearchQ.aitasks;
    const list = aiTasks().filter(t => (dF.ai === "all" || (dF.ai === "todo" ? t.st !== "done" : dF.ai === "done" ? t.st === "done" : dF.ai === "rep" ? t.st === "rep" : t.st === "wait" || t.st === "doing"))
      && matchQuery(q, t.m.text, t.per.map(p => NAMES[p.a]).join(" ")));
    if(!list.length) return '<div class="card"><p class="empty">Không có lệnh nào khớp.</p></div>';
    return `<div class="ait-list">${list.map(({m, per, st}) => `<article class="ait ${st}">
      <header><span class="ait-st ${st}"><i class="ti ${AI_ST[st][1]}${st === "doing" ? " spin" : ""}"></i>${AI_ST[st][0]}</span>
        <b>Lệnh #${esc(m.seq ?? "")}</b><small>${esc(dayLabel(m.time))} ${fmtTime(m.time)} · giao ${esc(per.map(p => NAMES[p.a] || p.a).join(", "))}</small>
        <button class="b ait-btn" data-aidone="${esc(m.seq ?? "")}" data-v="${m.ai_done ? "0" : "1"}"><i class="ti ${m.ai_done ? "ti-arrow-back-up" : "ti-check"}"></i>${m.ai_done ? "Mở lại" : "Đánh dấu xong"}</button></header>
      <div class="ait-text mdc">${md(m.text)}</div>${filesHtml(m.files)}
      <div class="ait-per">${per.map(p => `<div class="ait-a ${p.st}"><span class="face ${esc(p.a)}">${INIT[p.a] || "?"}</span><b>${esc(NAMES[p.a] || p.a)}</b><span class="ait-st ${p.st}">${AI_ST[p.st][0]}</span>
        ${p.r ? `<details><summary>Xem trả lời (${fmtTime(p.r.time)})</summary><div class="mdc">${md(p.r.text)}</div>${mdLinks(p.r.text)}</details>` : ""}</div>`).join("")}</div>
    </article>`).join("")}</div>`;
  },
  aitasks(){
    const all = aiTasks(), c = k => all.filter(t => k === "open" ? t.st === "wait" || t.st === "doing" : t.st === k).length;
    return `<p class="lead2">Mỗi lệnh anh giao trên bàn tròn: ai nhận, đã trả lời chưa, báo cáo kèm theo. Đã trả lời chưa chắc là xong: anh xem rồi bấm "Đánh dấu xong".</p>` +
      tiles([["todo", "Chưa xong", all.length - c("done")], ["open", "Chưa trả lời", c("open")], ["rep", "Chờ anh duyệt", c("rep")], ["done", "Xong", c("done")], ["all", "Tất cả", all.length]], dF.ai, "aif") +
      `<div class="subbar">${searchBox("aitasks", "Tìm trong lệnh đã giao…")}</div>
      <div id="dListWrap">${this.aitasksList()}</div>`;
  },
  home(){
    const J = state.jobs, T = state.tasks, D = state.decisions, hl = state.health || {}, av = state.available || {};
    const open = J.filter(jobOpen), rankS = open.filter(j => rank(j) === "S").length;
    const pend = D.filter(d => !d.choice), done = T.filter(t => t.status === "done").length;
    const pct = T.length ? Math.round(done / T.length * 100) : 0, members = Object.keys(INIT);
    const on = members.filter(a => av[a] && (hl[a]?.status || "ok") === "ok");
    const kpi = (icon, c, val, label, sub, attrs) => `<button class="kpi" ${attrs}><span class="kic" style="--c:${c}"><i class="ti ${icon}"></i></span><b>${val}</b><span class="kl">${label}</span><small>${sub}</small></button>`;
    const top = open.slice().sort((a, b) => ORDER[rank(a)] - ORDER[rank(b)] || (b.fit || 0) - (a.fit || 0)).slice(0, 5);
    const recent = state.messages.filter(m => m.from !== "system").slice(-6).reverse();
    const groups = [...new Set(T.map(t => t.group))];
    const banTodo = T.filter(t => t.owner === "ban" && t.status !== "done").slice(0, 5);

    const pendBanner = pend.length ? `
      <section class="need-decide" aria-label="Cần Hội trưởng quyết">
        <div class="need-head">
          <h2><i class="ti ti-crown"></i>Cần Hội trưởng quyết <span class="need-cnt">${pend.length}</span></h2>
          <button class="lnk" data-page="decisions">Mở trang Sắc lệnh <i class="ti ti-arrow-right"></i></button>
        </div>
        <div class="pend-list">${pend.map(d => {
          const recOpt = d.recommended ? d.options.find(o => o.value === d.recommended) : null;
          return `<div class="pend-item">
            <div class="pend-top"><i class="ti ${esc(d.icon || "ti-crown")}"></i><div><b>${esc(d.question)}</b><small>${esc(d.hint)}</small></div></div>
            <div class="pend-foot">
              ${recOpt ? `<span class="rec-pill"><i class="ti ti-bulb"></i>Gợi ý: ${esc(recOpt.label)}</span>` : ""}
              <button class="go-dec" data-go-dec="${esc(d.id)}">Xem &amp; quyết <i class="ti ti-arrow-right"></i></button>
            </div>
          </div>`;
        }).join("")}</div>
      </section>` : "";

    const CT = wsNow() === "congty";   // Công ty: phiên Claude thay cho nhiệm vụ Upwork, không có Connects
    if(CT && !phList.length && !phKey) loadPhien();
    const PH_ORD = ["dang_lam", "cho_duyet", "loi", "xong", "ranh"];
    const phTop = phList.slice().sort((a, b) => PH_ORD.indexOf(a.status) - PH_ORD.indexOf(b.status)).slice(0, 5);
    const kpiJobs = CT
      ? kpi("ti-users-group", "#2563c9", `${phList.filter(s => s.status === "dang_lam").length}/${phList.length}`, "Phiên Claude đang làm", `${phList.filter(s => s.status === "cho_duyet").length} phiên chờ Hội trưởng`, 'data-page="phien"') +
        kpi("ti-target-arrow", "#2f8e42", (state.goals || []).filter(g => g.status !== "done").length, "Việc lớn đang chạy", "giao ở trang Điều phối", 'data-page="coord"')
      : kpi("ti-briefcase", "#2563c9", open.length, "Nhiệm vụ đang mở", `${rankS} hạng S · ${J.filter(j => j.status === "want").length} đã nhận`, 'data-page="jobs" data-jf="open"') +
        kpi("ti-send", "#2f8e42", J.filter(j => j.status === "applied").length, "Đã nộp đơn", "chờ khách phản hồi", 'data-page="jobs" data-jf="applied"');
    const phCard = `<section class="card"><h3><i class="ti ti-users-group"></i>Phiên Claude trên máy<button class="lnk" data-page="phien">Phiên Claude</button></h3>
          ${phTop.length ? `<div class="topjob-list">${phTop.map(s => { const [lb, c] = PH_ST[s.status] || [esc(s.status), "#64748b"]; return `<div class="topjob">
            <div class="topjob-main"><b>${esc(phClip(s.title, 48))}</b><small>${esc(s.project || "")} · ${fmtWhen(s.updated)}</small></div>
            <div class="topjob-act"><span class="ph-st" style="--c:${c}">${lb}</span><button class="ib" data-ph-go="${esc(s.id)}" title="Nhắn phiên này" aria-label="Nhắn phiên này"><i class="ti ti-send"></i></button></div>
          </div>`; }).join("")}</div>` : '<p class="empty">Đang đọc các phiên Claude trên máy…</p>'}
        </section>`;
    return `${pendBanner}
    <div class="kpis">
      ${kpiJobs}
      ${kpi("ti-crown", "#d7263d", pend.length, "Sắc lệnh chờ quyết", pend.length ? "cần Hội trưởng chốt" : `đã chốt đủ ${D.length}/${D.length}`, 'data-page="decisions"')}
      ${kpi("ti-checklist", "#f28a2e", `${done}/${T.length}`, "Việc hội đã xong", `<span class="kprog"><i style="width:${pct}%"></i></span>${pct}%`, 'data-page="tasks" data-tf="open"')}
      ${CT ? "" : `<div class="kpi"><span class="kic" style="--c:#6f42c1"><i class="ti ti-diamond"></i></span><b>${state.connects}</b><span class="kl">Connects còn lại</span><small class="kpm"><button class="pm2" data-conn="-1" aria-label="Bớt 1 Connect">−</button><button class="pm2" data-conn="1" aria-label="Thêm 1 Connect">+</button></small></div>`}
      ${kpi("ti-users", "#1f9e6e", `${on.length}/${members.length}`, "Thành viên đang trực", members.map(a => `<span class="hdot ${av[a] ? esc(hl[a]?.status || "ok") : "unknown"}" title="${NAMES[a]}: ${esc(av[a] ? HEALTH_LABEL[hl[a]?.status || "ok"] || hl[a]?.status : "chưa cài")}"></span>${NAMES[a]}`).join(" "), 'data-ui="chatOpen" title="Mở bàn tròn"')}
    </div>
    <div class="bento">
      <div class="bento-col">
        ${CT ? phCard : `<section class="card"><h3><i class="ti ti-flame"></i>Nhiệm vụ nên ưu tiên<button class="lnk" data-page="jobs" data-jf="open">Bảng nhiệm vụ</button></h3>
          ${top.length ? `<div class="topjob-list">${top.map(j => `<div class="topjob">
            <span class="rk ${rank(j)}">${rank(j)}</span>
            <div class="topjob-main"><a href="${jobURL(j)}" target="_blank" rel="noopener">${esc(j.title_vi || j.title)}</a><small>${esc(j.pay)} · ${esc(j.why)}</small></div>
            <div class="topjob-act">${stBadge(j.status)}<button class="ib" data-jobdetail="${esc(j.id)}" title="Xem chi tiết nhiệm vụ" aria-label="Xem chi tiết nhiệm vụ"><i class="ti ti-file-description"></i></button><button class="ib" data-prop="${esc(j.id)}" title="Soạn proposal" aria-label="Soạn proposal"><i class="ti ti-sparkles"></i></button><button class="ib" data-jump-job="${esc(j.id)}" title="Xem trên bảng Nhiệm vụ" aria-label="Xem trên bảng Nhiệm vụ"><i class="ti ti-arrow-up-right"></i></button></div>
          </div>`).join("")}</div>` : '<p class="empty">Chưa có nhiệm vụ đang mở.</p>'}
        </section>`}
        <section class="card"><h3><i class="ti ti-user-check"></i>Việc ưu tiên của Hội trưởng<button class="lnk" data-page="tasks" data-tf="open">Xem tất cả</button></h3>
          ${banTodo.length ? banTodo.map(t => `<div class="ban-task"><button class="cb" data-task="${esc(t.id)}" title="Đổi trạng thái" aria-label="Đổi trạng thái">${t.status === "doing" ? '<i class="ti ti-dots" style="color:#b86a00"></i>' : ""}</button><span class="bt-t">${esc(t.title)}</span><span class="bt-g">${esc(t.group)}</span></div>`).join("") : '<p class="empty"><i class="ti ti-circle-check"></i>Hội trưởng đã hoàn thành các việc hiện có.</p>'}
        </section>
      </div>
      <div class="bento-col">
        <section class="card"><h3><i class="ti ti-history"></i>Hoạt động gần đây<button class="lnk" data-page="log">Nhật ký</button></h3>
          <div class="feed" id="homeRecentFeed">${recent.map(feedRow).join("") || '<p class="empty">Chưa có hoạt động.</p>'}</div>
        </section>
        <section class="card"><h3><i class="ti ti-chart-bar"></i>Tiến độ theo nhóm<button class="lnk" data-page="tasks" data-tf="all">Việc hội</button></h3>
          ${groups.map(gr => { const ts = T.filter(t => t.group === gr), dn = ts.filter(t => t.status === "done").length, p = Math.round(dn / ts.length * 100);
            return `<button class="gprog" data-page="tasks" data-tf="open" data-tg="${esc(gr)}"><span>${esc(gr)}</span><span class="kprog"><i style="width:${p}%"></i></span><small>${dn}/${ts.length}</small></button>`; }).join("")}
        </section>
      </div>
    </div>`;
  },
  jobsList(){
    const J = state.jobs, q = dSearchQ.jobs;
    const F = [["open","Đang mở", jobOpen], ["S","Hạng S", j => rank(j) === "S"], ["new","Mới", j => !j.status || j.status === "new"], ["want","Đã nhận", j => j.status === "want"],
               ["applied","Đã nộp", j => j.status === "applied"], ["skip","Bỏ qua", j => j.status === "skip"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.jobs) || F[0];
    const list = J.filter(j => f[2](j) && matchQuery(q, j.title_vi, j.title, j.pay, j.level, j.why)).sort((a, b) => ORDER[rank(a)] - ORDER[rank(b)] || (b.fit || 0) - (a.fit || 0));
    const ACT = [["want","ti-hand-grab","Nhận"], ["applied","ti-send","Đã nộp"], ["skip","ti-x","Bỏ qua"]];
    return list.length ? `<div class="job-list">${list.map(j => { const r = rank(j); return `
      <article data-row="${esc(j.id)}" class="job-card ${j.status === "skip" ? "dim" : ""} ${j.folder ? "has-folder" : ""}">
        <div class="job-rankcol">
          <span class="rk ${r}">${r}</span>
          ${fitOf(j) ? `<span class="job-fit" title="Mức độ phù hợp ${fitOf(j)}/5">${fitOf(j)}/5</span>` : ""}
        </div>
        <div class="job-main">
          <div class="job-title-row">
            <a class="job-title" href="${jobURL(j)}" target="_blank" rel="noopener" title="Mở trên Upwork">${esc(j.title_vi || j.title)} <i class="ti ti-external-link" style="font-size:13px;vertical-align:-1px"></i></a>
            ${stBadge(j.status)}
          </div>
          <div class="job-en">${esc(j.title)}</div>
          <div class="job-meta">
            <span class="jchip pay"><i class="ti ti-coin" style="font-size:14px;vertical-align:0"></i>${esc(j.pay)}</span>
            ${j.level ? `<span class="jchip">${esc(j.level)}</span>` : ""}
            <span class="jchip why">Hợp vì: ${esc(j.why)}</span>
          </div>
        </div>
        <div class="job-act">
          <button class="b" data-jobdetail="${esc(j.id)}" title="Xem chi tiết từng mục của nhiệm vụ"><i class="ti ti-file-description"></i>Chi tiết</button>
          <div class="seg">${ACT.map(([s, ic, n]) => `<button class="${j.status === s ? "on" : ""}" data-job="${esc(j.id)}" data-st="${s}" title="${n}${j.status === s ? " – bấm lần nữa để bỏ" : ""}"><i class="ti ${ic}"></i>${n}</button>`).join("")}</div>
          <button class="propbtn" data-prop="${esc(j.id)}" title="Mở Bàn tròn & điền sẵn yêu cầu viết proposal"><i class="ti ti-sparkles"></i><span>Proposal</span></button>
        </div>
      </article>`; }).join("")}</div>` : '<div class="card"><p class="empty">Không có nhiệm vụ khớp bộ lọc.</p></div>';
  },
  jobs(){
    const J = state.jobs;
    const F = [["open","Đang mở", jobOpen], ["S","Hạng S", j => rank(j) === "S"], ["new","Mới", j => !j.status || j.status === "new"], ["want","Đã nhận", j => j.status === "want"],
               ["applied","Đã nộp", j => j.status === "applied"], ["skip","Bỏ qua", j => j.status === "skip"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.jobs) || F[0];
    return tiles(F.map(([k, n, fn]) => [k, n, J.filter(fn).length]), f[0], "jf") +
      `<div class="subbar">
        ${searchBox("jobs", "Lọc theo tên, kỹ năng (PostGIS, CAD, QGIS…)")}
        <div class="conn-pill" title="Số Connects Upwork hiện có"><i class="ti ti-diamond"></i><span>Connects:</span><b>${state.connects}</b><button class="pm2" data-conn="-1" aria-label="Bớt 1 Connect">−</button><button class="pm2" data-conn="1" aria-label="Thêm 1 Connect">+</button></div>
      </div>
      <div id="dListWrap">${this.jobsList()}</div>`;
  },
  tasksList(){
    const T = state.tasks, inG = t => (dF.group === "all" || t.group === dF.group) && (!dF.mine || t.owner === "ban"), q = dSearchQ.tasks;
    const F = [["open","Chưa xong", t => t.status !== "done"], ["todo","Chưa làm", t => (t.status || "todo") === "todo"], ["doing","Đang làm", t => t.status === "doing"],
               ["done","Xong", t => t.status === "done"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.tasks) || F[0], list = T.filter(t => f[2](t) && inG(t) && matchQuery(q, t.id, t.title, t.group, OWNER_NAME[t.owner] || t.owner));
    return list.length ? `<div class="task-list">${list.map(t => { const st = t.status || "todo"; return `
      <div data-row="${esc(t.id)}" class="task-card task2 ${esc(st)}">
        <button class="cb" data-task="${esc(t.id)}" title="Đổi: chưa làm → đang làm → xong" aria-label="Đổi trạng thái">${st === "done" ? '<i class="ti ti-check"></i>' : st === "doing" ? '<i class="ti ti-dots" style="color:#b86a00"></i>' : ""}</button>
        <div class="task-main">
          <div class="tt2">${esc(t.title)}</div>
          <div class="task-sub"><span class="task-st ${esc(st)}">${esc(TASK_ST_UP[st] || st)}</span><span>${esc(t.id)}</span></div>
        </div>
        <div class="task-right">
          <span class="task-grp">${esc(t.group)}</span>
          <span class="who ${esc(t.owner)}">${esc(OWNER_NAME[t.owner] || "Hội trưởng")}</span>
          ${st !== "done" ? `<button class="propbtn" data-asktask="${esc(t.id)}" title="Mở Bàn tròn & điền sẵn lệnh giao việc"><i class="ti ti-message-2"></i><span>Giao</span></button>` : ""}
        </div>
      </div>`; }).join("")}</div>` : '<div class="card"><p class="empty">Không có việc khớp bộ lọc.</p></div>';
  },
  tasks(){
    const T = state.tasks, groups = [...new Set(T.map(t => t.group))], inG = t => (dF.group === "all" || t.group === dF.group) && (!dF.mine || t.owner === "ban");
    const F = [["open","Chưa xong", t => t.status !== "done"], ["todo","Chưa làm", t => (t.status || "todo") === "todo"], ["doing","Đang làm", t => t.status === "doing"],
               ["done","Xong", t => t.status === "done"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.tasks) || F[0];
    return tiles(F.map(([k, n, fn]) => [k, n, T.filter(t => fn(t) && inG(t)).length]), f[0], "tf") +
      `<div class="subbar">${searchBox("tasks", "Tìm việc theo tên, mã (h9, p1…), người làm")}</div>
      <div class="chips2">
        ${["all", ...groups].map(gr => `<button class="fbtn ${dF.group === gr ? "on" : ""}" data-tg="${esc(gr)}">${gr === "all" ? "Mọi nhóm" : esc(gr)}</button>`).join("")}
        <button class="fbtn mine-btn ${dF.mine ? "on" : ""}" data-tmine="1"><i class="ti ti-user-check" style="font-size:14px;vertical-align:-2px"></i> Chỉ việc của tôi</button>
      </div>
      <div id="dListWrap">${this.tasksList()}</div>`;
  },
  decisions(){
    const pend = state.decisions.filter(d => !d.choice), done = state.decisions.filter(d => d.choice);
    const ret = homeReturn ? `<div class="retbar"><button class="b" data-back-home="1"><i class="ti ti-arrow-left"></i>Quay lại Tổng quan</button><span>Đang xem sắc lệnh cần quyết — chọn phương án rồi bấm quay lại.</span></div>` : "";
    return ret + `<p class="lead2">Những việc chỉ Hội trưởng được quyết. Bấm chọn là cả hội nhận được ngay.</p>` +
      (pend.length ? `<h4 class="sec">Chờ quyết (${pend.length})</h4>` + pend.map(decreeCard).join("") : '<p class="empty"><i class="ti ti-circle-check"></i>Không còn sắc lệnh nào chờ.</p>') +
      (done.length ? `<h4 class="sec">Đã chốt (${done.length})</h4>` + done.map(decreeCard).join("") : "");
  },
  logList(){
    const all = state.messages, q = dSearchQ.log;
    const list = all.filter(m => (dF.log === "all" || m.from === dF.log) && matchQuery(q, m.text, NAMES[m.from])).slice(-200).reverse();
    let day = "", rows = "";
    for(const m of list){ const d = dayLabel(m.time); if(d !== day){ day = d; rows += `<div class="fday">${esc(d)}</div>`; } rows += feedRow(m); }
    return `<div class="feed long">${rows || '<p class="empty">Chưa có hoạt động khớp.</p>'}</div>${list.length >= 200 ? '<p class="empty">Đang hiện 200 tin gần nhất.</p>' : ""}`;
  },
  log(){
    const F = [["all","Tất cả"], ["user","Hội trưởng"], ["claude","Claude"], ["codex","Codex"], ["gemini","Gemini"], ["system","Trạm canh"]];
    const all = state.messages;
    return tiles(F.map(([k, n]) => [k, n, k === "all" ? all.length : all.filter(m => m.from === k).length]), dF.log, "lf") +
      `<div class="subbar">${searchBox("log", "Tìm trong nhật ký trao đổi…")}</div>
      <section class="card" id="dListWrap">${this.logList()}</section>`;
  },
  reportsList(){
    if(!mdFiles) return "";
    const q = dSearchQ.reports, list = mdFiles.filter(f => matchQuery(q, f.path));
    return list.length ? `<div class="rep-list">${list.map(f => {
      const parts = f.path.split(/[\\/]/), name = parts.pop();
      return `<button class="rep-card" data-md="${esc(f.path)}"><span class="rep-ic"><i class="ti ti-file-text"></i></span><span class="rep-main"><b>${esc(name)}</b><small>${esc(parts.join("/") || ".")}</small></span><span class="rep-time">${new Date(f.mtime * 1000).toLocaleString("vi-VN", {dateStyle:"short", timeStyle:"short"})}</span></button>`;
    }).join("")}</div>` : '<div class="card"><p class="empty">Không có báo cáo khớp.</p></div>';
  },
  activity(){
    if(!actData) return '<p class="empty"><i class="ti ti-loader-2 spin"></i>Đang đọc hoạt động…</p>';
    const runs = actData.runs || [], live = runs.filter(r => r.status === "running");
    const since = t => { const s = Math.max(0, Math.round((Date.now() - new Date(t)) / 1000)); return s < 60 ? s + " giây" : Math.floor(s / 60) + " phút " + (s % 60) + " giây"; };
    const chName = c => !c || c === "roundtable" ? "Bàn tròn" : "Chat riêng";
    const st = s => RUN_ST[s] || [s, "ti-point"];
    return `<p class="lead2">Mỗi lượt Codex, Gemini chạy trên bảng: đang làm bước nào, mất bao lâu, kết quả. Tự làm mới mỗi 3 giây. Claude trực chạy ngoài bảng nên không hiện ở đây.</p>
      <h4 class="sec">Đang làm (${live.length})</h4>
      ${live.length ? live.map(r => `<section class="card act-live"><header><span class="face ${esc(r.agent)}">${INIT[r.agent] || "?"}</span><b>${esc(NAMES[r.agent] || r.agent)}</b>
          <small>${chName(r.ch)} · ${since(r.start)} · ${esc(r.id)}</small></header>
          <ol class="act-steps">${(actData.live[r.id] || []).map(x => `<li><time>${esc(x.t)}</time>${esc(x.text)}</li>`).join("") || '<li class="empty">Chưa có bước nào (đang đọc yêu cầu)…</li>'}</ol></section>`).join("")
        : '<div class="card"><p class="empty">Không thành viên nào đang làm.</p></div>'}
      <h4 class="sec">Sổ lượt chạy gần đây</h4>
      <section class="card"><div class="act-table">${runs.filter(r => r.status !== "running").map(r => `<div class="act-row ${esc(r.status)}">
          <span class="face ${esc(r.agent)}">${INIT[r.agent] || "?"}</span><b>${esc(NAMES[r.agent] || r.agent)}</b>
          <span>${chName(r.ch)}</span><span>${fmtTime(r.start)}</span><span>${r.secs != null ? r.secs + " giây" : ""}</span>
          <span class="act-st"><i class="ti ${st(r.status)[1]}"></i>${esc(st(r.status)[0])}</span>
          ${r.note ? `<small title="${esc(r.note)}">${esc(r.note)}</small>` : ""}</div>`).join("") || '<p class="empty">Chưa có lượt nào từ khi có sổ (06/12 tối).</p>'}</div></section>`;
  },
  coord(){
    const goals = [...(state.goals || [])].reverse();
    const left = iso => { const s = Math.round((new Date(iso) - Date.now()) / 1000); return s > 0 ? `còn ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "quá hạn"; };
    const form = `<section class="card goal-new"><b><i class="ti ti-target-arrow"></i> Giao việc lớn</b>
        <input data-gd="title" placeholder="Mục tiêu, vd: ${wsNow() === "congty" ? "Xong QAQC GSM phường mới tuần này" : "Nộp 3 proposal cho job GIS tuần này"}" value="${esc(goalDraft.title)}" maxlength="200">
        <textarea data-gd="desc" rows="2" placeholder="Chi tiết, hạn, tiêu chí xong (không bắt buộc)">${esc(goalDraft.desc)}</textarea>
        <div class="goal-act"><small>${wsNow() === "congty"
          ? "Claude trực chia việc con cho các phiên Claude trên máy (đúng dự án). Phiên làm xong tự báo về, Claude soát theo cổng xong, tối đa 3 lần trả lại, rồi tới anh duyệt cuối."
          : "Claude chia việc con, chọn người theo sở trường và sức lực. Codex, Gemini làm xong báo «XONG», Claude duyệt, tối đa 3 lần trả lại, rồi tới anh duyệt cuối."}</small>
        <button class="b pri" data-goalnew="1"><i class="ti ti-send"></i>Giao cho Claude</button></div></section>`;
    if(!goals.length) return form + '<div class="card"><p class="empty">Chưa có việc lớn nào.</p></div>';
    return form + goals.map(g => { const subs = g.subtasks || [], done = subs.filter(x => x.status === "done").length;
      return `<section class="card goal ${esc(g.status)}"><header><b>${esc(g.id)} · ${esc(g.title)}</b><span class="goal-st">${esc(GOAL_ST[g.status] || g.status)}</span>
          <small>${done}/${subs.length} việc con xong · ${esc(dayLabel(g.created))} ${fmtTime(g.created)}</small>
          ${g.status === "review" ? `<button class="b pri" data-approve="${esc(g.id)}"><i class="ti ti-check"></i>Duyệt cuối</button>` : ""}
          ${g.status === "done" ? `<button class="b" data-reopen="${esc(g.id)}"><i class="ti ti-arrow-back-up"></i>Mở lại</button>` : ""}</header>
        ${g.desc ? `<p class="goal-desc">${esc(g.desc)}</p>` : ""}
        ${subs.length ? `<div class="sub-table">${subs.map(x => { const st = SUB_ST[x.status] || [x.status, "ti-point"];
          return `<div class="sub-row ${esc(x.status)}"><span class="sub-id">${esc(x.id)}</span><span class="sub-title">${esc(x.title)}${x.note ? `<small>Lần sửa ${x.returns}: ${esc(x.note)}</small>` : ""}</span>
            ${String(x.owner).startsWith("phien:")   /* Công ty: việc con giao cho một phiên Claude trên máy */
              ? `<span class="sub-who" title="Phiên Claude «${esc(x.owner_title || "")}» · ${esc(x.owner.slice(6, 14))}"><span class="face claude">C</span>Phiên · ${esc(phClip(x.owner_title || x.owner.slice(6, 14), 32))}</span>`
              : `<span class="sub-who"><span class="face ${esc(x.owner)}">${INIT[x.owner] || "?"}</span>${esc(NAMES[x.owner] || x.owner)}</span>`}
            <span class="sub-st"><i class="ti ${st[1]}"></i>${esc(st[0])}</span>
            <span class="sub-meta">${x.returns ? `trả lại ${x.returns}/3` : ""}${x.status === "doing" && x.lease_until ? ` <i class="ti ti-lock"></i>${left(x.lease_until)}` : ""}</span>
            <span>${x.report ? `<button class="lnk" data-md="${esc(x.report)}"><i class="ti ti-file-text"></i>Báo cáo</button>` : ""}</span></div>`; }).join("")}</div>`
          : '<p class="empty">Claude chưa chia việc con.</p>'}</section>`; }).join("");
  },
  checkup(){
    const items = checkData?.items, bk = checkData?.backups || [];
    const ic = ok => ok === true ? '<i class="ti ti-circle-check ck-ok"></i>' : ok === false ? '<i class="ti ti-alert-triangle ck-bad"></i>' : '<i class="ti ti-circle-dashed ck-opt"></i>';
    const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
    return `<p class="lead2">Thành phần cần để bảng chạy đủ. Dấu xanh là sẵn sàng, tam giác đỏ là thiếu, vòng nét đứt là tuỳ chọn.
        <button class="lnk" data-recheck="1"><i class="ti ti-refresh ${checkBusy ? "spin" : ""}"></i>${checkBusy ? "Đang kiểm…" : "Kiểm lại"}</button></p>
      <section class="card ck-list">${items ? items.map(it => `<div class="ck-row">${ic(it.ok)}<b>${esc(it.name)}</b><span>${esc(it.detail)}</span>${it.fix ? `<small>${esc(it.fix)}</small>` : ""}</div>`).join("")
        : '<p class="empty"><i class="ti ti-loader-2 spin"></i>Đang kiểm tra máy…</p>'}</section>
      <h4 class="sec">Sao lưu nhóm ${wsNow() === "congty" ? "Công ty" : "Freelance"}</h4>
      <p class="lead2">Mỗi bản là một file zip gồm dữ liệu bảng, tệp đã gửi, thư mục thành viên và sổ ghi chép. Bảng tự sao lưu mỗi ngày một lần, giữ 15 bản mới nhất.
        Chuyển máy: chép file zip sang máy mới, giải nén vào thư mục quanly, chạy CAI_DAT.bat.</p>
      <div class="subbar"><button class="b" data-backup="1"><i class="ti ti-device-floppy"></i>Sao lưu ngay</button>
        <button class="b" data-openbk="1"><i class="ti ti-folder-open"></i>Mở thư mục sao lưu</button></div>
      <section class="card">${bk.length ? bk.map(b => `<div class="ck-row"><i class="ti ti-file-zip"></i><b>${esc(b.name)}</b><span>${kb(b.size)} · ${new Date(b.time * 1000).toLocaleString("vi-VN", {dateStyle:"short", timeStyle:"short"})}</span></div>`).join("")
        : '<p class="empty">Chưa có bản sao lưu nào.</p>'}</section>`;
  },
  reports(){
    if(!mdFiles) return '<p class="empty"><i class="ti ti-loader-2 spin"></i>Đang đọc thư viện báo cáo…</p>';
    return `<p class="lead2">File .md trong thư mục ${wsNow() === "congty" ? "Hội quán" : "freelancers"}, file mới sửa nằm trên. Bấm vào báo cáo để đọc.<button class="lnk" data-ui="mdReload"><i class="ti ti-refresh"></i>Làm mới</button></p>
      <div class="subbar">${searchBox("reports", "Tìm báo cáo theo tên file hoặc thư mục…")}</div>
      <div id="dListWrap">${this.reportsList()}</div>`;
  },
};

function keepDrafts(render){
  document.querySelectorAll("#dBody .note input").forEach(i => drafts[i.dataset.id] = i.value);
  const ae = document.activeElement;
  const fNote = ae?.matches?.("#dBody .note input") ? ae.dataset.id : null;
  const fSub = ae?.matches?.("#dBody [data-subq]") ? {key: ae.dataset.subq, start: ae.selectionStart, end: ae.selectionEnd} : null;
  const fGd = ae?.matches?.("#dBody [data-gd]") ? {key: ae.dataset.gd, start: ae.selectionStart, end: ae.selectionEnd} : null;
  render();
  if(fGd){ const el = document.querySelector(`#dBody [data-gd="${fGd.key}"]`); if(el){ el.focus(); el.setSelectionRange(fGd.start, fGd.end); } }
  if(fNote){ const el = document.querySelector(`#dBody .note input[data-id="${CSS.escape(fNote)}"]`); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  else if(fSub){ const el = document.querySelector(`#dBody [data-subq="${CSS.escape(fSub.key)}"]`); if(el){ el.focus(); if(fSub.start != null) el.setSelectionRange(fSub.start, fSub.end); } }
}

const wsNow = () => state && state.khong_gian === "congty" ? "congty" : "freelance";
/* h11: mỗi nhóm là một bảng riêng (cổng riêng, dữ liệu riêng). Chuyển nhóm = mở bảng của nhóm kia trên cùng máy. */
function goWs(ws){
  const port = state?.ws_ports?.[ws];
  if(!port) return toast("Chưa biết cổng của nhóm này");
  if(!/^(127\.0\.0\.1|localhost)$/.test(location.hostname))
    return toast("Nhóm " + (ws === "congty" ? "Công ty" : "Freelance") + " chỉ mở được trên máy chính (cổng " + port + "), chưa mở qua Tailscale");
  location.href = `${location.protocol}//${location.hostname}:${port}/`;
}
function renderDash(preserveScroll){
  if(!state) return;
  const body = $("#dBody"), prevScroll = preserveScroll ? body.scrollTop : null;
  $("#dName").textContent = state.guild ? state.guild.name : "Hội quán";
  document.body.classList.toggle("ws-congty", wsNow() === "congty");
  tryOwnCrest();
  if(!pagesNow().some(p => p[0] === dPage)) dPage = "home";
  $("#dSub").textContent = wsNow() === "congty" ? "GIS Công ty" : "GIS Freelance Guild";
  document.title = (wsNow() === "congty" ? "Công ty · " : "") + "Hỏa Long · Bảng điều khiển Hội quán";
  const count = {coord: (state.goals || []).filter(g => g.status === "review" || g.status === "escalated").length, jobs: state.jobs.filter(jobOpen).length, tasks: state.tasks.filter(t => t.status !== "done").length, decisions: state.decisions.filter(d => !d.choice).length,
                 aitasks: aiTasks().filter(t => t.st === "wait" || t.st === "doing").length};
  $("#dNav").innerHTML = `<div class="dws"><span class="dws-lbl">Không gian</span>
    <div class="ws-switch" role="group" aria-label="Chuyển nhóm làm việc">
      ${[["freelance", "ti-briefcase", "Freelance"], ["congty", "ti-building", "Công ty"]].map(([k, ic, n]) => k === wsNow()
        ? `<button type="button" class="wsbtn on" data-ws="${k}" aria-current="true"><i class="ti ${ic}"></i>${n}</button>`
        : `<button type="button" class="wsbtn" data-ws="${k}" title="Mở bảng nhóm ${n} (dữ liệu, bàn tròn, thư mục riêng)"><i class="ti ${ic}"></i>${n}</button>`).join("")}
    </div></div>
    <div class="dnav-list">` +
    pagesNow().map(([k, n, ic], i) => `<button class="dnavb ${k === dPage ? "on" : ""}" data-page="${k}" aria-label="${n} (phím ${(i + 1) % 10})" ${k === dPage ? 'aria-current="page"' : ""} title="${n} (${(i + 1) % 10})"><i class="ti ${ic}"></i><span>${n}</span>${count[k] ? `<em class="${k === "decisions" ? "red" : ""}">${count[k]}</em>` : ""}<small class="dkey">${(i + 1) % 10}</small></button>`).join("") +
    `</div>`;
  $("#dTitle").textContent = PAGES.find(p => p[0] === dPage)[1];
  const phFocus = document.activeElement?.id === "phMsg" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  keepDrafts(() => { body.innerHTML = DASH[dPage](); });
  const phSel = $("#phTarget"); if(phSel) fillPhTarget(phSel);
  if(phFocus){ const ta = $("#phMsg"); if(ta){ ta.focus(); ta.setSelectionRange(...phFocus); } }
  if(flashId){
    const el = $(`#dBody [data-row="${CSS.escape(flashId)}"]`); flashId = null;
    if(el){ el.scrollIntoView({block:"center"}); el.classList.add("flash"); }
  } else if(prevScroll != null){
    body.scrollTop = prevScroll;
  }
}

function setView(v){
  view = v; localStorage.setItem("view", v);
  document.body.classList.toggle("dashmode", v === "dash");
  syncUsageHost();
  if(v === "dash" && scenic) setScenic(false);
  if(v !== "dash") ensureWorld();
  world?.setPaused(v === "dash" || gfxOff());
  toggleThemeMenu(false);
  if(state){ lastJson = ""; lastDashKey = ""; lastChatKey = ""; apply(state); }
  fitUsage(); renderFab();
}

function goPage(p, filter){
  const keepPos = Boolean(flashId);
  dPage = p; localStorage.setItem("dPage", p);
  if(filter) Object.assign(dF, filter);
  if(flashId){ if(p in dSearchQ) dSearchQ[p] = ""; if(p === "tasks") dF.mine = false; }   // nhảy tới mục: bỏ từ khoá và "Chỉ việc của tôi" để mục không bị ẩn
  if(p === "reports" && !mdFiles) loadMdFiles();
  if(p === "checkup") loadCheckup();
  if(p === "phien"){ phKey = ""; loadPhien(); }
  if(p === "activity") loadActivity();
  if(view !== "dash") setView("dash"); else renderDash();
  if(!keepPos) $("#dBody").scrollTop = 0;
}

function dashClick(b){
  const d = b.dataset;
  if(d.msg){ openMsg(Number(d.msg)); return true; }
  if(d.goDec){
    homeReturn = {scrollTop: $("#dBody").scrollTop, id: d.goDec};
    flashId = d.goDec;
    goPage("decisions");
    return true;
  }
  if(d.backHome){
    const st = homeReturn?.scrollTop || 0;
    homeReturn = null;
    goPage("home");
    requestAnimationFrame(() => { $("#dBody").scrollTop = st; });
    return true;
  }
  if(d.jumpJob){
    flashId = d.jumpJob;
    goPage("jobs", {jobs:"open"});
    return true;
  }
  if(d.clearq){
    dSearchQ[d.clearq] = "";
    const inp = $(`#dBody [data-subq="${CSS.escape(d.clearq)}"]`);
    if(inp){ inp.value = ""; inp.focus(); }
    b.hidden = true;
    const fn = DASH[d.clearq + "List"];
    if(fn && $("#dListWrap")) $("#dListWrap").innerHTML = fn(); else renderDash(true);
    return true;
  }
  if(d.page){
    homeReturn = null;
    const f = {}; if(d.jf) f.jobs = d.jf; if(d.tf){ f.tasks = d.tf; f.group = d.tg || "all"; }
    goPage(d.page, f); return true;
  }
  if(d.jf){ dF.jobs = d.jf; renderDash(); return true; }
  if(d.tf){ dF.tasks = d.tf; renderDash(); return true; }
  if(d.tg){ dF.group = d.tg; renderDash(); return true; }
  if(d.tmine){ dF.mine = !dF.mine; renderDash(); return true; }
  if(d.lf){ dF.log = d.lf; renderDash(); return true; }
  if(d.aif){ dF.ai = d.aif; renderDash(); return true; }
  if(d.recheck){ loadCheckup(); return true; }
  if(d.goalnew){
    if(!goalDraft.title.trim()){ toast("Ghi mục tiêu trước"); $('#dBody [data-gd="title"]')?.focus(); return true; }
    api("/api/goal", {title: goalDraft.title, desc: goalDraft.desc}).then(s => { goalDraft.title = goalDraft.desc = ""; lastDashKey = ""; apply(s); toast("Đã giao việc lớn cho Claude chia việc"); })
      .catch(e => toast("Không giao được: " + e.message));
    return true;
  }
  if(d.approve || d.reopen){
    api("/api/coord", {action: d.approve ? "approve_goal" : "reopen_goal", goal: d.approve || d.reopen}).then(s => { apply(s); toast(d.approve ? "Đã duyệt việc lớn" : "Đã mở lại việc lớn"); })
      .catch(e => toast("Không lưu được: " + e.message));
    return true;
  }
  if(d.backup){
    b.disabled = true;
    api("/api/backup", {}).then(r => { checkData = {...(checkData || {}), backups: r.backups}; renderDash(true); toast("Đã sao lưu: " + r.made.name); })
      .catch(e => { b.disabled = false; toast("Sao lưu lỗi: " + e.message); });
    return true;
  }
  if(d.openbk){ api("/api/openbackups", {}).catch(e => toast("Không mở được: " + e.message)); return true; }
  if(d.aidone){
    api("/api/aitask", {seq: Number(d.aidone), done: d.v === "1"}).then(s => { apply(s); toast(d.v === "1" ? "Đã đánh dấu xong" : "Đã mở lại lệnh"); })
      .catch(e => toast("Không lưu được: " + e.message));
    return true;
  }
  return false;
}

$("#dBody").addEventListener("input", e => {
  if(e.target?.dataset?.gd){ goalDraft[e.target.dataset.gd] = e.target.value; return; }
  const k = e.target?.dataset?.subq;
  if(!k) return;
  dSearchQ[k] = e.target.value;
  const clr = e.target.parentElement?.querySelector(".subclear");
  if(clr) clr.hidden = !e.target.value;
  const fn = DASH[k + "List"];
  if(fn && $("#dListWrap")) $("#dListWrap").innerHTML = fn(); else renderDash(true);
});

/* ---------- Tìm nhanh Ctrl K ---------- */
let pal = null;
const palOpen = () => !$("#palette").classList.contains("hide");
function openPalette(){
  $("#palette").classList.remove("hide"); pal = null;
  const inp = $("#palInput"); inp.value = ""; inp.focus(); renderPalette();
  if(!mdFiles) loadMdFiles().then(() => { if(palOpen()) renderPalette(); });
}
function closePalette(){ $("#palette").classList.add("hide"); pal = null; }
function palItems(){
  const out = pagesNow().map(([k, n, ic], i) => ({ic, label: "Đi tới: " + n, hint: String(i + 1), run: () => { homeReturn = null; goPage(k); }}));
  out.push({ic:"ti-messages", label:"Mở bàn tròn", hint:"C", run: () => { setCh("roundtable"); setPanel("right", true, {focusInput: true}); }});
  ["claude", "codex", "gemini"].forEach(a => out.push({ic:"ti-lock", label:"Chat riêng với " + NAMES[a], sub:"Thành viên khác không thấy", run: () => { setCh(a); setPanel("right", true, {focusInput: true}); }}));
  out.push({ic: uiTheme === "dark" ? "ti-sun" : "ti-moon", label: uiTheme === "dark" ? "Đổi giao diện Sáng" : "Đổi giao diện Tối", run: () => ui("uiTheme")});
  out.push({ic: view === "dash" ? "ti-cube" : "ti-layout-dashboard", label: view === "dash" ? "Chuyển sang cảnh 3D" : "Về bảng điều khiển", hint:"V", run: () => setView(view === "dash" ? "world" : "dash")});
  out.push({ic:"ti-photo", label:"Ngắm cảnh hội quán", hint:"H", run: () => ui("scenic")});
  out.push({ic:"ti-keyboard", label:"Xem phím tắt", hint:"?", run: () => ui("help")});
  if(state){
    state.jobs.forEach(j => out.push({ic:"ti-briefcase", label: j.title_vi || j.title, sub: `Nhiệm vụ hạng ${rank(j)} · ${j.pay} · ${JOB_ST[j.status || "new"] || j.status}`, extra: j.title, run: () => { flashId = j.id; homeReturn = null; goPage("jobs", {jobs:"all"}); }}));
    state.tasks.forEach(t => out.push({ic:"ti-checklist", label: t.title, sub: `Việc ${t.group} · ${TASK_ST[t.status || "todo"] || t.status}`, extra: t.id, run: () => { flashId = t.id; homeReturn = null; goPage("tasks", {tasks:"all", group:"all"}); }}));
    state.decisions.forEach(d => out.push({ic:"ti-crown", label: d.question, sub: "Sắc lệnh · " + (d.choice ? "đã chốt" : "chờ quyết"), run: () => { flashId = d.id; homeReturn = null; goPage("decisions"); }}));
  }
  (mdFiles || []).forEach(f => out.push({ic:"ti-file-text", label: f.path.split(/[\\/]/).pop(), sub: "Báo cáo · " + f.path, run: () => openMd(f.path)}));
  return out;
}
function renderPalette(){
  const words = $("#palInput").value.trim().split(/\s+/).filter(Boolean).map(fold), all = palItems();
  const items = (words.length ? all.filter(it => { const h = fold([it.label, it.sub, it.extra].join(" ")); return words.every(w => h.includes(w)); }) : all.slice(0, 9)).slice(0, 40);
  pal = {items, i: Math.min(pal?.i || 0, Math.max(0, items.length - 1))};
  $("#palRes").innerHTML = items.length ? items.map((it, i) => `<button class="palit ${i === pal.i ? "on" : ""}" data-pal="${i}" role="option"><i class="ti ${it.ic}"></i><span><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span>${it.hint ? `<kbd>${it.hint}</kbd>` : ""}</button>`).join("") : '<p class="empty" style="padding:8px 10px">Không thấy gì khớp.</p>';
  $("#palRes .on")?.scrollIntoView({block:"nearest"});
}
function runPal(i){ const it = pal?.items[i]; closePalette(); it?.run(); }
$("#palInput").addEventListener("input", () => { pal = null; renderPalette(); });
$("#palInput").addEventListener("keydown", e => {
  if(e.isComposing) return;
  if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); closePalette(); return; }
  if(!pal?.items.length) return;
  if(e.key === "ArrowDown" || e.key === "ArrowUp"){ e.preventDefault(); const n = pal.items.length; pal.i = (pal.i + (e.key === "ArrowDown" ? 1 : -1) + n) % n; renderPalette(); }
  else if(e.key === "Enter"){ e.preventDefault(); runPal(pal.i); }
});
$("#palette").addEventListener("click", e => { if(e.target.id === "palette") closePalette(); });

setView(view);
if(dPage === "reports" && !mdFiles) loadMdFiles();   // mở lại đúng trang Báo cáo sau khi tải trang
poll(false);
