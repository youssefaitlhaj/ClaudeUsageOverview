"""PROTOTYPE — throwaway. Builds prototype/index.html from template.html + real
aggregates from ~/.claude/projects (numbers and metadata only, never content).
Run: python3 prototype/gen_data.py
"""
import json, os, glob, subprocess, collections, datetime as dt
from pathlib import Path

ROOT = Path.home() / ".claude" / "projects"
HERE = Path(__file__).parent
IDLE = 300
# USD / MTok: input, output, cache read, 5m write, 1h write (spec §5)
PRICES = {
    "claude-fable-5-2": (8, 40, .20, 10, 16), "claude-fable-5-1": (10, 50, .25, 12.5, 20),
    "claude-fable-5": (10, 50, 1.0, 12.5, 20), "claude-opus-5-5": (4, 20, .20, 5, 8),
    "claude-opus-5": (5, 25, .5, 6.25, 10), "claude-opus-4-8": (5, 25, .5, 6.25, 10),
    "claude-opus-4-7": (5, 25, .5, 6.25, 10), "claude-opus-4-6": (5, 25, .5, 6.25, 10),
    "claude-sonnet-5-5": (2, 10, .10, 2.5, 4), "claude-sonnet-5": (2, 10, .20, 2.5, 4),
    "claude-sonnet-4-6": (3, 15, .30, 3.75, 6), "claude-haiku-5-5": (.1, .5, .01, .125, .2),
    "claude-haiku-4-5": (1, 5, .1, 1.25, 2),
}

def price(model):
    best = max((p for p in PRICES if model.startswith(p)), key=len, default=None)
    return PRICES[best] if best else None

_roots = {}
def project_root(cwd):
    if cwd in _roots: return _roots[cwd]
    r = cwd
    try:
        out = subprocess.run(["git", "-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                             capture_output=True, text=True, timeout=2).stdout.strip()
        if out.endswith("/.git"): r = out[:-5]
    except Exception: pass
    _roots[cwd] = r
    return r

events = {}            # id -> event
marks = collections.defaultdict(list)
meta = {}              # sessionId -> (cwd, branch)

for path in glob.glob(str(ROOT / "**" / "*.jsonl"), recursive=True):
    side = "/subagents/" in path
    with open(path, errors="ignore") as f:
        for line in f:
            try: o = json.loads(line)
            except Exception: continue
            sid, ts, t = o.get("sessionId"), o.get("timestamp"), o.get("type")
            if not sid or not ts: continue
            if not side:
                if sid not in meta and o.get("cwd"): meta[sid] = (o["cwd"], o.get("gitBranch"))
                if t == "user" and not o.get("isMeta"):
                    marks[sid].append((ts, "tool" if o.get("toolUseResult") is not None else "prompt"))
                elif t == "assistant": marks[sid].append((ts, "assistant"))
            m = o.get("message")
            if t != "assistant" or not isinstance(m, dict) or "usage" not in m: continue
            model = m.get("model") or ""
            if model == "<synthetic>": continue
            u, mid = m["usage"], m.get("id") or o.get("requestId")
            its = u.get("iterations") or []
            parts = [(f"{mid}:{i}", it, it.get("model") or model) for i, it in enumerate(its)] if len(its) > 1 else [(mid, u, model)]
            for eid, uu, mdl in parts:
                cc = uu.get("cache_creation") or {}
                w1 = cc.get("ephemeral_1h_input_tokens", 0) or 0
                w5 = cc.get("ephemeral_5m_input_tokens", 0) if cc else (uu.get("cache_creation_input_tokens", 0) or 0)
                events[eid] = dict(sid=sid, ts=ts, model=mdl, side=side, fast=u.get("speed") == "fast",
                                   i=uu.get("input_tokens", 0) or 0, o=uu.get("output_tokens", 0) or 0,
                                   cr=uu.get("cache_read_input_tokens", 0) or 0, w5=w5 or 0, w1=w1)

def cost(e):
    p = price(e["model"])
    if not p: return 0.0
    c = (e["i"]*p[0] + e["o"]*p[1] + e["cr"]*p[2] + e["w5"]*p[3] + e["w1"]*p[4]) / 1e6
    return c * (2 if e["fast"] else 1)

def parse_ts(s): return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone()

projects, proj_idx = [], {}
def pidx(sid):
    cwd = (meta.get(sid) or (None, None))[0]
    root = project_root(cwd) if cwd else "(unknown)"
    if root not in proj_idx:
        proj_idx[root] = len(projects)
        projects.append({"name": os.path.basename(root.rstrip("/")) or root, "path": root.replace(str(Path.home()), "~")})
    return proj_idx[root]

models = sorted({e["model"] for e in events.values()})
midx = {m: i for i, m in enumerate(models)}

daily = collections.defaultdict(lambda: [0.0, 0, 0, 0, 0, 0, 0])  # (day,proj,model,fast)->cost,i,o,cr,w5,w1,calls
sess = {}
hourwk = [[0]*24 for _ in range(7)]
now = dt.datetime.now().astimezone()
win = []
for e in events.values():
    t = parse_ts(e["ts"]); day = t.date().isoformat(); p = pidx(e["sid"]); c = cost(e)
    tok = e["i"] + e["o"] + e["cr"] + e["w5"] + e["w1"]
    r = daily[(day, p, midx[e["model"]], int(e["fast"]))]
    r[0] += c; r[1] += e["i"]; r[2] += e["o"]; r[3] += e["cr"]; r[4] += e["w5"]; r[5] += e["w1"]; r[6] += 1
    hourwk[t.weekday()][t.hour] += tok
    s = sess.setdefault(e["sid"], dict(p=p, cost=0.0, tok=0, side=0.0, models=set(), calls=0))
    s["cost"] += c; s["tok"] += tok; s["models"].add(midx[e["model"]]); s["calls"] += 1
    if e["side"]: s["side"] += c
    win.append((t, tok, c))

sessions = []
for sid, s in sess.items():
    mk = sorted(marks.get(sid) or [])
    if not mk: continue
    ts = [parse_ts(x[0]) for x in mk]
    act = cl = 0.0
    for a, b, (_, kind) in zip(ts, ts[1:], mk[1:]):
        g = (b - a).total_seconds()
        if 0 <= g <= IDLE:
            act += g
            if kind == "assistant": cl += g
    sessions.append([sid[:8], s["p"], ts[0].isoformat(timespec="minutes"), ts[-1].isoformat(timespec="minutes"),
                     round(act), round(cl), round(s["cost"], 4), s["tok"], sorted(s["models"]), round(s["side"], 4),
                     s["calls"], (meta.get(sid) or (None, None))[1] or ""])
sessions.sort(key=lambda r: r[2], reverse=True)

# plan-limit windows (spec §6): 5h blocks floored to the hour; weekly rolling
win.sort()
block = None
for t, tok, c in win:
    if block is None or t >= block["end"]:
        st = t.replace(minute=0, second=0, microsecond=0)
        block = {"start": st, "end": st + dt.timedelta(hours=5), "tok": 0, "cost": 0.0}
    block["tok"] += tok; block["cost"] += c
five = None
if block and block["start"] <= now < block["end"]:
    five = {"start": block["start"].isoformat(), "end": block["end"].isoformat(), "tokens": block["tok"], "cost": round(block["cost"], 2)}
wk = [(t, tok, c) for t, tok, c in win if t >= now - dt.timedelta(days=7)]
weekly = {"tokens": sum(x[1] for x in wk), "cost": round(sum(x[2] for x in wk), 2),
          "oldest": wk[0][0].isoformat() if wk else None}

data = {
    "generatedAt": now.isoformat(timespec="minutes"),
    "tz": str(now.tzinfo),
    "projects": projects, "models": models,
    "daily": [[d, p, m, f, round(r[0], 4), *r[1:]] for (d, p, m, f), r in sorted(daily.items())],
    "sessions": sessions, "hourWeekday": hourwk,
    "limits": {"fiveHour": five, "weekly": weekly},
    "prices": {k: v for k, v in PRICES.items()},
}
blob = json.dumps(data, separators=(",", ":"))
tpl = (HERE / "template.html").read_text()
(HERE / "index.html").write_text(tpl.replace("/*__DATA__*/null", blob))
print(f"{len(events)} events, {len(sessions)} sessions, {len(projects)} projects, {len(data['daily'])} daily rows, {len(blob)//1024} KB")
print("total cost $%.2f" % sum(r[4] for r in data["daily"]))
for p in sorted(range(len(projects)), key=lambda p: -sum(r[4] for r in data["daily"] if r[1] == p))[:20]:
    print(f"  {projects[p]['name']:<28} ${sum(r[4] for r in data['daily'] if r[1]==p):9.2f}  {sum(s[4] for s in sessions if s[1]==p)/3600:6.1f}h")
print("limits", data["limits"])
