// Thư viện ngoài (CDN) được tải động: nếu CDN lỗi, bảng việc và bàn tròn vẫn chạy.
let marked = null, DOMPurify = null;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const NAMES = {claude:"Claude", codex:"Codex", gemini:"Gemini", user:"Hội trưởng"};
const INIT = {claude:"C", codex:"Cx", gemini:"G"};
let lost = 0;
const HEALTH_LABEL = {ok:"Đang trực", unknown:"Chưa rõ", quota:"Hết lượt dùng", auth:"Mất đăng nhập", net:"Mất mạng", error:"Gặp lỗi", down:"Không phản hồi"};
let state = null, lastJson = "", tab = "quests", qFilter = "all", lastMsgCount = 0;
const drafts = {};
let toSel = JSON.parse(localStorage.getItem("toSel") || '["claude"]');
const PAGES = [["home","Tổng quan","ti-layout-dashboard"], ["jobs","Nhiệm vụ Upwork","ti-briefcase"], ["tasks","Việc hội","ti-checklist"],
               ["decisions","Sắc lệnh","ti-crown"], ["log","Nhật ký","ti-history"], ["reports","Báo cáo","ti-file-text"]];
let view = localStorage.getItem("view") === "world" ? "world" : "dash";   // bảng điều khiển là mặc định, cảnh 3D là chế độ phụ
let dPage = PAGES.some(p => p[0] === localStorage.getItem("dPage")) ? localStorage.getItem("dPage") : "home";
const dF = {jobs:"open", tasks:"open", group:"all", log:"all"};   // bộ lọc của từng trang
let mdFiles = null, flashId = null;

/* ---------- Huy hiệu rồng lửa (pixel art tự vẽ) ---------- */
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
$("#logoImg").src = logoURL; $("#charterLogo").src = logoURL;
document.querySelector("link[rel=icon]")?.remove();
const fav = document.createElement("link"); fav.rel = "icon"; fav.href = logoURL; document.head.appendChild(fav);

/* ---------- API ---------- */
async function api(path, body){
  const r = await fetch(path, body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {cache:"no-store"});
  if(!r.ok) throw new Error((await r.json().catch(()=>({}))).error || r.status);
  return r.json();
}
function toast(t){ const el=$("#toast"); el.querySelector("span").textContent=t; el.classList.add("show"); clearTimeout(toast.h); toast.h=setTimeout(()=>el.classList.remove("show"),1900); }
async function act(body, msg){
  try{ apply(await api("/api/action", body)); toast(msg || "Đã truyền lệnh tới thành viên"); }
  catch(e){ toast("Không gửi được: " + e.message); }
}
const fmtTime = t => t ? new Date(t).toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"}) : "";
function rank(j){
  const nums = (j.pay.match(/\d+/g) || []).map(Number), max = nums.length ? Math.max(...nums) : 0;
  if(j.fit >= 5 && max >= 40) return "S";
  return j.fit >= 5 ? "A" : j.fit >= 4 ? "B" : "C";
}
const recipients = () => toSel.length ? toSel : ["claude"];
/* ---------- Markdown: hiển thị báo cáo .md trong bàn tròn ---------- */
// Chưa tải xong marked/DOMPurify (hoặc CDN lỗi) thì hiện chữ thường đã escape.
const md = t => marked && DOMPurify ? DOMPurify.sanitize(marked.parse(String(t ?? ""))) : esc(t).replace(/\n/g, "<br>");
Promise.all([import("marked"), import("dompurify")]).then(([mk, dp]) => {
  marked = mk.marked; DOMPurify = dp.default;
  marked.setOptions({gfm:true, breaks:true});
  DOMPurify.addHook("afterSanitizeAttributes", n => { if(n.tagName === "A"){ n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener"); } });
  if(state){ lastJson = ""; apply(state); }
}).catch(err => console.warn("Không tải được thư viện markdown, bàn tròn hiện chữ thường", err));
const MD_PATH = /(?:[A-Za-z]:[\\/])?[^\s`"'<>|*?()\[\]:]*[\w\-]\.md\b/g;
function mdLinks(t){
  const seen = [...new Set(String(t).match(MD_PATH) || [])].slice(0, 6);
  return seen.length ? `<div class="mdfiles">${seen.map(x => `<button class="mdf" data-md="${esc(x)}"><i class="ti ti-file-text"></i>${esc(x.split(/[\\/]/).pop())}</button>`).join("")}</div>` : "";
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
    $("#mdBody").innerHTML = r.files.length ? `<p class="lead">File .md trong thư mục freelancers, file mới sửa nằm trên.</p><div class="mdlib">${r.files.map(f => `<button class="mdf" data-md="${esc(f.path)}"><i class="ti ti-file-text"></i><span>${esc(f.path)}</span><small>${new Date(f.mtime*1000).toLocaleString("vi-VN",{dateStyle:"short",timeStyle:"short"})}</small></button>`).join("")}</div>` : "<p>Chưa có file .md nào.</p>";
    $("#mdView").classList.remove("hide");
  }catch(e){ toast("Không đọc được thư viện: " + e.message); }
}

/* ---------- Bảng bên trái ---------- */
function renderLeft(){
  document.querySelectorAll(".note input").forEach(i => drafts[i.dataset.id] = i.value);
  const focused = document.activeElement?.dataset?.id;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === tab));
  const pend = state.decisions.filter(d => !d.choice).length;
  $("#decN").textContent = pend || ""; $("#decN").style.display = pend ? "" : "none";
  const B = $("#leftBody");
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
        <h3><a href="${/^https:\/\/www\.upwork\.com\//.test(j.url||"") ? esc(j.url) : "https://www.upwork.com/nx/search/jobs/?q=" + encodeURIComponent(j.title)}" target="_blank" rel="noopener" title="Mở trên Upwork">${esc(j.title_vi || j.title)}</a> ${stamp[j.status]||""}</h3>
        <div class="en">${esc(j.title)}</div>
        <div class="qmeta"><span class="reward"><i class="ti ti-coin" style="font-size:14px;vertical-align:0"></i>${esc(j.pay)}</span>${j.level?`<span class="why">· ${esc(j.level)}</span>`:""}<span class="why">· ${esc(j.why)}</span></div>
        <div class="qact">
          <button class="b ${j.status==="want"?"on":""}" data-job="${j.id}" data-st="want"><i class="ti ti-hand-grab"></i>Nhận nhiệm vụ</button>
          <button class="b g ${j.status==="applied"?"on g":""}" data-job="${j.id}" data-st="applied"><i class="ti ti-send"></i>Đã nộp đơn</button>
          <button class="b k ${j.status==="skip"?"on k":""}" data-job="${j.id}" data-st="skip">Bỏ qua</button>
          <button class="b main" data-prop="${j.id}"><i class="ti ti-sparkles"></i>Giao viết proposal</button>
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
          <div class="tt">${esc(t.title)}<span class="who ${t.owner}">${t.owner==="claude"?"Claude":"Hội trưởng"}</span></div>
          ${t.status!=="done"?`<button class="ask" data-asktask="${t.id}" title="Giao cho thành viên"><i class="ti ti-message-2"></i></button>`:""}</div>`).join("")}</div>`;
    }).join("");
  }
  if(focused){ const el = document.querySelector(`.note input[data-id="${focused}"]`); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
}

function renderHud(){
  const g = state.guild;
  $("#gName").textContent = g ? "Hội quán " + g.name : "Hội quán";
  $("#gMotto").textContent = (g?.motto ? "“" + g.motto + "” · " : "") + "Hội trưởng: Trần Quốc Vinh";
  const want = state.jobs.filter(j => j.status === "want").length, applied = state.jobs.filter(j => j.status === "applied").length;
  const pend = state.decisions.filter(d => !d.choice).length, done = state.tasks.filter(t => t.status === "done").length;
  $("#chips").innerHTML = `
    <div class="chip"><i class="ti ti-clipboard-list"></i>Nhận <b>${want}</b> · nộp <b>${applied}</b></div>
    <div class="chip"><i class="ti ti-crown"></i>Sắc lệnh chờ <b>${pend}</b></div>
    <div class="chip"><i class="ti ti-checklist"></i>Việc xong <b>${done}/${state.tasks.length}</b></div>
    <div class="chip"><i class="ti ti-diamond"></i>Connects <b>${state.connects}</b><button class="pm" data-conn="-1" aria-label="Bớt"><i class="ti ti-minus"></i></button><button class="pm" data-conn="1" aria-label="Thêm"><i class="ti ti-plus"></i></button></div>`;
}

/* ---------- Bàn tròn (chat) ---------- */
function renderMembers(){
  const av = state.available || {};
  const hl = state.health || {};
  $("#members").innerHTML = Object.keys(INIT).map(a => { const h = hl[a] || {status:"ok"};
    return `<button class="mem ${toSel.includes(a)?"on":""} ${av[a]?"":"off"}" data-to="${a}" title="${esc(HEALTH_LABEL[h.status]||h.status)}${h.note?" – "+esc(h.note):""}"><span class="face ${a}">${INIT[a]}</span>${NAMES[a]}<span class="hdot ${h.status}"></span>${av[a]?"":" <small>chưa cài</small>"}</button>`; }).join("")
    + `<button class="mem all" data-to="all">Cả hội</button>`;
  previewTo();
}
function renderChat(){
  const box = $("#msgs"), atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60, msgs = state.messages;
  box.innerHTML = msgs.map(m => {
    if(m.from === "user"){
      const isAct = m.kind && m.kind !== "ask", to = m.to || ["claude"], seen = m.seen_by || (m.seen ? ["claude"] : []);
      return `<div class="row me"><div class="bub ${isAct?"act":""}"><span class="nm user">Hội trưởng</span><div class="mdc">${md(m.text)}</div>${mdLinks(m.text)}<span class="t">${fmtTime(m.time)} · tới ${esc(to.map(a => NAMES[a] + (seen.includes(a) ? " ✓" : "")).join(", "))}</span></div></div>`;
    }
    if(m.from === "system") return `<div class="sys ${esc(m.status)}"><i class="ti ${m.status==="ok"?"ti-circle-check":"ti-alert-triangle"}"></i><span><b>Trạm canh</b> · ${esc(m.text)}<span class="t">${fmtTime(m.time)}</span></span></div>`;
    const priv = m.audience ? ` <span class="viaat" title="Chỉ Hội trưởng và ${esc([...new Set([m.from, ...m.audience])].map(a => NAMES[a]).join(", "))} thấy tin này">riêng</span>` : "";
    return `<div class="row"><span class="face ${m.from}">${INIT[m.from]||"?"}</span><div class="bub"><span class="nm ${m.from}">${NAMES[m.from]||m.from}${m.to ? ` → ${esc(m.to.map(a => NAMES[a]).join(", "))}` : ""}${priv}</span><div class="mdc">${md(m.text)}</div>${mdLinks(m.text)}<span class="t">${fmtTime(m.time)}</span></div></div>`;
  }).join("");
  [...waitingSet()].forEach(a => box.innerHTML += `<div class="typing"><span class="face ${a}">${INIT[a]}</span><i class="ti ti-loader-2 spin"></i>${NAMES[a]} đang soạn…</div>`);
  highlightAt(box);
  if(atBottom || msgs.length !== lastMsgCount) box.scrollTop = box.scrollHeight;
  lastMsgCount = msgs.length;
}
function waitingSet(){
  const w = new Set(Object.entries(state.typing || {}).filter(([, v]) => v).map(([k]) => k));
  const last = [...state.messages].reverse().find(m => m.from === "user");
  if(last){ const seen = last.seen_by || (last.seen ? ["claude"] : []); (last.to || ["claude"]).forEach(a => { if(!seen.includes(a)) w.add(a); }); }
  return w;
}
function toggleTo(a){
  if(a === "all") toSel = Object.keys(INIT).filter(k => state.available?.[k]);
  else { toSel = toSel.includes(a) ? toSel.filter(x => x !== a) : [...toSel, a]; if(!toSel.length) toSel = [a]; }
  localStorage.setItem("toSel", JSON.stringify(toSel)); renderMembers(); world?.syncSelection();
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

/* ---------- Đồng bộ ---------- */
function apply(s){
  const j = JSON.stringify(s); if(j === lastJson) return;
  lastJson = j; state = s;
  if(!s.guild) $("#charter").classList.remove("hide");
  renderHud(); if(view === "dash") renderDash(); else renderLeft();   // mỗi lúc chỉ vẽ một chế độ (tránh trùng ô ghi chú)
  renderMembers(); renderChat();
  if(!seenId || panels.right) markRead();
  renderFab();
  world?.sync(state);
}
async function poll(){
  try{
    apply(await api("/api/state"));
    if(lost){ lost = 0; $("#lostBar").classList.add("hide"); toast("Đã kết nối lại hội quán"); }
    const bad = Object.entries(state.health || {}).filter(([, h]) => !["ok","unknown"].includes(h.status)).map(([k]) => NAMES[k]);
    $("#dot").classList.toggle("off", bad.length > 0); $("#dot").classList.toggle("warn", bad.length > 0);
    $("#liveText").textContent = bad.length ? "Sự cố: " + bad.join(", ") : "Cả hội đang trực";
  } catch(e){
    lost++; $("#dot").classList.add("off"); $("#liveText").textContent = "Mất kết nối server";
    if(lost === 2) $("#lostBar").classList.remove("hide");
  }
  $("#dDot").className = $("#dot").className; $("#dLive").textContent = $("#liveText").textContent;
  setTimeout(poll, 1500);
}

document.addEventListener("click", e => {
  if(!e.target.closest("#thMenu,[data-ui=theme],[data-sc=theme]")) toggleThemeMenu(false);
  if(!e.target.closest("#atMenu,#atBtn,#input")) closeAt();
  const b = e.target.closest("button"); if(!b) return;
  if(b.dataset.sw){ pickColor = b.dataset.sw; renderSwatches(); return; }
  if(b.dataset.md){ openMd(b.dataset.md); return; }
  if(b.id === "mdLib" || b.dataset.lib){ openMdLib(); return; }
  if(b.id === "mdClose"){ $("#mdView").classList.add("hide"); return; }
  if(b.dataset.cam){ world?.fly(b.dataset.cam); return; }
  if(b.dataset.ui){ ui(b.dataset.ui); return; }
  if(b.dataset.theme){ pickTheme(b.dataset.theme); return; }
  if(b.dataset.sc){ sc(b.dataset.sc); return; }
  if(b.dataset.at){ insertMention(b.dataset.at); return; }
  if(b.id === "atBtn"){ atButton(); return; }
  if(b.dataset.close){ $("#" + b.dataset.close).classList.add("hide"); return; }
  if(b.dataset.pal){ runPal(Number(b.dataset.pal)); return; }
  if(b.id === "dSearch"){ openPalette(); return; }
  if(!state) return;
  if(dashClick(b)) return;
  if(b.dataset.tab){ tab = b.dataset.tab; setPanel("left", true); renderLeft(); }
  else if(b.dataset.qf){ qFilter = b.dataset.qf; renderLeft(); }
  else if(b.dataset.dec){ const d = state.decisions.find(x => x.id === b.dataset.dec); act({kind:"decide", id:d.id, value:b.dataset.val, note:drafts[d.id] || d.note || ""}, "Sắc lệnh đã ban"); drafts[d.id] = ""; }
  else if(b.dataset.note){ const id = b.dataset.note, d = state.decisions.find(x => x.id === id), inp = document.querySelector(`.note input[data-id="${id}"]`);
    if(!inp.value.trim()){ inp.focus(); toast("Nhập ghi chú trước"); return; }
    act({kind:"decide", id, value:d.choice, note:inp.value.trim()}); drafts[id] = ""; inp.value = ""; }
  else if(b.dataset.job){ const j = state.jobs.find(x => x.id === b.dataset.job); act({kind:"job", id:j.id, status: j.status === b.dataset.st ? "new" : b.dataset.st}); }
  else if(b.dataset.prop){ const j = state.jobs.find(x => x.id === b.dataset.prop); act({kind:"ask", to:recipients(), text:`Viết proposal cho nhiệm vụ hạng ${rank(j)} «${j.title_vi}» – ${j.title} (${j.pay}).`}); }
  else if(b.dataset.task){ const t = state.tasks.find(x => x.id === b.dataset.task); act({kind:"task", id:t.id, status:{todo:"doing", doing:"done", done:"todo"}[t.status] || "todo"}); }
  else if(b.dataset.asktask){ const t = state.tasks.find(x => x.id === b.dataset.asktask); act({kind:"ask", to:recipients(), text:`Giúp Hội trưởng việc [${t.group}] «${t.title}».`}); }
  else if(b.dataset.conn){ act({kind:"connects", value: state.connects + Number(b.dataset.conn)}, "Đã cập nhật Connects"); }
  else if(b.dataset.to){ toggleTo(b.dataset.to); }
  else if(b.dataset.q){ $("#input").value = b.dataset.q.replace("{connects}", state.connects); $("#input").focus(); }
});
$("#mdView").addEventListener("click", e => { if(e.target.id === "mdView") $("#mdView").classList.add("hide"); });
$("#help").addEventListener("click", e => { if(e.target.id === "help") $("#help").classList.add("hide"); });
document.addEventListener("keydown", e => { if(e.key === "Enter" && e.target.matches(".note input")) document.querySelector(`[data-note="${e.target.dataset.id}"]`).click(); });
async function send(){
  const el = $("#input"), t = el.value.trim(); if(!t) return;
  el.value = ""; el.style.height = "";
  closeAt();
  const named = mentionsIn(t), to = named.length ? named : recipients();   // có @tên thì gửi đúng người được gọi
  await act({kind:"ask", text:t, to}, "Đã gửi cho " + to.map(a => NAMES[a]).join(", "));
  previewTo();
}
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
  const tok = atToken(); tok ? openAt(tok) : closeAt();
  previewTo();
});

/* ---------- @ gọi tên thành viên ---------- */
const AT_ITEMS = [["claude","Claude"],["codex","Codex"],["gemini","Gemini"],["all","Cả hội"]];
// @tên phải đứng đầu dòng hoặc sau khoảng trắng / dấu câu mở (không bắt "abc@codex.com" hay "/@claude").
const MENTION_RE = /(?<![\p{L}\d_.@\/\\-])@(claude|codex|gemini|cả\s?hội|ca\s?hoi|all)(?![\p{L}\d_@.\/-]*[\p{L}\d_])/giu;
// Bỏ khối mã ``` / ~~~ và mã nội dòng bọc bao nhiêu dấu ` cũng được trước khi tìm @tên.
const stripCode = t => String(t).replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, " ").replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, " ");
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, "");
const mentionKey = name => { const k = fold(name); return ["claude","codex","gemini"].includes(k) ? k : "all"; };
function mentionsIn(t){
  const out = new Set();
  for(const m of stripCode(t).matchAll(MENTION_RE)){
    const k = mentionKey(m[1]);
    if(k === "all") Object.keys(INIT).filter(a => state?.available?.[a]).forEach(a => out.add(a)); else out.add(k);
  }
  return [...out];
}
function previewTo(){
  const t = $("#input").value, named = mentionsIn(t), to = named.length ? named : recipients();
  $("#chatSub").innerHTML = `Gửi tới: <b>${esc(to.map(a => NAMES[a]).join(", "))}</b>${named.length ? ' <span class="viaat">theo @</span>' : ""}`;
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
let atState = null;   // {start, end, items, i}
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
  setPanel("right", true);
  const el = $("#input"), s0 = el.selectionStart ?? el.value.length, pre = el.value.slice(0, s0), lead = pre && !/\s$/.test(pre) ? " " : "";
  el.value = pre + lead + "@" + el.value.slice(el.selectionEnd ?? s0);
  const c = pre.length + lead.length + 1; el.focus(); el.setSelectionRange(c, c); openAt(atToken());
}

/* ---------- Bảng: đóng/mở, nhớ trạng thái ---------- */
const NARROW = () => innerWidth < 1100;
const panels = Object.assign({left:true, right:true}, JSON.parse(localStorage.getItem("panels") || "{}"));
if(NARROW() && panels.left && panels.right) panels.right = false;
let seenId = Number(localStorage.getItem("chatSeenId") || 0);
function setPanel(p, open){
  panels[p] = open;
  if(open && NARROW()) panels[p === "left" ? "right" : "left"] = false;   // màn hẹp: mỗi lần một bảng
  localStorage.setItem("panels", JSON.stringify(panels)); applyPanels();
}
function applyPanels(){
  $("#left").classList.toggle("closed", !panels.left);
  $("#right").classList.toggle("closed", !panels.right);
  document.querySelectorAll('.dock [data-ui="quests"]').forEach(b => b.classList.toggle("on", panels.left));
  document.querySelectorAll('.dock [data-ui="chat"]').forEach(b => b.classList.toggle("on", panels.right));
  if(panels.right) markRead();
  document.body.classList.toggle("chatopen", panels.right);
  renderFab();
}
function markRead(){
  const last = state?.messages.filter(m => m.from !== "user").at(-1);
  if(last?.id > seenId){ seenId = last.id; localStorage.setItem("chatSeenId", seenId); }
}
function renderFab(){
  const fab = $("#chatFab"), n = !panels.right && state ? state.messages.filter(m => m.from !== "user" && (m.id || 0) > seenId).length : 0;
  fab.hidden = panels.right;
  fab.querySelector(".badge").textContent = n ? (n > 99 ? "99+" : n) : "";
  fab.title = n ? `Bàn tròn – ${n} tin chưa đọc (C)` : "Mở bàn tròn (C)";
  $("#dChatN").textContent = n ? (n > 99 ? "99+" : n) : "";
  $("#dChat").classList.toggle("on", panels.right);
}
addEventListener("resize", () => { if(NARROW() && panels.left && panels.right){ panels.right = false; applyPanels(); } });
applyPanels();
requestAnimationFrame(() => setTimeout(() => document.body.classList.add("ready"), 50));
function ui(n){
  if(n === "quests") setPanel("left", !panels.left);
  else if(n === "chat") setPanel("right", !panels.right);
  else if(n === "closeLeft") setPanel("left", false);
  else if(n === "closeChat") setPanel("right", false);
  else if(n === "scenic"){ if(view === "dash") setView("world"); setScenic(!scenic); }
  else if(n === "dash") setView("dash");
  else if(n === "world") setView("world");
  else if(n === "chatOpen") setPanel("right", true);
  else if(n === "mdReload"){ mdFiles = null; renderDash(); loadMdFiles(); }
  else if(n === "theme") toggleThemeMenu();
  else if(n === "help") $("#help").classList.toggle("hide");
}

/* ---------- Phong cách bản đồ ---------- */
const THEME_LIST = [["day","Ban ngày","#6ec6ff"],["anime","Anime","#ff7eb6"],["sunset","Hoàng hôn","#f28a2e"],["night","Đêm đèn lồng","#1d2b53"],["winter","Mùa đông","#eef5ff"],["blossom","Hoa anh đào","#ffc2dc"],["dusk","Chạng vạng","#8a7aa8"]];
let theme = localStorage.getItem("theme") || "day";
if(!THEME_LIST.some(t => t[0] === theme)) theme = "day";
function renderThemeMenu(){ $("#thMenu").innerHTML = `<b>Phong cách bản đồ <kbd>M</kbd></b>` + THEME_LIST.map(([k, n, c]) => `<button data-theme="${k}" class="${k === theme ? "on" : ""}"><span class="sw2" style="background:${c}"></span>${n}</button>`).join(""); }
function pickTheme(k){ theme = k; localStorage.setItem("theme", k); world?.setTheme(k); renderThemeMenu(); toast("Bản đồ: " + THEME_LIST.find(t => t[0] === k)[1]); }
function cycleTheme(){ const i = THEME_LIST.findIndex(t => t[0] === theme); pickTheme(THEME_LIST[(i + 1) % THEME_LIST.length][0]); }
function toggleThemeMenu(force){
  const m = $("#thMenu"), open = force ?? m.classList.contains("hide");
  if(open) renderThemeMenu();
  m.classList.toggle("hide", !open);
}

/* ---------- Chế độ ngắm cảnh ---------- */
let scenic = false, autoFly = localStorage.getItem("scFly") !== "0", scLabels = localStorage.getItem("scLabels") !== "0";
function setScenic(on){
  scenic = on; document.body.classList.toggle("scenic", on);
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
  else if(!$("#thMenu").classList.contains("hide")) toggleThemeMenu(false);
  else if(!$("#help").classList.contains("hide")) $("#help").classList.add("hide");
  else if(!$("#mdView").classList.contains("hide")) $("#mdView").classList.add("hide");
  else if(scenic) setScenic(false);
  else if(panels.right) setPanel("right", false);
  else if(panels.left && view === "world") setPanel("left", false);
}
document.addEventListener("keydown", e => {
  const tg = e.target, typing = tg?.matches?.("input,textarea,select,[contenteditable],[contenteditable] *");
  if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k"){ e.preventDefault(); palOpen() ? closePalette() : openPalette(); return; }
  if(e.key === "Escape"){ if(typing) tg.blur(); else escClose(); return; }
  if(typing || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if(!$("#charter").classList.contains("hide")) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, TABS = {"1":"quests", "2":"decrees", "3":"tasks"};
  if(scenic && !["h","m","?"].includes(k)) return;
  if(view === "dash" && /^[1-6]$/.test(k)) goPage(PAGES[Number(k) - 1][0]);
  else if(TABS[k]){ tab = TABS[k]; setPanel("left", true); if(state) renderLeft(); }
  else if(k === "v") setView(view === "dash" ? "world" : "dash");
  else if(k === "q"){ if(view === "dash") goPage("jobs"); else ui("quests"); }
  else if(k === "c") ui("chat");
  else if(k === "h") ui("scenic");
  else if(k === "m"){ if(view === "dash") return; cycleTheme(); }
  else if(k === "/"){ setPanel("right", true); $("#input").focus(); }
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
async function pollUsage(){
  if(!state){ setTimeout(pollUsage, 800); return; }   // chờ dữ liệu hội quán (tên model, sức khoẻ) về trước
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
    $("#uBody").innerHTML = rows.join("");
  }catch(e){ $("#uBody").innerHTML = '<div class="urow">Không đọc được hạn mức</div>'; }
  fitUsage();
  setTimeout(pollUsage, 60000);
}
pollUsage();
/* =================================================================
   THẾ GIỚI KHỐI VUÔNG
   ================================================================= */
let world = null;
const worldCtx = {
  $, esc, NAMES, rank, dragonCanvas, toast, waitingSet, toggleTo,
  get state(){ return state; }, get toSel(){ return toSel; },
  openTab(a){                       // bấm công trình trong cảnh 3D → mở đúng tab bảng nhiệm vụ
    if(a === "questsS"){ tab = "quests"; qFilter = "S"; }
    else if(a === "quests"){ tab = "quests"; qFilter = "all"; }
    else tab = a;
    setPanel("left", true);
    if(state) renderLeft();
  },
};
(async () => {
  try {
    const { buildWorld } = await import("./world.js");
    world = buildWorld(worldCtx); world.setTheme(theme); world.setPaused(view === "dash");
    if(state) world.sync(state);
  } catch(err){ console.error(err); toast("Không tải được cảnh 3D – bảng việc và bàn tròn vẫn dùng bình thường"); }
})();

/* =================================================================
   BẢNG ĐIỀU KHIỂN (chế độ làm việc mặc định)
   Thanh bên theo trang · thẻ KPI · ô trạng thái bấm để lọc · bảng dữ liệu · Nhật ký · Ctrl K
   ================================================================= */
const ORDER = {S:0, A:1, B:2, C:3};
const JOB_ST = {new:"Mới", want:"Đã nhận", applied:"Đã nộp", skip:"Bỏ qua"};
const TASK_ST = {todo:"chưa làm", doing:"đang làm", done:"xong"};
const jobOpen = j => !j.status || j.status === "new" || j.status === "want";
const jobURL = j => /^https:\/\/www\.upwork\.com\//.test(j.url || "") ? esc(j.url) : "https://www.upwork.com/nx/search/jobs/?q=" + encodeURIComponent(j.title);
const stBadge = s => `<span class="st ${esc(s || "new")}">${esc(JOB_ST[s || "new"] || s)}</span>`;
const plain = t => String(t ?? "").replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, " [mã] ").replace(/[#*_>`|~]+/g, " ").replace(/\s+/g, " ").trim();
const fmtWhen = t => { if(!t) return ""; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? fmtTime(t) : d.toLocaleString("vi-VN", {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}); };
const dayLabel = t => { const d = new Date(t), y = new Date(Date.now() - 864e5); return d.toDateString() === new Date().toDateString() ? "Hôm nay" : d.toDateString() === y.toDateString() ? "Hôm qua" : d.toLocaleDateString("vi-VN", {weekday:"long", day:"2-digit", month:"2-digit"}); };
const tiles = (items, cur, attr) => `<div class="tiles">${items.map(([k, n, c]) => `<button class="tile ${k === cur ? "on" : ""}" data-${attr}="${esc(k)}"><b>${c}</b><span>${esc(n)}</span></button>`).join("")}</div>`;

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
  return `<button class="frow" data-msg="${m.id}" title="Bấm để đọc đầy đủ"><span class="face ${sys ? "user" : esc(who)}">${face}</span><span class="fx"><b>${sys ? "Trạm canh" : esc(NAMES[who] || who)}${to ? ` → ${esc(to.map(a => NAMES[a] || a).join(", "))}` : ""}${m.audience ? ' <span class="viaat">riêng</span>' : ""}</b><span>${esc(plain(m.text).slice(0, 220))}</span></span><time>${fmtWhen(m.time)}</time></button>`;
}
function openMsg(id){
  const m = state?.messages.find(x => x.id === id); if(!m) return;
  $("#mdTitle").textContent = `${m.from === "system" ? "Trạm canh" : NAMES[m.from] || m.from} · ${new Date(m.time).toLocaleString("vi-VN")}`;
  $("#mdBody").innerHTML = md(m.text) + mdLinks(m.text); highlightAt($("#mdBody"));
  $("#mdBody").scrollTop = 0; $("#mdView").classList.remove("hide");
}
async function loadMdFiles(){
  try{ mdFiles = (await api("/api/mdlist")).files; }
  catch(e){ mdFiles = []; toast("Không đọc được thư viện báo cáo: " + e.message); }
  if(view === "dash" && dPage === "reports") renderDash();
}

const DASH = {
  home(){
    const J = state.jobs, T = state.tasks, D = state.decisions, hl = state.health || {}, av = state.available || {};
    const open = J.filter(jobOpen), pend = D.filter(d => !d.choice), done = T.filter(t => t.status === "done").length;
    const pct = T.length ? Math.round(done / T.length * 100) : 0, members = Object.keys(INIT);
    const on = members.filter(a => av[a] && (hl[a]?.status || "ok") === "ok");
    const kpi = (icon, c, val, label, sub, attrs) => `<button class="kpi" ${attrs}><span class="kic" style="--c:${c}"><i class="ti ${icon}"></i></span><b>${val}</b><span class="kl">${label}</span><small>${sub}</small></button>`;
    const top = open.slice().sort((a, b) => ORDER[rank(a)] - ORDER[rank(b)]).slice(0, 5);
    const recent = state.messages.filter(m => m.from !== "system").slice(-7).reverse();
    const groups = [...new Set(T.map(t => t.group))];
    return `<div class="kpis">
      ${kpi("ti-briefcase", "#2f6fdf", open.length, "Nhiệm vụ đang mở", `${J.filter(j => j.status === "want").length} đã nhận · ${J.filter(j => !j.status || j.status === "new").length} mới`, 'data-page="jobs" data-jf="open"')}
      ${kpi("ti-send", "#3fa34d", J.filter(j => j.status === "applied").length, "Đã nộp đơn", "chờ khách trả lời", 'data-page="jobs" data-jf="applied"')}
      ${kpi("ti-crown", "#d7263d", pend.length, "Sắc lệnh chờ quyết", pend.length ? "cần Hội trưởng chốt" : "đã chốt hết", 'data-page="decisions"')}
      ${kpi("ti-checklist", "#f28a2e", `${done}/${T.length}`, "Việc hội đã xong", `<span class="kprog"><i style="width:${pct}%"></i></span>${pct}%`, 'data-page="tasks" data-tf="open"')}
      <div class="kpi"><span class="kic" style="--c:#7b4fd6"><i class="ti ti-diamond"></i></span><b>${state.connects}</b><span class="kl">Connects còn lại</span><small class="kpm"><button class="pm2" data-conn="-1" aria-label="Bớt 1 Connect">−</button><button class="pm2" data-conn="1" aria-label="Thêm 1 Connect">+</button></small></div>
      ${kpi("ti-users", "#1f9e6e", `${on.length}/${members.length}`, "Thành viên đang trực", members.map(a => `<span class="hdot ${av[a] ? esc(hl[a]?.status || "ok") : "unknown"}" title="${NAMES[a]}: ${esc(av[a] ? HEALTH_LABEL[hl[a]?.status || "ok"] || hl[a]?.status : "chưa cài")}"></span>${NAMES[a]}`).join(" "), 'data-ui="chatOpen" title="Mở bàn tròn"')}
    </div>
    <div class="dgrid">
      <section class="card"><h3><i class="ti ti-crown"></i>Cần Hội trưởng quyết<button class="lnk" data-page="decisions">Xem tất cả</button></h3>
        ${pend.length ? pend.map(d => `<div class="dq"><b>${esc(d.question)}</b><div class="dqo">${d.options.map(o => `<button class="chipb ${d.recommended === o.value ? "rec2" : ""}" data-dec="${esc(d.id)}" data-val="${esc(o.value)}" title="${esc(o.note || "")}">${esc(o.label)}</button>`).join("")}</div></div>`).join("") : '<p class="empty"><i class="ti ti-circle-check"></i>Không còn sắc lệnh nào chờ.</p>'}
      </section>
      <section class="card"><h3><i class="ti ti-history"></i>Hoạt động gần đây<button class="lnk" data-page="log">Nhật ký</button></h3>
        <div class="feed">${recent.map(feedRow).join("") || '<p class="empty">Chưa có hoạt động.</p>'}</div>
      </section>
      <section class="card"><h3><i class="ti ti-flame"></i>Nhiệm vụ nên làm<button class="lnk" data-page="jobs" data-jf="open">Bảng nhiệm vụ</button></h3>
        ${top.length ? `<table class="dt"><tbody>${top.map(j => `<tr><td class="w1"><span class="rk ${rank(j)}">${rank(j)}</span></td><td><a href="${jobURL(j)}" target="_blank" rel="noopener">${esc(j.title_vi || j.title)}</a><small>${esc(j.pay)}</small></td><td class="w1">${stBadge(j.status)}</td></tr>`).join("")}</tbody></table>` : '<p class="empty">Chưa có nhiệm vụ đang mở.</p>'}
      </section>
      <section class="card"><h3><i class="ti ti-chart-bar"></i>Tiến độ theo nhóm<button class="lnk" data-page="tasks" data-tf="all">Việc hội</button></h3>
        ${groups.map(gr => { const ts = T.filter(t => t.group === gr), dn = ts.filter(t => t.status === "done").length, p = Math.round(dn / ts.length * 100);
          return `<button class="gprog" data-page="tasks" data-tf="open" data-tg="${esc(gr)}"><span>${esc(gr)}</span><span class="kprog"><i style="width:${p}%"></i></span><small>${dn}/${ts.length}</small></button>`; }).join("")}
      </section>
    </div>`;
  },
  jobs(){
    const J = state.jobs;
    const F = [["open","Đang mở", jobOpen], ["S","Hạng S", j => rank(j) === "S"], ["new","Mới", j => !j.status || j.status === "new"], ["want","Đã nhận", j => j.status === "want"],
               ["applied","Đã nộp", j => j.status === "applied"], ["skip","Bỏ qua", j => j.status === "skip"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.jobs) || F[0];
    const list = J.filter(f[2]).sort((a, b) => ORDER[rank(a)] - ORDER[rank(b)] || (b.fit || 0) - (a.fit || 0));
    const ACT = [["want","ti-hand-grab","Nhận"], ["applied","ti-send","Đã nộp"], ["skip","ti-x","Bỏ qua"]];
    return tiles(F.map(([k, n, fn]) => [k, n, J.filter(fn).length]), f[0], "jf") + `<section class="card flush">${list.length ? `<table class="dt dtl">
      <thead><tr><th class="w1">Hạng</th><th>Nhiệm vụ</th><th>Thù lao</th><th>Mức</th><th class="w1">Trạng thái</th><th class="w1">Thao tác</th></tr></thead>
      <tbody>${list.map(j => `<tr data-row="${esc(j.id)}" class="${j.status === "skip" ? "dim" : ""}">
        <td><span class="rk ${rank(j)}">${rank(j)}</span></td>
        <td><a href="${jobURL(j)}" target="_blank" rel="noopener" title="Mở trên Upwork">${esc(j.title_vi || j.title)}</a><small>${esc(j.title)}</small><small class="why2">${esc(j.why)}</small></td>
        <td class="nw">${esc(j.pay)}</td><td>${esc(j.level || "")}</td><td>${stBadge(j.status)}</td>
        <td class="nw"><div class="seg">${ACT.map(([s, ic, n]) => `<button class="${j.status === s ? "on" : ""}" data-job="${esc(j.id)}" data-st="${s}" title="${n}${j.status === s ? " – bấm lần nữa để bỏ" : ""}"><i class="ti ${ic}"></i>${n}</button>`).join("")}</div><button class="ib" data-prop="${esc(j.id)}" title="Giao viết proposal cho thành viên đang chọn"><i class="ti ti-sparkles"></i></button></td>
      </tr>`).join("")}</tbody></table>` : '<p class="empty" style="padding:14px">Không có nhiệm vụ ở mục này.</p>'}</section>`;
  },
  tasks(){
    const T = state.tasks, groups = [...new Set(T.map(t => t.group))], inG = t => dF.group === "all" || t.group === dF.group;
    const F = [["open","Chưa xong", t => t.status !== "done"], ["todo","Chưa làm", t => (t.status || "todo") === "todo"], ["doing","Đang làm", t => t.status === "doing"],
               ["done","Xong", t => t.status === "done"], ["all","Tất cả", () => true]];
    const f = F.find(x => x[0] === dF.tasks) || F[0], list = T.filter(t => f[2](t) && inG(t));
    return tiles(F.map(([k, n, fn]) => [k, n, T.filter(t => fn(t) && inG(t)).length]), f[0], "tf") +
      `<div class="chips2">${["all", ...groups].map(gr => `<button class="fbtn ${dF.group === gr ? "on" : ""}" data-tg="${esc(gr)}">${gr === "all" ? "Mọi nhóm" : esc(gr)}</button>`).join("")}</div>
      <section class="card flush">${list.length ? `<table class="dt dtl"><thead><tr><th class="w1"></th><th>Việc</th><th>Nhóm</th><th>Người làm</th><th class="w1"></th></tr></thead>
      <tbody>${list.map(t => `<tr data-row="${esc(t.id)}" class="task2 ${esc(t.status || "todo")}">
        <td><button class="cb" data-task="${esc(t.id)}" title="Đổi: chưa làm → đang làm → xong" aria-label="Đổi trạng thái">${t.status === "done" ? '<i class="ti ti-check"></i>' : t.status === "doing" ? '<i class="ti ti-dots" style="color:#b86a00"></i>' : ""}</button></td>
        <td class="tt2">${esc(t.title)}<small>${esc(t.id)} · ${esc(TASK_ST[t.status || "todo"] || t.status)}</small></td><td class="nw">${esc(t.group)}</td>
        <td><span class="who ${esc(t.owner)}">${esc(NAMES[t.owner] || "Hội trưởng")}</span></td>
        <td>${t.status !== "done" ? `<button class="ib" data-asktask="${esc(t.id)}" title="Giao cho thành viên đang chọn ở bàn tròn"><i class="ti ti-message-2"></i></button>` : ""}</td>
      </tr>`).join("")}</tbody></table>` : '<p class="empty" style="padding:14px">Không có việc ở mục này.</p>'}</section>`;
  },
  decisions(){
    const pend = state.decisions.filter(d => !d.choice), done = state.decisions.filter(d => d.choice);
    return `<p class="lead2">Những việc chỉ Hội trưởng được quyết. Bấm chọn là cả hội nhận được ngay.</p>` +
      (pend.length ? `<h4 class="sec">Chờ quyết (${pend.length})</h4>` + pend.map(decreeCard).join("") : '<p class="empty"><i class="ti ti-circle-check"></i>Không còn sắc lệnh nào chờ.</p>') +
      (done.length ? `<h4 class="sec">Đã chốt (${done.length})</h4>` + done.map(decreeCard).join("") : "");
  },
  log(){
    const F = [["all","Tất cả"], ["user","Hội trưởng"], ["claude","Claude"], ["codex","Codex"], ["gemini","Gemini"], ["system","Trạm canh"]];
    const all = state.messages, list = all.filter(m => dF.log === "all" || m.from === dF.log).slice(-200).reverse();
    let day = "", rows = "";
    for(const m of list){ const d = dayLabel(m.time); if(d !== day){ day = d; rows += `<div class="fday">${esc(d)}</div>`; } rows += feedRow(m); }
    return tiles(F.map(([k, n]) => [k, n, k === "all" ? all.length : all.filter(m => m.from === k).length]), dF.log, "lf") +
      `<section class="card"><div class="feed long">${rows || '<p class="empty">Chưa có hoạt động.</p>'}</div>${list.length >= 200 ? '<p class="empty">Đang hiện 200 tin gần nhất.</p>' : ""}</section>`;
  },
  reports(){
    if(!mdFiles) return '<p class="empty"><i class="ti ti-loader-2 spin"></i>Đang đọc thư viện báo cáo…</p>';
    return `<p class="lead2">File .md trong thư mục freelancers, file mới sửa nằm trên. Bấm tên file để đọc.<button class="lnk" data-ui="mdReload"><i class="ti ti-refresh"></i>Làm mới</button></p>
      <section class="card flush">${mdFiles.length ? `<table class="dt dtl"><thead><tr><th>File</th><th>Thư mục</th><th class="w1">Sửa lúc</th></tr></thead><tbody>${mdFiles.map(f => {
        const parts = f.path.split(/[\\/]/), name = parts.pop();
        return `<tr><td><button class="tlink" data-md="${esc(f.path)}"><i class="ti ti-file-text" style="color:var(--red)"></i> ${esc(name)}</button></td><td>${esc(parts.join("/") || ".")}</td><td class="nw">${new Date(f.mtime * 1000).toLocaleString("vi-VN", {dateStyle:"short", timeStyle:"short"})}</td></tr>`; }).join("")}</tbody></table>` : '<p class="empty" style="padding:14px">Chưa có file .md nào.</p>'}</section>`;
  },
};

function keepDrafts(render){
  document.querySelectorAll(".note input").forEach(i => drafts[i.dataset.id] = i.value);
  const f = document.activeElement?.matches?.(".note input") ? document.activeElement.dataset.id : null;
  render();
  if(f){ const el = document.querySelector(`.note input[data-id="${CSS.escape(f)}"]`); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
}
function renderDash(){
  if(!state) return;
  $("#dName").textContent = state.guild ? state.guild.name : "Hội quán";
  const count = {jobs: state.jobs.filter(jobOpen).length, tasks: state.tasks.filter(t => t.status !== "done").length, decisions: state.decisions.filter(d => !d.choice).length};
  $("#dNav").innerHTML = `<div class="dws"><span>Không gian</span>${state.khong_gian === "congty" ? `<b><i class="ti ti-building"></i>Công ty</b><small title="Máy này chạy không gian Công ty (config.local.json). Việc freelance làm ở máy nhà. Dữ liệu công ty theo h16.">Freelance · ở máy nhà</small>` : `<b><i class="ti ti-briefcase"></i>Freelance</b><small title="Không gian Công ty chạy ở máy công ty (config.local.json: khong_gian = congty), dữ liệu tách hẳn (h16)">Công ty · ở máy công ty</small>`}</div>` +
    PAGES.map(([k, n, ic], i) => `<button class="dnavb ${k === dPage ? "on" : ""}" data-page="${k}" title="${n} (${i + 1})"><i class="ti ${ic}"></i><span>${n}</span>${count[k] ? `<em class="${k === "decisions" ? "red" : ""}">${count[k]}</em>` : ""}</button>`).join("");
  $("#dTitle").textContent = PAGES.find(p => p[0] === dPage)[1];
  keepDrafts(() => { $("#dBody").innerHTML = DASH[dPage](); });
  if(flashId){
    const el = $(`#dBody [data-row="${CSS.escape(flashId)}"]`); flashId = null;
    if(el){ el.scrollIntoView({block:"center"}); el.classList.add("flash"); }
  }
}
function setView(v){
  view = v; localStorage.setItem("view", v);
  document.body.classList.toggle("dashmode", v === "dash");
  const slot = v === "dash" ? $("#dUsageSlot") : document.body;
  if($("#usage").parentElement !== slot) slot.appendChild($("#usage"));
  if(v === "dash" && scenic) setScenic(false);
  world?.setPaused(v === "dash");
  toggleThemeMenu(false);
  if(state){ lastJson = ""; apply(state); }
  fitUsage(); renderFab();
}
function goPage(p, filter){
  dPage = p; localStorage.setItem("dPage", p);
  if(filter) Object.assign(dF, filter);
  if(p === "reports" && !mdFiles) loadMdFiles();
  if(view !== "dash") setView("dash"); else renderDash();
  if(!flashId) $("#dBody").scrollTop = 0;
}
function dashClick(b){
  const d = b.dataset;
  if(d.msg){ openMsg(Number(d.msg)); return true; }
  if(d.page){ const f = {}; if(d.jf) f.jobs = d.jf; if(d.tf){ f.tasks = d.tf; f.group = d.tg || "all"; } goPage(d.page, f); return true; }
  if(d.jf){ dF.jobs = d.jf; renderDash(); return true; }
  if(d.tf){ dF.tasks = d.tf; renderDash(); return true; }
  if(d.tg){ dF.group = d.tg; renderDash(); return true; }
  if(d.lf){ dF.log = d.lf; renderDash(); return true; }
  return false;
}

/* ---------- Tìm nhanh Ctrl K ---------- */
let pal = null;   // {items, i}
const palOpen = () => !$("#palette").classList.contains("hide");
function openPalette(){
  $("#palette").classList.remove("hide"); pal = null;
  const inp = $("#palInput"); inp.value = ""; inp.focus(); renderPalette();
  if(!mdFiles) loadMdFiles().then(() => { if(palOpen()) renderPalette(); });
}
function closePalette(){ $("#palette").classList.add("hide"); pal = null; }
function palItems(){
  const out = PAGES.map(([k, n, ic], i) => ({ic, label: "Đi tới: " + n, hint: String(i + 1), run: () => goPage(k)}));
  out.push({ic:"ti-messages", label:"Mở bàn tròn", hint:"C", run: () => setPanel("right", true)});
  out.push({ic: view === "dash" ? "ti-cube" : "ti-layout-dashboard", label: view === "dash" ? "Chuyển sang cảnh 3D" : "Về bảng điều khiển", hint:"V", run: () => setView(view === "dash" ? "world" : "dash")});
  out.push({ic:"ti-photo", label:"Ngắm cảnh hội quán", hint:"H", run: () => ui("scenic")});
  out.push({ic:"ti-keyboard", label:"Xem phím tắt", hint:"?", run: () => ui("help")});
  if(state){
    state.jobs.forEach(j => out.push({ic:"ti-briefcase", label: j.title_vi || j.title, sub: `Nhiệm vụ hạng ${rank(j)} · ${j.pay} · ${JOB_ST[j.status || "new"] || j.status}`, extra: j.title, run: () => { flashId = j.id; goPage("jobs", {jobs:"all"}); }}));
    state.tasks.forEach(t => out.push({ic:"ti-checklist", label: t.title, sub: `Việc ${t.group} · ${TASK_ST[t.status || "todo"] || t.status}`, extra: t.id, run: () => { flashId = t.id; goPage("tasks", {tasks:"all", group:"all"}); }}));
    state.decisions.forEach(d => out.push({ic:"ti-crown", label: d.question, sub: "Sắc lệnh · " + (d.choice ? "đã chốt" : "chờ quyết"), run: () => { flashId = d.id; goPage("decisions"); }}));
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
$("#dLogo").src = logoURL;

setView(view);
poll();
