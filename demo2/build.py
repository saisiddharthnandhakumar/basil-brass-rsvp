#!/usr/bin/env python3
"""Generates the scene files of the second demo film from one place, so every mail window,
typing effect and dashboard camera shares the same look. Run: python3 build.py
Scene slots come from the voice lines (assets/vo/*.wav) plus visual time; see SCENES below."""
import json, subprocess, html

ROOT = __file__.rsplit("/", 1)[0]
E = json.load(open(f"{ROOT}/assets/emails.json"))  # the real delivered emails (masked), see fetch step

def dur(id):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f"{ROOT}/assets/vo/{id}.wav"]).decode())

FONTS = """
@font-face { font-family: "Instrument Sans"; src: url("assets/fonts/instrument-sans-latin.woff2") format("woff2"); font-weight: 400 700; unicode-range: U+0000-00FF, U+2000-206F, U+2212; }
@font-face { font-family: "Instrument Sans"; src: url("assets/fonts/instrument-sans-latin-ext.woff2") format("woff2"); font-weight: 400 700; unicode-range: U+0100-02FF, U+20A0-20C4; }
@font-face { font-family: "Instrument Serif"; src: url("assets/fonts/instrument-serif-latin.woff2") format("woff2"); font-weight: 400; }
"""

BASE = """
#root { position: absolute; inset: 0; background: #ffffff; font-family: "Instrument Sans", sans-serif; color: #1f1d1a; overflow: hidden; }
.field { position: absolute; inset: 0; background: #f2f1ef; }
.muted { color: #5f5a52; }
.w { display: inline-block; }
.tagline { position: absolute; left: 96px; top: 64px; font-size: 30px; color: #5f5a52; }
.tagline b { color: #1f1d1a; font-weight: 600; }
.cap { position: absolute; left: 96px; bottom: 64px; padding: 20px 30px; border-radius: 999px; background: #1f1d1a; color: #ffffff; font-size: 38px; font-weight: 500; letter-spacing: -0.01em; }
/* the mail window: neutral, not any provider's UI */
.mw { position: absolute; background: #ffffff; border-radius: 24px; box-shadow: 0 30px 80px rgba(31, 29, 26, 0.12), 0 0 0 1px #e6e4e0; overflow: hidden; }
.mw-bar { height: 76px; display: flex; align-items: center; gap: 16px; padding: 0 30px; border-bottom: 1px solid #ecebe8; font-size: 26px; font-weight: 600; }
.mw-bar .av { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-size: 20px; font-weight: 600; }
.mw-bar .who { margin-left: auto; color: #5f5a52; font-weight: 400; font-size: 22px; }
.mw-cols { display: grid; grid-template-columns: 440px 1fr; height: calc(100% - 76px); }
.mw-list { border-right: 1px solid #ecebe8; padding: 14px; display: flex; flex-direction: column; gap: 6px; }
.row { position: relative; padding: 16px 18px 16px 40px; border-radius: 16px; }
.row.sel { background: #f2f1ef; }
.row .dot { position: absolute; left: 16px; top: 26px; width: 11px; height: 11px; border-radius: 50%; background: #a07a2c; }
.row .from { display: flex; justify-content: space-between; gap: 10px; font-size: 22px; font-weight: 600; }
.row .from .t { font-weight: 400; color: #5f5a52; font-size: 19px; }
.row .subj { margin-top: 2px; font-size: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row .snip { margin-top: 2px; font-size: 18px; color: #5f5a52; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row.read .from, .row.read .subj { font-weight: 400; }
.mw-read { padding: 30px 40px; overflow: hidden; }
.m-subj { font-size: 32px; font-weight: 600; letter-spacing: -0.01em; }
.m-meta { margin-top: 8px; font-size: 21px; color: #5f5a52; }
.m-body { margin-top: 22px; font-size: 24px; line-height: 1.5; white-space: pre-wrap; }
.m-body .hl { background: #efe5cf; border-radius: 6px; padding: 0 4px; }
.composer { margin-top: 26px; border-radius: 18px; box-shadow: inset 0 0 0 2px #1f1d1a; padding: 18px 22px 74px; position: relative; }
.composer .to { font-size: 19px; color: #5f5a52; }
.composer .txt { margin-top: 8px; font-size: 30px; line-height: 1.35; min-height: 41px; }
.composer .txt span { display: none; }
.caret { display: inline-block; width: 2.5px; height: 32px; background: #1f1d1a; vertical-align: -6px; margin-left: 1px; }
.send { position: absolute; right: 18px; bottom: 16px; height: 46px; padding: 0 24px; border-radius: 999px; background: #1f1d1a; color: #fff; font-size: 21px; font-weight: 500; display: flex; align-items: center; }
.sent-tag { position: absolute; right: 18px; bottom: 22px; font-size: 21px; color: #2d5e3e; font-weight: 600; }
/* the desk: real captures of the live dashboard (1600 css px wide, shown at x1.2) */
.cam { position: absolute; left: 0; top: 0; width: 1920px; transform-origin: 0 0; }
.cam img { position: absolute; left: 0; top: 0; width: 1920px; }
.ring { position: absolute; border-radius: 26px; box-shadow: 0 0 0 4px #a07a2c; }
"""

TYPING_JS = """
function typeInto(tl, sel, text, start, cps) {
  const el = document.querySelector(sel);
  const caret = el.querySelector('.caret');
  const chars = Array.from(text);
  chars.forEach((c) => { const s = document.createElement('span'); s.textContent = c; el.insertBefore(s, caret); });
  const spans = el.querySelectorAll('span:not(.caret)');
  spans.forEach((s, i) => tl.set(s, { display: 'inline' }, start + i / cps));
  return start + chars.length / cps;
}
"""

def scene(id, body, js, css=""):
    body = body.replace('<div class="clip" data-start="0"', f'<div class="clip" id="{id}-stage" data-hold data-start="0"', 1)
    body = body.replace('<div class="mw" ', '<div class="mw" data-hold ')
    return f"""<template>
  <style>{FONTS}{BASE}{css}</style>
  <div id="root" data-composition-id="{id}" data-width="1920" data-height="1080">
{body}
  </div>
  <script>
    {TYPING_JS}
    const tl = gsap.timeline({{ paused: true }});
{js}
    window.__timelines["{id}"] = tl;
  </script>
</template>
"""

def words(text, cls="w"):
    return " ".join(f'<span class="{cls}">{html.escape(t)}</span>' for t in text.split(" "))

def mail_window(pid, x, y, w, h, owner, initial, tint, rows, read_html):
    rows_html = "\n".join(rows)
    return f"""
    <div class="mw" id="{pid}-mw" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px">
      <div class="mw-bar"><span class="av" style="background:{tint}">{initial}</span>{html.escape(owner)}’s inbox<span class="who">Inbox</span></div>
      <div class="mw-cols">
        <div class="mw-list">{rows_html}</div>
        <div class="mw-read" id="{pid}-read">{read_html}</div>
      </div>
    </div>"""

def row(rid, frm, t, subj, snip, cls=""):
    return f'<div class="row {cls}" id="{rid}"><span class="dot"></span><div class="from"><span>{html.escape(frm)}</span><span class="t">{html.escape(t)}</span></div><div class="subj">{html.escape(subj)}</div><div class="snip">{html.escape(snip)}</div></div>'

def message(mid, subj, meta, body, extra=""):
    return f'<div id="{mid}"><p class="m-subj">{html.escape(subj)}</p><p class="m-meta">{html.escape(meta)}</p><div class="m-body">{body}</div>{extra}</div>'

def composer(cid, to):
    return f'<div class="composer" id="{cid}"><p class="to">Reply to {html.escape(to)}</p><p class="txt" id="{cid}-txt"><span class="caret"></span></p><span class="send" id="{cid}-send">Send</span><span class="sent-tag" id="{cid}-sent">Sent</span></div>'

def arrive(sel, t, dy=24):
    return f'tl.fromTo("{sel}", {{ opacity: 0, y: {-dy} }}, {{ opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }}, {t});'

def fade_in(sel, t, d=0.5):
    return f'tl.fromTo("{sel}", {{ opacity: 0 }}, {{ opacity: 1, duration: {d}, ease: "power2.out" }}, {t});'

def send(cid, t):
    return f"""tl.to("#{cid}-send", {{ scale: 0.94, duration: 0.08 }}, {t});
    tl.to("#{cid}-send", {{ scale: 1, duration: 0.12 }}, {t}+0.08);
    tl.set("#{cid}-send", {{ opacity: 0 }}, {t}+0.25);
    tl.fromTo("#{cid}-sent", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.2 }}, {t}+0.25);"""

SCENES = []
def add(id, visual_min, body, js, css=""):
    SCENES.append((id, visual_min))
    open(f"{ROOT}/compositions/{id}.html", "w").write(scene(id, body, js, css))

EV = E["event"]; EVN = E["eventName"]
GSUB = f"[{EV}] RSVP: {EVN}"
SENDER = "Basil & Brass Events"

# ---------------------------------------------------------------- 1 hook
add("hook", 0, f"""
    <div class="clip" id="hk" data-start="0" data-duration="30" style="position:absolute;inset:0;background:#1f1d1a">
      <div style="position:absolute;left:150px;top:230px;width:1600px">
        <h1 id="hk-1" style="margin:0;font-family:'Instrument Serif';font-weight:400;font-size:150px;line-height:1;color:#f2f1ef;letter-spacing:-0.01em">{words("One event in three")}<br />{words("gets the wrong headcount")}</h1>
        <p id="hk-2" style="margin:56px 0 0;font-size:50px;line-height:1.2;color:#cfc9bf">{words("The caterer over-orders, and")} <span class="w" style="color:#e2c07a;font-weight:600">₹40,000–60,000</span> {words("is lost.")}</p>
      </div>
      <p id="hk-3" style="position:absolute;left:150px;top:760px;margin:0;font-size:44px;color:#f2f1ef">{words("Here’s how the Basil & Brass RSVP desk fixes it.")}</p>
      <div id="hk-rule" style="position:absolute;left:150px;top:200px;width:120px;height:4px;background:#a07a2c"></div>
    </div>""", """
    tl.fromTo(Array.from(document.querySelectorAll("#hk-1 .w")).slice(4), { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.14, stagger: 0.1 }, 1.4);
    tl.fromTo("#hk-2 .w", { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.14, stagger: 0.08 }, 3.6);
    tl.fromTo("#hk-3 .w", { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.14, stagger: 0.07 }, 7.3);
    tl.fromTo("#hk-rule", { scaleX: 0, transformOrigin: "0 50%" }, { scaleX: 1, duration: 0.7, ease: "expo.out" }, 0.2);""")

# ---------------------------------------------------------------- 2 upload (new home capture: dropzone film x329-1143 y391-748, button centre 1058,800)
add("upload", 0, """
    <div class="clip" data-start="0" data-duration="30" style="position:absolute;inset:0;background:#fff">
      <div class="cam" id="up-cam" style="height:1200px">
        <img src="assets/screens/home.png" alt="Basil and Brass RSVP desk home page" style="height:1200px" />
        <div id="up-ready" style="position:absolute;left:331px;top:393px;width:810px;height:353px;border-radius:13px;background:#fff;box-shadow:inset 0 0 0 2.5px #2d5e3e;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
          <div style="font-family:'Instrument Serif';font-size:34px">Ready to send</div>
          <div style="margin-top:6px;font-size:19px;color:#5f5a52">Check it is the right event, then start the run.</div>
          <div style="margin-top:16px;padding:8px 16px;border-radius:999px;background:#f2f1ef;font-size:18px;font-weight:500">client-appreciation-dinner.xlsx <span style="color:#5f5a52;font-weight:400">7.4 KB</span></div>
        </div>
        <div id="up-btn" style="position:absolute;left:972px;top:772px;width:173px;height:56px;border-radius:999px;background:#1f1d1a;color:#fff;font-size:19px;font-weight:500;display:flex;align-items:center;justify-content:center">Start RSVP run</div>
      </div>
      <div id="up-file" style="position:absolute;left:0;top:0;display:flex;align-items:center;gap:14px;padding:16px 24px;border-radius:999px;background:#fff;box-shadow:0 24px 48px rgba(31,29,26,.16),0 0 0 1px #e6e4e0;font-size:26px;font-weight:600">
        <span style="width:14px;height:14px;border-radius:50%;background:#2d5e3e"></span>client-appreciation-dinner.xlsx
      </div>
      <svg id="up-cur" viewBox="0 0 64 64" style="position:absolute;left:0;top:0;width:60px;height:60px"><path d="M10 6v46l12-11 8 18 8-3.5-8-17.5h16z" fill="#fff" stroke="#1f1d1a" stroke-width="2.4" stroke-linejoin="round"/></svg>
    </div>""", """
    gsap.set(["#up-ready", "#up-btn"], { opacity: 0 });
    tl.fromTo("#up-cam", { scale: 1.03 }, { scale: 1, duration: 0.9, ease: "expo.out" }, 0);
    tl.fromTo("#up-cur", { x: 2000, y: 820 }, { x: 760, y: 560, duration: 1.4, ease: "power3.out" }, 0.8);
    tl.fromTo("#up-file", { x: 1900, y: 720 }, { x: 560, y: 470, duration: 1.4, ease: "power3.out" }, 0.8);
    tl.to("#up-file", { opacity: 0, scale: 0.9, duration: 0.3, ease: "power3.in" }, 2.4);
    tl.to(["#up-ready", "#up-btn"], { opacity: 1, duration: 0.25 }, 2.5);
    tl.to("#up-cam", { scale: 1.5, x: 960 - 1.5 * 900, y: 540 - 1.5 * 640, duration: 1.2, ease: "power2.inOut" }, 3.2);
    tl.to("#up-cur", { x: 1240, y: 760, duration: 1.2, ease: "power2.inOut" }, 3.2);
    tl.to("#up-cur", { x: 960 + 1.5 * (1058 - 900) - 8, y: 540 + 1.5 * (800 - 640) - 6, duration: 0.8, ease: "power2.inOut" }, 5.6);
    tl.to("#up-btn", { scale: 0.94, duration: 0.08 }, 6.6);
    tl.to("#up-btn", { scale: 1, duration: 0.12 }, 6.68);""")

# ---------------------------------------------------------------- 3 invite arrives in Neha's inbox
inv = E["invite"]
add("invite", 0, mail_window("iv", 160, 110, 1600, 860, "Neha", "N", "#e3ecf7",
      [row("iv-r1", SENDER, inv["time"], inv["subject"], "Hi Neha, You're invited to " + EVN)],
      message("iv-m", inv["subject"], f"{SENDER} to Neha · {inv['time']}", html.escape(inv["body"]).replace("1. Are you coming?", '<span class="hl" id="iv-q1">1. Are you coming?</span>').replace("2. Are you bringing anyone? If so, how many people?", '<span class="hl" id="iv-q2">2. Are you bringing anyone? If so, how many people?</span>').replace("3. Any dietary requirements, for you or anyone you bring?", '<span class="hl" id="iv-q3">3. Any dietary requirements, for you or anyone you bring?</span>'))),
    """
    tl.fromTo("#iv-mw", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out" }, 0);
    """ + arrive("#iv-r1", 1.0) + """
    tl.set("#iv-r1", { attr: { class: "row sel" } }, 2.4);
    """ + fade_in("#iv-m", 2.4) + """
    tl.fromTo(["#iv-q1", "#iv-q2", "#iv-q3"], { backgroundColor: "rgba(239,229,207,0)" }, { backgroundColor: "rgba(239,229,207,1)", duration: 0.3, stagger: 1.2 }, 4.8);""",
    ".mw-read .m-body { font-size: 23px; }")

# ---------------------------------------------------------------- 4 Neha types and sends
NEHA = E["replies"]["G001"]
add("neha", 0, mail_window("nh", 160, 110, 1600, 860, "Neha", "N", "#e3ecf7",
      [row("nh-r1", SENDER, inv["time"], inv["subject"], "Hi Neha, You're invited to " + EVN, "sel read")],
      message("nh-m", inv["subject"], f"{SENDER} to Neha · {inv['time']}", "Hi Neha,\n\nYou're invited to " + html.escape(EVN) + ". Could you reply to this email and let us know …", composer("nh-c", SENDER))),
    """
    """ + fade_in("#nh-c", 0.2, 0.4) + """
    gsap.set("#nh-c-sent", { opacity: 0 });
    let e = typeInto(tl, "#nh-c-txt", """ + json.dumps(NEHA) + """, 0.7, 20);
    """ + send("nh-c", "e + 0.5") + """
    tl.to("#nh-mw", { scale: 0.6, x: 520, y: -300, opacity: 0, duration: 0.55, ease: "power3.in" }, e + 1.4);""")

# ---------------------------------------------------------------- desk scenes helper
def desk(id, shots, moves, ring=None, cap=None):
    imgs = "\n".join(f'<img id="{id}-i{i}" src="assets/screens/{s}-full.png" alt="Live RSVP dashboard" style="height:2760px" />' for i, s in enumerate(shots))
    ring_html = f'<div class="ring" id="{id}-ring" style="left:{ring[0]}px;top:{ring[1]}px;width:{ring[2]}px;height:{ring[3]}px"></div>' if ring else ""
    cap_html = f'<div class="cap" id="{id}-cap">{html.escape(cap)}</div>' if cap else ""
    body = f"""
    <div class="clip" data-start="0" data-duration="30" style="position:absolute;inset:0;background:#fff">
      <div class="cam" id="{id}-cam" style="height:2760px">{imgs}{ring_html}</div>{cap_html}
    </div>"""
    js = [f'gsap.set("#{id}-i{i}", {{ opacity: 0 }});' for i in range(1, len(shots))]
    js += moves
    return body, "\n    ".join(js)

def cam(id, s, cx, cy, t, d=1.1):
    return f'tl.to("#{id}-cam", {{ scale: {s}, x: {960 - s * cx:.1f}, y: {540 - s * cy:.1f}, duration: {d}, ease: "power2.inOut" }}, {t});'

def cam_set(id, s, cx, cy):
    return f'tl.set("#{id}-cam", {{ scale: {s}, x: {960 - s * cx:.1f}, y: {540 - s * cy:.1f} }}, 0);'

def swap(id, i, t):
    return f'tl.to("#{id}-i{i}", {{ opacity: 1, duration: 0.5, ease: "power2.inOut" }}, {t});'

# film coordinates on the full captures (css x1.2): seats panel centre ~ (737, 590), needs-you centre ~ (960, 1015),
# window panel centre ~ (1406, 590), guest table top ~ 1152; the page is centred, header at the top.
G = E["geom"]

# ---------------------------------------------------------------- 5 desk: Neha's reply lands
b, j = desk("d1", ["s1-invited", "s2-neha"], [
    cam_set("d1", 1.0, 960, 540),
    cam("d1", 1.55, *G["seats"], 0.6),
    swap("d1", 1, 2.0),
    f'tl.fromTo("#d1-ring", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.3 }}, 2.4);',
    f'tl.to("#d1-ring", {{ opacity: 0, duration: 0.2 }}, 5.2);',
    cam("d1", 1.4, *G["row_G001"], 5.3),
], ring=G["ring_seats"], cap="Neha: 2 seats, Vegetarian ×2")
add("desk1", 0, b, j)

# ---------------------------------------------------------------- 6 Rohan and Priya reply at once, then the desk
RO, PR = E["replies"]["G004"], E["replies"]["G003"]
add("burst", 0, f"""
    <div class="field"></div>
    {mail_window("ro", 90, 330, 850, 380, "Rohan", "R", "#f7e6d8", [row("ro-r1", SENDER, inv["time"], inv["subject"], "Hi Rohan,", "sel read")], composer("ro-c", SENDER))}
    {mail_window("pr", 980, 330, 850, 380, "Priya", "P", "#efe3f4", [row("pr-r1", SENDER, inv["time"], inv["subject"], "Hi Priya,", "sel read")], composer("pr-c", SENDER))}
    <img class="clip" id="bu-desk" data-start="0" data-duration="30" src="assets/screens/s3-rohan-priya-full.png" alt="Dashboard after Rohan and Priya replied" style="position:absolute;left:0;top:0;width:1920px;height:2760px;transform-origin:0 0" />
    """, """
    tl.fromTo(["#ro-mw", "#pr-mw"], { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out", stagger: 0.12 }, 0);
    gsap.set(["#ro-c-sent", "#pr-c-sent"], { opacity: 0 });
    let a = typeInto(tl, "#ro-c-txt", """ + json.dumps(RO) + """, 0.7, 22);
    let b = typeInto(tl, "#pr-c-txt", """ + json.dumps(PR) + """, 1.0, 22);
    """ + send("ro-c", "a + 0.3") + "\n    " + send("pr-c", "b + 0.3") + """
    tl.fromTo("#bu-desk", { opacity: 0, scale: 1.5, x: 960 - 1.5 * """ + str(G["seats"][0]) + """, y: 540 - 1.5 * """ + str(G["seats"][1]) + """ }, { opacity: 1, duration: 0.5, ease: "power2.out" }, Math.max(a, b) + 1.2);""",
    ".mw-cols { grid-template-columns: 1fr; } .mw-list { display: none; } .composer .txt { font-size: 30px; }")

# ---------------------------------------------------------------- 7 Arjun: maybe, one clarification, then yes
AR1, AR2 = E["replies"]["G002a"], E["replies"]["G002b"]
cl = E["clarify"]
add("arjun", 0, mail_window("ar", 160, 110, 1600, 860, "Arjun", "A", "#dff1ea",
      [row("ar-r2", SENDER, cl["time"], cl["subject"], "Hi Arjun, Thanks for your reply."), row("ar-r1", SENDER, inv["time"], inv["subject"], "Hi Arjun, You're invited to " + EVN, "sel read")],
      composer("ar-c1", SENDER) + f'<div id="ar-cl" style="margin-top:22px">{message("ar-clm", cl["subject"], SENDER + " to Arjun · " + cl["time"], html.escape(cl["body"]))}</div>' + composer("ar-c2", SENDER)),
    """
    tl.fromTo("#ar-mw", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, 0);
    gsap.set(["#ar-c1-sent", "#ar-c2-sent", "#ar-r2", "#ar-cl", "#ar-c2"], { opacity: 0 });
    let a = typeInto(tl, "#ar-c1-txt", """ + json.dumps(AR1) + """, 0.6, 22);
    """ + send("ar-c1", "a + 0.2") + """
    tl.to("#ar-c1", { opacity: 0, duration: 0.3 }, a + 1.0);
    tl.set("#ar-c1", { display: "none" }, a + 1.3);
    """ + arrive("#ar-r2", "a + 1.3") + """
    tl.set("#ar-r2", { attr: { class: "row sel" } }, "a + 2.0");
    tl.set("#ar-r1", { attr: { class: "row read" } }, "a + 2.0");
    """ + fade_in("#ar-cl", "a + 2.0") + """
    """ + fade_in("#ar-c2", "a + 3.6", 0.3) + """
    let c = typeInto(tl, "#ar-c2-txt", """ + json.dumps(AR2) + """, a + 3.9, 22);
    """ + send("ar-c2", "c + 0.3"),
    "#ar-clm .m-body { font-size: 21px; } #ar-clm .m-subj { font-size: 26px; } .composer { padding-bottom: 66px; }")

# ---------------------------------------------------------------- 8 desk: who needs the host
b, j = desk("d2", ["s4-arjun-maybe", "s5-arjun-yes"], [
    cam_set("d2", 1.0, 960, 700),
    cam("d2", 1.5, *G["needs"], 0.3, 1.0),
    swap("d2", 1, 4.6),
], cap="Needs you: who the host may act on")
add("desk2", 0, b, j)

# ---------------------------------------------------------------- 9 Ananya stays silent; Vikram says stop
r1, r2 = E["reminder1"], E["reminder2"]
VK = E["replies"]["G006"]
add("silent", 0, f"""
    <div class="field"></div>
    {mail_window("an", 90, 150, 1000, 760, "Ananya", "A", "#f9e2e2", [row("an-r3", SENDER, r2["time"], r2["subject"], "Hi Ananya, One last reminder"), row("an-r2", SENDER, r1["time"], r1["subject"], "Hi Ananya, A quick reminder"), row("an-r1", SENDER, inv["time"], inv["subject"], "Hi Ananya, You're invited to " + EVN)], message("an-m", r2["subject"], SENDER + " to Ananya · " + r2["time"], html.escape(r2["body"])))}
    {mail_window("vk", 1130, 150, 700, 760, "Vikram", "V", "#f4efd6", [row("vk-r1", SENDER, inv["time"], inv["subject"], "Hi Vikram,", "sel read")], composer("vk-c", SENDER))}
    """, """
    tl.fromTo(["#an-mw", "#vk-mw"], { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out", stagger: 0.12 }, 0);
    gsap.set(["#an-r2", "#an-r3", "#an-m", "#vk-c-sent"], { opacity: 0 });
    """ + arrive("#an-r2", 1.6) + "\n    " + arrive("#an-r3", 3.6) + """
    tl.set("#an-r3", { attr: { class: "row sel" } }, 4.6);
    """ + fade_in("#an-m", 4.6) + """
    let v = typeInto(tl, "#vk-c-txt", """ + json.dumps(VK) + """, 6.4, 20);
    """ + send("vk-c", "v + 0.3"),
    "#vk-mw .mw-cols { grid-template-columns: 1fr; } #vk-mw .mw-list { display: none; } #an-mw .mw-cols { grid-template-columns: 380px 1fr; } #an-m .m-body { font-size: 20px; } #an-m .m-subj { font-size: 26px; }")

# ---------------------------------------------------------------- 10 the window closes
b, j = desk("d3", ["s6-reminders", "s7-closed"], [
    cam_set("d3", 1.35, *G["window"]),
    swap("d3", 1, 2.4),
    cam("d3", 1.0, 960, 1200, 3.6, 1.3),
], cap="Seats are final: VIPs first, then reply order")
add("close", 0, b, j)

# ---------------------------------------------------------------- 11 the host's inbox
esc, fin = E["escalation"], E["final"]
add("host", 0, mail_window("hs", 120, 80, 1680, 920, "The host", "H", "#e6e4e0",
      [row("hs-r2", "Basil & Brass RSVP desk", fin["time"], fin["subject"], "G001 | ATTENDING | 2"), row("hs-r1", "Basil & Brass RSVP desk", esc["time"], esc["subject"], "VIP guest has not replied: G005")],
      message("hs-esc", esc["subject"], "RSVP desk to the host · " + esc["time"], html.escape(esc["body"])) + message("hs-fin", fin["subject"], "RSVP desk to the host · " + fin["time"], "<span id='hs-rep'>" + html.escape(fin["report"]) + "</span>")),
    """
    tl.fromTo("#hs-mw", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, 0);
    gsap.set(["#hs-r1", "#hs-r2", "#hs-esc", "#hs-fin"], { opacity: 0 });
    """ + arrive("#hs-r1", 0.9) + """
    tl.set("#hs-r1", { attr: { class: "row sel" } }, 1.8);
    """ + fade_in("#hs-esc", 1.8) + "\n    " + arrive("#hs-r2", 4.2) + """
    tl.set("#hs-r1", { attr: { class: "row read" } }, 5.2);
    tl.set("#hs-r2", { attr: { class: "row sel" } }, 5.2);
    tl.to("#hs-esc", { opacity: 0, duration: 0.2 }, 5.2);
    """ + fade_in("#hs-fin", 5.3),
    "#hs-mw .mw-read { position: relative; } #hs-esc, #hs-fin { position: absolute; left: 40px; right: 40px; top: 30px; } #hs-fin .m-body { font-size: 25px; line-height: 1.45; } #hs-esc .m-subj span, .m-subj { }")

# ---------------------------------------------------------------- 12 end card
add("endcard", 0, """
    <div class="clip" data-start="0" data-duration="30" style="position:absolute;inset:0;background:#1f1d1a">
      <div style="position:absolute;left:0;top:330px;width:1920px;display:flex;align-items:center;justify-content:center;gap:48px">
        <svg id="ec-mark" viewBox="0 0 32 32" style="width:190px;height:190px"><circle id="ec-ring" cx="16" cy="16" r="14.5" fill="none" stroke="#a07a2c" stroke-width="1.4" stroke-dasharray="92" stroke-dashoffset="92" transform="rotate(-90 16 16)"/><path id="ec-leaf" d="M9.5 21.5c0-7.2 5.1-12.1 13-12.5-0.3 7.9-5.3 13-12.5 13" fill="#7fa98a"/><path d="M9.5 21.5 18.5 13" stroke="#1f1d1a" stroke-width="1.2" stroke-linecap="round"/></svg>
        <div id="ec-words"><div style="font-family:'Instrument Serif';font-size:120px;line-height:1;color:#f2f1ef">Basil &amp; Brass</div><div style="margin-top:14px;font-size:42px;color:#cfc9bf">RSVP desk · one headcount the caterer can trust</div></div>
      </div>
      <div id="ec-url" style="position:absolute;left:0;top:690px;width:1920px;text-align:center"><span style="display:inline-block;padding:18px 34px;border-radius:999px;background:#f2f1ef;color:#1f1d1a;font-size:42px;font-weight:600">basil-brass-rsvp-flax.vercel.app</span></div>
    </div>""", """
    tl.fromTo("#ec-ring", { attr: { "stroke-dashoffset": 92 } }, { attr: { "stroke-dashoffset": 0 }, duration: 0.9, ease: "power2.inOut" }, 0.2);
    tl.fromTo("#ec-leaf", { scale: 0, transformOrigin: "9.5px 21.5px" }, { scale: 1, duration: 0.7, ease: "back.out(1.4)" }, 0.6);
    tl.fromTo("#ec-words", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.7, ease: "power3.out" }, 1.0);
    tl.fromTo("#ec-url", { opacity: 0 }, { opacity: 1, duration: 0.3 }, 2.6);""")

# ---------------------------------------------------------------- root: slots from the voice, plus visual time
MIN = {"hook": 0, "upload": 8.0, "invite": 9.5, "neha": 8.0, "desk1": 8.5, "burst": 11.0, "arjun": 11.5, "desk2": 9.5, "silent": 10.5, "close": 7.5, "host": 13.6, "endcard": 5.5}
VO = {"endcard": "end", "invite": "invite", "desk1": "desk1", "desk2": "desk2", "burst": "burst", "silent": "silent"}
t = 0.0
hosts, audios = [], []
for sid, _ in SCENES:
    v = VO.get(sid, sid)
    d = max(dur(v) + 1.0, MIN[sid])
    hosts.append(f'      <div id="{sid}" data-composition-id="{sid}" data-composition-src="compositions/{sid}.html" data-start="{t:.2f}" data-duration="{d:.2f}" data-track-index="0" data-track-kind="graphics" data-width="1920" data-height="1080"></div>')
    audios.append(f'      <audio id="vo-{v}" class="clip" src="assets/vo/{v}.wav" data-start="{t + 0.35:.2f}" data-duration="{dur(v):.2f}" data-track-index="1" data-volume="0.84"></audio>')
    # every scene's internal clip lasts as long as its slot
    p = f"{ROOT}/compositions/{sid}.html"
    s = open(p).read().replace('data-duration="30"', f'data-duration="{d:.2f}"')
    open(p, "w").write(s)
    t += d

index = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #ffffff; }}
      #root {{ position: relative; width: 100%; height: 100%; background: #ffffff; }}
    </style>
  </head>
  <body>
    <!-- Basil & Brass RSVP desk, demo 2: a real event (EV-02) run live on production, the real delivered emails, real dashboard captures. Generated by build.py. -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="{t:.2f}" data-width="1920" data-height="1080">
{chr(10).join(hosts)}
{chr(10).join(audios)}
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
"""
open(f"{ROOT}/index.html", "w").write(index)
print("built", len(SCENES), "scenes,", round(t, 1), "s")
