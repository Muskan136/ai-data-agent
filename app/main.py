import base64, io, json, math, os, secrets, threading, time
from collections import defaultdict

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import db
from .agent import run_agent
from .security import hash_password, make_token, read_token, verify_password
from .tools import Ctx, auto_analysis

MAX_UPLOAD = 10 * 1024 * 1024
ROOT = os.path.dirname(os.path.dirname(__file__))
app = FastAPI(title="AI Data Analyst Agent", version="2.0")
db.init()
_plot_lock = threading.Lock()
_hits = defaultdict(list)


def clean(o):
    """Make any nested result JSON-safe (NaN/inf -> None, numpy -> python)."""
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return None if (math.isnan(o) or math.isinf(o)) else float(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    return o


class Creds(BaseModel):
    username: str = ""
    password: str = ""


def user_out(u):
    return {"id": u["id"], "username": u["username"], "is_guest": bool(u["is_guest"]),
            "server_key": bool(os.environ.get("ANTHROPIC_API_KEY"))}


def current_user(authorization: str = Header(default="")):
    uid = read_token(authorization.removeprefix("Bearer ").strip()) if authorization else None
    u = db.q("SELECT * FROM users WHERE id=?", (uid,), one=True) if uid else None
    if not u:
        raise HTTPException(401, "Not authenticated")
    return u


def _seed(uid):
    from sklearn.datasets import load_wine
    df = load_wine(as_frame=True).frame
    df["cultivar"] = df.pop("target").map({0: "A", 1: "B", 2: "C"})
    save_df(uid, "Wine (sample)", df)


def save_df(uid, name, df):
    did = db.run("INSERT INTO datasets(user_id,name,n_rows,n_cols) VALUES(?,?,?,?)", (uid, name, len(df), df.shape[1]))
    df.to_csv(db.upload_path(uid, did), index=False)
    return did


def load_df(u, did) -> pd.DataFrame:
    row = db.q("SELECT * FROM datasets WHERE id=? AND user_id=?", (did, u["id"]), one=True)
    if not row:
        raise HTTPException(404, "Dataset not found")
    return pd.read_csv(db.upload_path(u["id"], did))


# ---------------------------------------------------------------- auth
@app.post("/api/auth/signup")
def signup(c: Creds):
    name = c.username.strip().lower()
    if len(name) < 3 or len(c.password) < 6:
        raise HTTPException(400, "Username needs 3+ chars and password 6+ chars")
    if db.q("SELECT 1 FROM users WHERE username=?", (name,), one=True):
        raise HTTPException(400, "Username already taken")
    uid = db.run("INSERT INTO users(username,pw) VALUES(?,?)", (name, hash_password(c.password)))
    _seed(uid)
    u = db.q("SELECT * FROM users WHERE id=?", (uid,), one=True)
    return {"token": make_token(uid), "user": user_out(u)}


@app.post("/api/auth/login")
def login(c: Creds):
    u = db.q("SELECT * FROM users WHERE username=?", (c.username.strip().lower(),), one=True)
    if not u or not verify_password(c.password, u["pw"]):
        raise HTTPException(400, "Wrong username or password")
    return {"token": make_token(u["id"]), "user": user_out(u)}


@app.post("/api/auth/demo")
def demo():
    name = "guest-" + secrets.token_hex(3)
    uid = db.run("INSERT INTO users(username,pw,is_guest) VALUES(?,?,1)", (name, hash_password(secrets.token_hex(8))))
    _seed(uid)
    u = db.q("SELECT * FROM users WHERE id=?", (uid,), one=True)
    return {"token": make_token(uid), "user": user_out(u)}


@app.get("/api/me")
def me(u=Depends(current_user)):
    return user_out(u)


@app.get("/api/health")
def health():
    return {"status": "ok"}


# ------------------------------------------------------------- datasets
@app.get("/api/datasets")
def list_datasets(u=Depends(current_user)):
    return db.q("SELECT * FROM datasets WHERE user_id=? ORDER BY id DESC", (u["id"],))


@app.post("/api/datasets")
async def upload(file: UploadFile = File(...), u=Depends(current_user)):
    raw = await file.read()
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "File too large (10 MB max)")
    try:
        df = pd.read_csv(io.BytesIO(raw))
    except Exception:
        raise HTTPException(400, "Could not read that file as CSV")
    if df.shape[1] < 2 or len(df) < 10:
        raise HTTPException(400, "Need at least 2 columns and 10 rows")
    did = save_df(u["id"], file.filename or "upload.csv", df)
    return {"id": did}


@app.delete("/api/datasets/{did}")
def delete_dataset(did: int, u=Depends(current_user)):
    load_df(u, did)
    for sql in ("DELETE FROM messages WHERE conv_id IN (SELECT id FROM conversations WHERE dataset_id=?)",
                "DELETE FROM conversations WHERE dataset_id=?", "DELETE FROM insights WHERE dataset_id=?", "DELETE FROM datasets WHERE id=?"):
        db.run(sql, (did,))
    try:
        os.remove(db.upload_path(u["id"], did))
    except OSError:
        pass
    return {"ok": True}


def profile(df: pd.DataFrame):
    cols, num = [], df.select_dtypes("number").columns.tolist()
    for c in df.columns:
        s = df[c]
        info = {"name": c, "dtype": str(s.dtype), "missing": int(s.isna().sum()), "missing_pct": float(s.isna().mean()),
                "unique": int(s.nunique()), "numeric": c in num}
        if c in num and s.notna().any():
            counts, edges = np.histogram(s.dropna(), bins=12)
            info.update(min=s.min(), max=s.max(), mean=s.mean(), std=s.std(),
                        hist={"counts": counts.tolist(), "edges": [round(float(e), 3) for e in edges]})
        else:
            vc = s.astype(str).value_counts().head(8)
            info["top"] = {"labels": vc.index.tolist(), "counts": vc.values.tolist()}
        cols.append(info)
    corr = None
    if len(num) >= 2:
        cn = num[:12]
        corr = {"cols": cn, "matrix": df[cn].corr().round(2).values.tolist()}
    return {"rows": len(df), "cols": df.shape[1], "numeric": len(num), "missing_pct": float(df.isna().mean().mean()),
            "duplicates": int(df.duplicated().sum()), "columns": cols, "corr": corr,
            "preview": {"columns": list(df.columns), "rows": df.head(12).astype(object).where(df.head(12).notna(), None).values.tolist()}}


@app.get("/api/datasets/{did}")
def dataset_detail(did: int, u=Depends(current_user)):
    row = db.q("SELECT * FROM datasets WHERE id=?", (did,), one=True)
    df = load_df(u, did)
    return clean({"dataset": row, **profile(df)})


def get_insights(u, did, target):
    df = load_df(u, did)
    if target not in df.columns:
        raise HTTPException(400, f"Unknown column '{target}'")
    hit = db.q("SELECT payload FROM insights WHERE dataset_id=? AND target=?", (did, target), one=True)
    if hit:
        return json.loads(hit["payload"])
    with _plot_lock:
        res = clean(auto_analysis(Ctx(df), target))
    db.run("INSERT OR REPLACE INTO insights VALUES(?,?,?)", (did, target, json.dumps(res)))
    return res


@app.get("/api/datasets/{did}/insights")
def insights(did: int, target: str, u=Depends(current_user)):
    return get_insights(u, did, target)


@app.get("/api/datasets/{did}/report", response_class=HTMLResponse)
def report(did: int, target: str, u=Depends(current_user)):
    ds, r = db.q("SELECT * FROM datasets WHERE id=?", (did,), one=True), get_insights(u, did, target)
    m = r["model"]
    esc = lambda s: str(s).replace("&", "&amp;").replace("<", "&lt;")
    rows = "".join(f"<tr><td>{esc(k)}</td><td>{v:.3f}</td></tr>" for k, v in m["cv_scores"].items())
    feats = "".join(f"<tr><td>{esc(f['feature'])}</td><td>{f['importance']:.4f}</td></tr>" for f in m["top_features"])
    corr = "".join(f"<tr><td>{esc(p.get('a', p.get('x','')))}</td><td>{esc(p.get('b', p.get('y','')))}</td><td>{p.get('corr',0):.2f}</td></tr>" for p in r["correlations"].get("top_pairs", []))
    return f"""<!doctype html><meta charset=utf-8><title>Report - {esc(ds['name'])}</title>
<style>body{{font:15px/1.6 system-ui;max-width:820px;margin:40px auto;padding:0 20px;color:#111}}h1{{margin-bottom:0}}table{{border-collapse:collapse;width:100%;margin:8px 0 24px}}td,th{{border:1px solid #ddd;padding:7px 10px;text-align:left}}th{{background:#f4f4f8}}.k{{display:flex;gap:14px}}.k div{{flex:1;background:#f4f4f8;padding:12px;border-radius:8px}}</style>
<h1>Analysis report: {esc(ds['name'])}</h1><p>Target: <b>{esc(target)}</b> &middot; {r['profile']['rows']:,} rows &middot; {len(r['profile']['columns'])} columns</p>
<div class=k><div><b>Task</b><br>{esc(m['task'])}</div><div><b>Best model</b><br>{esc(m['best_model'])}</div><div><b>Outliers</b><br>{r['outliers']['n_outliers']} ({r['outliers']['share']:.1%})</div></div>
<h2>Model comparison ({esc(m['metric'])}, cross-validated)</h2><table><tr><th>Model</th><th>Score</th></tr>{rows}</table>
<h2>What drives {esc(target)} (permutation importance)</h2><table><tr><th>Feature</th><th>Importance</th></tr>{feats}</table>
<h2>Strongest correlations</h2><table><tr><th>A</th><th>B</th><th>Corr</th></tr>{corr}</table>
<p style="color:#777">Generated by AI Data Analyst Agent. Scores are cross-validated on the uploaded data.</p>"""


# --------------------------------------------------------- conversations
def figs_b64(ctx):
    import matplotlib.pyplot as plt
    out = []
    for title, fig in ctx.figs:
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=110)
        plt.close(fig)
        out.append({"title": title, "png": base64.b64encode(buf.getvalue()).decode()})
    return out


@app.get("/api/datasets/{did}/conversations")
def conversations(did: int, u=Depends(current_user)):
    return db.q("SELECT * FROM conversations WHERE dataset_id=? AND user_id=? ORDER BY id DESC", (did, u["id"]))


@app.get("/api/conversations/{cid}")
def conversation(cid: int, u=Depends(current_user)):
    c = db.q("SELECT * FROM conversations WHERE id=? AND user_id=?", (cid, u["id"]), one=True)
    if not c:
        raise HTTPException(404, "Not found")
    msgs = db.q("SELECT * FROM messages WHERE conv_id=? ORDER BY id", (cid,))
    for m in msgs:
        m["trace"] = json.loads(m["trace"] or "[]")
        m["figs"] = json.loads(m["figs"] or "[]")
    return {"conversation": c, "messages": msgs}


@app.delete("/api/conversations/{cid}")
def del_conv(cid: int, u=Depends(current_user)):
    if db.q("SELECT 1 FROM conversations WHERE id=? AND user_id=?", (cid, u["id"]), one=True):
        db.run("DELETE FROM messages WHERE conv_id=?", (cid,))
        db.run("DELETE FROM conversations WHERE id=?", (cid,))
    return {"ok": True}


class ChatIn(BaseModel):
    message: str
    conversation_id: int | None = None


def make_client(key):
    from anthropic import Anthropic
    return Anthropic(api_key=key)


@app.post("/api/datasets/{did}/chat")
def chat(did: int, body: ChatIn, u=Depends(current_user), x_api_key: str = Header(default=""), x_model: str = Header(default="")):
    key = x_api_key or os.environ.get("ANTHROPIC_API_KEY", "")
    if not key:
        raise HTTPException(400, "Add your Anthropic API key (top right) to chat with the agent.")
    msg = body.message.strip()
    if not msg or len(msg) > 2000:
        raise HTTPException(400, "Message must be 1-2000 characters")
    now = time.time()
    _hits[u["id"]] = [t for t in _hits[u["id"]] if now - t < 3600]
    if len(_hits[u["id"]]) >= 40:
        raise HTTPException(429, "Rate limit: 40 questions per hour")
    _hits[u["id"]].append(now)
    df = load_df(u, did)
    cid = body.conversation_id
    if cid and not db.q("SELECT 1 FROM conversations WHERE id=? AND user_id=?", (cid, u["id"]), one=True):
        raise HTTPException(404, "Conversation not found")
    if not cid:
        cid = db.run("INSERT INTO conversations(user_id,dataset_id,title) VALUES(?,?,?)", (u["id"], did, msg[:60]))
    prior = db.q("SELECT role,content FROM messages WHERE conv_id=? ORDER BY id", (cid,))
    history = [(prior[i]["content"], prior[i + 1]["content"]) for i in range(0, len(prior) - 1, 2)]
    ctx = Ctx(df)
    try:
        with _plot_lock:
            answer, trace = run_agent(msg, ctx, make_client(key), x_model or "claude-sonnet-5-5", history)
            figs = figs_b64(ctx)
    except Exception as e:
        raise HTTPException(502, f"The model call failed: {str(e)[:200]}")
    trace = clean(trace)
    db.run("INSERT INTO messages(conv_id,role,content) VALUES(?,?,?)", (cid, "user", msg))
    db.run("INSERT INTO messages(conv_id,role,content,trace,figs) VALUES(?,?,?,?,?)",
           (cid, "assistant", answer, json.dumps(trace, default=str), json.dumps(figs)))
    return {"conversation_id": cid, "answer": answer, "trace": trace, "figs": figs}


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    return JSONResponse({"detail": "Internal error"}, status_code=500)


app.mount("/", StaticFiles(directory=os.path.join(ROOT, "static"), html=True), name="static")
