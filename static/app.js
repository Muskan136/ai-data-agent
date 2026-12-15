const heat = v => v == null ? "transparent" : (v >= 0 ? `rgba(124,92,255,${Math.abs(v) * .85})` : `rgba(248,113,113,${Math.abs(v) * .85})`);
const SUGGEST = t => ["Give me an overview of this dataset", `Which features best predict ${t}?`, "Find outliers and explain them", "Show the strongest correlations and plot one"];

async function datasetsPage() {
  const list = await api("/datasets");
  const file = h("input", { type: "file", accept: ".csv", style: "display:none" });
  const up = async f => { if (!f) return; const fd = new FormData(); fd.append("file", f); try { const r = await api("/datasets", { form: fd }); toast("Dataset uploaded"); location.hash = "#/datasets/" + r.id; } catch (e) { toast(e.message, 1); } };
  file.onchange = () => up(file.files[0]);
  const drop = h("div", { class: "drop", onclick: () => file.click(), ondragover: e => { e.preventDefault(); drop.classList.add("over"); }, ondragleave: () => drop.classList.remove("over"), ondrop: e => { e.preventDefault(); up(e.dataTransfer.files[0]); } }, icon("up"), h("div", {}, h("b", {}, "Drop a CSV here"), " or click to browse"), h("div", { class: "sm" }, "Up to 10 MB · at least 2 columns and 10 rows"));
  drop.firstChild.style.cssText = "width:26px;height:26px;margin-bottom:6px";
  return h("div", {},
    h("div", { class: "hero" }, h("h1", {}, "Ask your data anything."), h("p", {}, "Upload a CSV. Get instant profiling and AutoML insights, then chat with an agent that plans, runs safe analysis tools, and shows every step it took."),
      h("div", { class: "row mt" }, ["LLM tool use", "AutoML", "Explainability", "Anomaly detection", "Guardrails"].map(t => badge(t, "b-acc")))),
    h("div", { class: "grid g2" }, h("div", {}, drop, file),
      h("div", { class: "card" }, h("h3", {}, "How it works"), h("div", { class: "sm muted" }, "1. Upload or pick a dataset", h("br"), "2. Review the profile, correlations and model insights", h("br"), "3. Chat: the agent calls typed tools (no code execution), plots charts and explains results", h("br"), "4. Export a report"))),
    h("h2", { class: "mt mb" }, "Your datasets"),
    list.length ? h("div", { class: "grid g3" }, ...list.map(d => h("div", { class: "card" }, h("h3", {}, d.name), h("div", { class: "muted sm mb" }, `${fmt(d.n_rows)} rows · ${d.n_cols} columns`),
      h("div", { class: "row" }, h("a", { class: "btn pri sm", href: "#/datasets/" + d.id }, "Open"), h("button", { class: "btn sm bad", onclick: async () => { if (confirm("Delete this dataset and its chats?")) { await api("/datasets/" + d.id, { method: "DELETE" }); toast("Deleted"); route(); } } }, icon("trash")))))) : empty("No datasets yet", "Upload a CSV to get started."));
}

function profileView(p) {
  const cols = [{ label: "Column", render: c => h("b", {}, c.name) }, { label: "Type", render: c => badge(c.numeric ? "numeric" : "text", c.numeric ? "b-acc" : "") },
    { label: "Missing", render: c => h("div", { style: "min-width:90px" }, h("div", { class: "sm" }, pct(c.missing_pct)), h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, c.missing_pct * 100)}%` }))) },
    { label: "Unique", key: "unique" }, { label: "Summary", render: c => c.numeric ? h("span", { class: "muted sm" }, `min ${fmt(c.min)} · mean ${fmt(c.mean)} · max ${fmt(c.max)}`) : h("span", { class: "muted sm" }, (c.top?.labels || []).slice(0, 3).join(", ")) }];
  const colModal = c => modal(c.name, c.numeric ? chart("bar", c.hist.edges.slice(0, -1).map(e => fmt(e, 1)), [{ label: "Rows", data: c.hist.counts }]) : chart("bar", c.top.labels, [{ label: "Rows", data: c.top.counts }], { horizontal: true }));
  const cm = p.corr;
  return h("div", {},
    h("div", { class: "grid g5 mb" }, stat("Rows", fmt(p.rows), "records"), stat("Columns", p.cols, `${p.numeric} numeric`), stat("Missing", pct(p.missing_pct), "of all cells"), stat("Duplicates", fmt(p.duplicates), "repeated rows"), stat("Text columns", p.cols - p.numeric, "categorical")),
    h("h2", { class: "mb" }, "Columns ", h("span", { class: "muted sm" }, "· click a row for its distribution")), table(cols, p.columns, { onrow: colModal }),
    h("h2", { class: "mt mb" }, "Preview"), h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ...p.preview.columns.map(c => h("th", {}, c)))), h("tbody", {}, ...p.preview.rows.map(r => h("tr", {}, ...r.map(v => h("td", {}, v == null ? "–" : String(v)))))))),
    cm ? [h("h2", { class: "mt mb" }, "Correlation heatmap"), h("div", { class: "tw" }, h("table", { class: "heat" }, h("thead", {}, h("tr", {}, h("th", {}), ...cm.cols.map(c => h("th", {}, c.slice(0, 9))))), h("tbody", {}, ...cm.cols.map((r, i) => h("tr", {}, h("th", {}, r), ...cm.matrix[i].map(v => h("td", { style: `background:${heat(v)}`, title: v }, v == null ? "" : v.toFixed(2))))))))] : null);
}

async function insightsView(d, p) {
  const box = h("div"); const sel = h("select", {}, ...p.columns.map(c => h("option", { value: c.name }, c.name))); sel.value = p.columns[p.columns.length - 1].name;
  const load = async () => {
    box.replaceChildren(skeleton(4));
    try {
      const r = await api(`/datasets/${d.id}/insights?target=${encodeURIComponent(sel.value)}`), m = r.model, sc = m.cv_scores, best = m.best_model, gain = sc[best] - sc.baseline;
      box.replaceChildren(
        h("div", { class: "grid g4 mb" }, stat("Task", m.task, "metric: " + m.metric), stat("Best model", best.replace(/_/g, " "), "cross-validated"), stat("Score", fmt(sc[best], 3), `+${fmt(gain)} vs baseline`), stat("Outliers", r.outliers.n_outliers, pct(r.outliers.share) + " of rows")),
        h("div", { class: "card mb", style: "border-left:3px solid var(--accent)" }, h("b", {}, best.replace(/_/g, " ")), ` scores ${fmt(sc[best])} versus ${fmt(sc.baseline)} for a naive baseline. Strongest drivers of `, h("code", {}, sel.value), ": ", m.top_features.slice(0, 3).map(f => f.feature).join(", "), "."),
        h("div", { class: "grid g2" }, h("div", { class: "card" }, h("h3", {}, "Model comparison"), chart("bar", Object.keys(sc), [{ label: m.metric, data: Object.values(sc) }], { horizontal: true })),
          h("div", { class: "card" }, h("h3", {}, "What drives the prediction"), chart("bar", m.top_features.map(f => f.feature), [{ label: "Permutation importance", data: m.top_features.map(f => f.importance) }], { horizontal: true }))),
        h("h2", { class: "mt mb" }, "Strongest correlations"), table([{ label: "A", key: "a" }, { label: "B", key: "b" }, { label: "Correlation", render: r => h("div", { class: "row" }, h("b", {}, fmt(r.corr)), h("div", { class: "bar", style: "width:90px" }, h("i", { style: `width:${Math.abs(r.corr) * 100}%` }))) }], r.correlations.top_pairs));
    } catch (e) { box.replaceChildren(empty("Could not analyse", e.message)); }
  };
  sel.onchange = load; setTimeout(load);
  const dl = h("button", { class: "btn", onclick: async () => { const html = await api(`/datasets/${d.id}/report?target=${encodeURIComponent(sel.value)}`); const a = h("a", { href: URL.createObjectURL(new Blob([html], { type: "text/html" })), download: `report-${d.name}.html` }); a.click(); } }, "Download report");
  return h("div", {}, h("div", { class: "row between mb" }, h("div", { class: "row" }, h("label", { style: "margin:0" }, "Predict"), h("div", { style: "min-width:220px" }, sel)), dl), box);
}

function chatView(d, p) {
  let cid = null; const log = h("div", { class: "chat" }), target = p.columns[p.columns.length - 1].name;
  const ta = h("textarea", { placeholder: "Ask about your data… (Enter to send)", rows: 1 }), history = h("select", {}, h("option", { value: "" }, "New conversation"));
  const bubble = (role, text, extra) => h("div", { class: "msg " + (role === "user" ? "u" : "a") }, h("div", { class: "who" }, role === "user" ? "You" : "Agent"), h("div", { class: "bub" }, role === "user" ? h("p", {}, text) : h("div", { html: md(text) }), extra || null));
  const extras = m => [...(m.figs || []).map(f => h("img", { src: "data:image/png;base64," + f.png, alt: f.title })), m.trace?.length ? h("details", {}, h("summary", {}, `Agent trace · ${m.trace.length} tool call${m.trace.length > 1 ? "s" : ""}`), ...m.trace.map(s => h("div", { class: "mt" }, h("b", { class: "mono" }, s.tool), " ", h("code", {}, JSON.stringify(s.input)), h("pre", { class: "mt" }, JSON.stringify(s.output, null, 1).slice(0, 1500))))) : null];
  const intro = () => log.replaceChildren(h("div", { class: "card" }, h("h3", {}, "Try one"), h("div", { class: "chips" }, ...SUGGEST(target).map(s => h("span", { class: "chip", onclick: () => send(s) }, s)))), hasKey() ? null : h("div", { class: "card", style: "border-color:#6b5316" }, "Add your Anthropic API key (top right) to chat. Insights and profiling work without one."));
  const loadList = async () => { const cs = await api(`/datasets/${d.id}/conversations`); history.replaceChildren(h("option", { value: "" }, "New conversation"), ...cs.map(c => h("option", { value: c.id }, c.title))); history.value = cid || ""; };
  history.onchange = async () => { if (!history.value) { cid = null; return intro(); } cid = +history.value; const r = await api("/conversations/" + cid); log.replaceChildren(...r.messages.map(m => bubble(m.role, m.content, extras(m)))); };
  async function send(text) {
    text = (text || ta.value).trim(); if (!text) return; ta.value = "";
    if (!log.querySelector(".msg")) log.replaceChildren();
    log.append(bubble("user", text)); const wait = h("div", { class: "msg" }, h("div", { class: "bub row" }, h("span", { class: "spin" }), h("span", { class: "muted" }, "Agent is planning and running tools…"))); log.append(wait); wait.scrollIntoView({ block: "end" });
    try { const r = await api(`/datasets/${d.id}/chat`, { body: { message: text, conversation_id: cid } }); cid = r.conversation_id; wait.replaceWith(bubble("assistant", r.answer, extras(r))); loadList(); }
    catch (e) { wait.replaceWith(h("div", { class: "card", style: "border-color:#6b2a2a" }, e.message)); }
    log.lastChild.scrollIntoView({ block: "end" });
  }
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  intro(); loadList();
  return h("div", {}, h("div", { class: "row between mb" }, h("div", { style: "min-width:260px" }, history)), log, h("div", { class: "composer" }, h("div", { class: "box" }, ta, h("button", { class: "btn pri", onclick: () => send() }, icon("send")))));
}

async function datasetPage({ id }) {
  const p = await api("/datasets/" + id), d = p.dataset;
  return h("div", {}, h("div", { class: "row between mb" }, h("div", {}, h("h1", {}, d.name), h("div", { class: "muted sm" }, `${fmt(p.rows)} rows · ${p.cols} columns`)), h("a", { class: "btn", href: "#/datasets" }, "← All datasets")),
    tabs([["ov", "Overview"], ["in", "Insights (AutoML)"], ["ch", "Agent chat"]], "ov", async (t, body) => { body.append(t === "ov" ? profileView(p) : t === "in" ? await insightsView(d, p) : chatView(d, p)); }));
}

function about() {
  return h("div", {}, h("h1", { class: "mb" }, "How it works"), h("div", { class: "grid g2" },
    h("div", { class: "card" }, h("h3", {}, "Architecture"), h("pre", {}, "Browser (SPA)\n  └─ FastAPI  ── SQLite (users, datasets, chats)\n        ├─ Profiling + AutoML  (pandas, scikit-learn)\n        └─ Agent loop ── Claude tool use\n             describe_data · aggregate · correlations\n             detect_outliers · plot · train_model")),
    h("div", { class: "card" }, h("h3", {}, "Guardrails"), h("ul", { class: "sm", style: "padding-left:18px;margin:0" }, ...["No eval/exec: typed arguments, validated column names, whitelisted filter operators", "Step limit, row cap and truncated tool output", "Tool errors go back to the model so it can self-correct", "Dataset values are treated as untrusted data (prompt-injection defence)", "Your API key stays in your browser; per-user rate limit on the server", "Passwords hashed with PBKDF2; signed session tokens"].map(t => h("li", {}, t))))));
}

boot({ name: "AI Data Analyst", logo: "A", accent: "#7c5cff", accent2: "#22d3ee", tagline: "Chat with your data. Every step visible.", needsKey: true,
  routes: [
    { path: "/datasets", nav: "ds", label: "Datasets", icon: "db", title: "Datasets", render: datasetsPage },
    { path: "/datasets/:id", nav: "ds", title: "Dataset", render: datasetPage },
    { path: "/about", nav: "about", label: "How it works", icon: "shield", title: "How it works", render: about }] });
