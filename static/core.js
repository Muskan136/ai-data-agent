/* Tiny SPA framework shared by the three apps: auth, router, UI helpers, API client. */
const $ = (s, r = document) => r.querySelector(s);
const ICONS = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  db: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z",
  chart: "M4 20V10m6 10V4m6 16v-7m5 7H3",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  check: "M5 12l5 5L20 7",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  search: "M11 19a8 8 0 1 1 5.3-2L21 21",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  key: "M15 7a4 4 0 1 1-3.6 5.7L4 20v-3H1v-3h3l5.5-5.4A4 4 0 0 1 15 7z",
  out: "M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4m7 14l5-5-5-5m5 5H9",
  plus: "M12 5v14M5 12h14", trash: "M4 7h16M9 7V4h6v3m-8 0l1 13h8l1-13",
  menu: "M3 6h18M3 12h18M3 18h18", send: "M22 2L11 13M22 2l-7 20-4-9-9-4z", up: "M12 16V4m-5 5l5-5 5 5M4 20h16",
  net: "M12 3v6m0 0a3 3 0 1 0 0 6m0-6a3 3 0 1 1 0 6m0 0v6M5 8h4m6 0h4M5 16h4m6 0h4",
};
function icon(n) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.8"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ICONS[n] || ICONS.doc); s.appendChild(p); return s; }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;   // only ever fed pre-escaped strings
    else if (k === "value") e.value = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function md(t) {  // minimal, escape-first markdown for model output
  let s = esc(t).replace(/```([\s\S]*?)```/g, (_, c) => `<pre>${c.trim()}</pre>`).replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  const out = []; let list = false;
  for (const line of s.split("\n")) {
    const m = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    if (m) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${m[1]}</li>`); }
    else { if (list) { out.push("</ul>"); list = false; } out.push(line.trim() ? (line.startsWith("<pre") ? line : `<p>${line}</p>`) : ""); }
  }
  if (list) out.push("</ul>"); return out.join("");
}
const fmt = (n, d = 2) => n == null ? "–" : (typeof n === "number" ? (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(d)) : n);
const pct = n => n == null ? "–" : (n * 100).toFixed(0) + "%";
function toast(msg, err) { let w = $(".toasts") || document.body.appendChild(h("div", { class: "toasts" })); const t = h("div", { class: "toast" + (err ? " err" : "") }, msg); w.append(t); setTimeout(() => t.remove(), 4200); }
function modal(title, body, actions = []) {
  const close = () => ov.remove();
  const ov = h("div", { class: "overlay", onclick: e => e.target === ov && close() }, h("div", { class: "modal" }, h("h2", { class: "mb" }, title), body, h("div", { class: "row mt", style: "justify-content:flex-end" }, ...actions.map(a => h("button", { class: "btn " + (a.pri ? "pri" : ""), onclick: async () => { if ((await a.fn?.()) !== false) close(); } }, a.label)), actions.length ? null : h("button", { class: "btn", onclick: close }, "Close"))));
  document.body.append(ov); return close;
}
const skeleton = (n = 3) => h("div", { class: "grid g3" }, ...Array.from({ length: n }, () => h("div", { class: "skel" })));
const empty = (title, text, action) => h("div", { class: "empty" }, h("b", {}, title), h("div", {}, text), action ? h("div", { class: "mt" }, action) : null);
const stat = (lbl, val, sub) => h("div", { class: "card stat" }, h("div", { class: "lbl" }, lbl), h("div", { class: "val" }, val), h("div", { class: "sub" }, sub || ""));
const badge = (t, k = "") => h("span", { class: "badge " + k }, t);
function table(cols, rows, opt = {}) {
  return h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ...cols.map(c => h("th", {}, c.label)))),
    h("tbody", {}, ...rows.map(r => h("tr", { onclick: opt.onrow ? () => opt.onrow(r) : null, style: opt.onrow ? "cursor:pointer" : "" }, ...cols.map(c => h("td", {}, c.render ? c.render(r) : fmt(r[c.key]))))))));
}
function tabs(items, start, onchange) {
  const bar = h("div", { class: "tabs" }); const body = h("div");
  const show = id => { [...bar.children].forEach(b => b.classList.toggle("on", b.dataset.id === id)); body.replaceChildren(); onchange(id, body); };
  items.forEach(([id, label]) => bar.append(h("button", { "data-id": id, onclick: () => show(id) }, label)));
  show(start || items[0][0]); return h("div", {}, bar, body);
}
let _charts = [];
function chart(type, labels, datasets, opts = {}) {
  const hgt = opts.height || (type === "doughnut" ? 190 : opts.horizontal ? Math.max(200, labels.length * 32 + 50) : 240);
  const c = h("canvas"), wrap = h("div", { style: `position:relative;height:${hgt}px` }, c);
  setTimeout(() => {
    if (!window.Chart) { wrap.replaceChildren(h("div", { class: "muted sm" }, "Chart library unavailable offline.")); return; }
    Chart.defaults.color = "#8d9bb5"; Chart.defaults.borderColor = "#202b42"; Chart.defaults.font.family = "Inter,system-ui,sans-serif";
    const cs = getComputedStyle(document.documentElement), accent = cs.getPropertyValue("--accent").trim(), a2 = cs.getPropertyValue("--accent2").trim();
    const pal = [accent, a2, "#f472b6", "#fbbf24", "#c084fc", "#60a5fa", "#fb923c", "#a78bfa", "#94a3b8", "#f87171"];
    _charts.push(new Chart(c, { type, data: { labels, datasets: datasets.map((d, i) => ({ borderRadius: 6, backgroundColor: type === "doughnut" ? pal : (d.color || pal[i % pal.length]), borderColor: type === "line" ? (d.color || pal[i]) : type === "doughnut" ? "#111827" : "transparent", tension: .3, pointRadius: 0, ...d })) },
      options: { indexAxis: opts.horizontal ? "y" : "x", responsive: true, maintainAspectRatio: false, cutout: type === "doughnut" ? "62%" : undefined, plugins: { legend: { display: datasets.length > 1 || type === "doughnut", position: type === "doughnut" ? "right" : "bottom", labels: { boxWidth: 10, usePointStyle: true } } },
        scales: type === "doughnut" ? {} : { x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 }, max: opts.horizontal ? opts.max : undefined }, y: { beginAtZero: true, max: opts.horizontal ? undefined : opts.max, ticks: { autoSkip: false } } } } }));
  });
  return wrap;
}

/* ---------------- API + auth + shell ---------------- */
const S = { token: localStorage.getItem("token"), user: null, cfg: null };
async function api(path, o = {}) {
  const hd = { ...(o.headers || {}) };
  if (S.token) hd.Authorization = "Bearer " + S.token;
  const k = localStorage.getItem("apikey"); if (k) hd["X-API-Key"] = k;
  const mdl = localStorage.getItem("model"); if (mdl) hd["X-Model"] = mdl;
  let body = o.form || undefined;
  if (o.body !== undefined) { hd["Content-Type"] = "application/json"; body = JSON.stringify(o.body); }
  const r = await fetch("/api" + path, { method: o.method || (body ? "POST" : "GET"), headers: hd, body });
  if (r.status === 401 && S.token) { logout(); throw new Error("Session expired"); }
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new Error(data.detail || data || r.statusText);
  return data;
}
function logout() { localStorage.removeItem("token"); S.token = null; S.user = null; showAuth(); }
function showAuth() {
  const c = S.cfg; let mode = "login"; const msg = h("div", { class: "sm", style: "color:var(--bad);min-height:20px" });
  const u = h("input", { placeholder: "username", autocomplete: "username" }), p = h("input", { type: "password", placeholder: "password (min 6 chars)", autocomplete: "current-password" });
  const go = async (path, body) => { try { const r = await api(path, { body }); localStorage.setItem("token", r.token); S.token = r.token; S.user = r.user; boot2(); } catch (e) { msg.textContent = e.message; } };
  const title = h("h2", {}, "Sign in"), sw = h("a", { href: "#", onclick: e => { e.preventDefault(); mode = mode === "login" ? "signup" : "login"; title.textContent = mode === "login" ? "Sign in" : "Create account"; main.textContent = mode === "login" ? "Sign in" : "Sign up"; sw.textContent = mode === "login" ? "Need an account? Sign up" : "Have an account? Sign in"; } }, "Need an account? Sign up");
  const main = h("button", { class: "btn pri", style: "width:100%;justify-content:center", onclick: () => go("/auth/" + mode, { username: u.value, password: p.value }) }, "Sign in");
  document.body.replaceChildren(h("div", { class: "auth" }, h("div", { class: "box" },
    h("div", { class: "brand", style: "padding-left:0" }, h("div", { class: "logo" }, c.logo), c.name),
    h("p", { class: "muted", style: "margin:0 0 18px" }, c.tagline), title, h("div", { class: "mt" }),
    h("div", { class: "field" }, h("label", {}, "Username"), u), h("div", { class: "field" }, h("label", {}, "Password"), p), msg, main,
    h("button", { class: "btn", style: "width:100%;justify-content:center;margin-top:10px", onclick: () => go("/auth/demo", {}) }, "Try the demo (no sign-up)"),
    h("div", { class: "sm mt", style: "text-align:center" }, sw))));
  p.addEventListener("keydown", e => e.key === "Enter" && main.click());
}
function settings() {
  const k = h("input", { type: "password", placeholder: "sk-ant-...", value: localStorage.getItem("apikey") || "" });
  const m = h("input", { value: localStorage.getItem("model") || "claude-sonnet-5-5" });
  modal("Settings", h("div", {}, h("p", { class: "muted sm" }, "Your Anthropic API key is kept only in this browser and sent per request. It is never stored on the server. Optional: features marked AI need it."), h("div", { class: "field" }, h("label", {}, "Anthropic API key"), k), h("div", { class: "field" }, h("label", {}, "Model"), m)),
    [{ label: "Save", pri: true, fn: () => { k.value ? localStorage.setItem("apikey", k.value.trim()) : localStorage.removeItem("apikey"); localStorage.setItem("model", m.value.trim() || "claude-sonnet-5-5"); toast("Settings saved"); route(); } }]);
}
const hasKey = () => !!localStorage.getItem("apikey") || S.user?.server_key;
function compile(path) { const keys = []; const re = new RegExp("^" + path.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$"); return { re, keys }; }
async function route() {
  if (!S.cfg || !S.user) return;
  const hash = (location.hash.slice(1) || S.cfg.routes[0].path).split("?")[0]; let hit = null, params = {};
  for (const r of S.cfg.routes) { const { re, keys } = compile(r.path); const m = hash.match(re); if (m) { hit = r; keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1])); break; } }
  if (!hit) { location.hash = "#" + S.cfg.routes[0].path; return; }
  document.querySelectorAll(".nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === hit.nav));
  $("#ttl").textContent = hit.title || ""; $(".side").classList.remove("open");
  const page = $("#page"); page.replaceChildren(skeleton());
  _charts.forEach(c => c.destroy()); _charts = [];
  try { const el = await hit.render(params); page.replaceChildren(el); window.scrollTo(0, 0); } catch (e) { page.replaceChildren(empty("Something went wrong", e.message)); }
}
function boot2() {
  const c = S.cfg;
  document.body.replaceChildren(h("div", { class: "app" },
    h("aside", { class: "side" }, h("div", { class: "brand" }, h("div", { class: "logo" }, c.logo), c.name),
      h("nav", { class: "nav" }, ...c.routes.filter(r => r.label).map(r => h("a", { href: "#" + r.path, "data-nav": r.nav }, icon(r.icon), r.label))),
      h("div", { class: "grow" }), h("small", {}, "Signed in as ", h("b", {}, S.user.username)), h("div", { class: "nav" }, h("a", { href: "#", onclick: e => { e.preventDefault(); logout(); } }, icon("out"), "Sign out"))),
    h("div", { class: "main" }, h("div", { class: "top" }, h("button", { class: "btn sm burger", onclick: () => $(".side").classList.toggle("open") }, icon("menu")), h("div", { class: "title", id: "ttl" }), h("div", { class: "sp" }),
      c.needsKey ? h("button", { class: "btn sm", onclick: settings }, icon("key"), hasKey() ? "API key set" : "Add API key") : null),
      h("div", { class: "page", id: "page" }))));
  $(".nav").querySelectorAll("a").forEach(a => { const r = c.routes.find(x => x.nav === a.dataset.nav && x.label); if (r) a.setAttribute("href", "#" + r.path.replace(/\/:.*$/, "")); });
  route();
}
async function boot(cfg) {
  S.cfg = cfg; document.title = cfg.name; document.documentElement.style.setProperty("--accent", cfg.accent); document.documentElement.style.setProperty("--accent2", cfg.accent2);
  window.addEventListener("hashchange", route);
  if (S.token) { try { S.user = await api("/me"); return boot2(); } catch { S.token = null; localStorage.removeItem("token"); } }
  showAuth();
}
