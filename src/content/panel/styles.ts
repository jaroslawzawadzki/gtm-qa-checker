// Styles live inside the shadow root, so they neither leak into nor inherit from GTM's CSS.
// Palette and typeface follow smarketer.group (primary #340254, primary-light #ae93d6,
// gradient #6E6EAA → #3C0A6D, light blue #46b5fc, dark blue #253269, Inter).
export const styles = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; }

.root {
  --primary: #340254;
  --primary-hover: #4a0d75;
  --primary-light: #ae93d6;
  --primary-soft: #f3eefa;
  --primary-softer: #faf7fd;
  --gradient: linear-gradient(135deg, #3c0a6d 0%, #6e6eaa 100%);
  --accent: #46b5fc;
  --accent-soft: #e6f5ff;
  --navy: #253269;
  --gold: #c29400;

  --bg: #ffffff;
  --bg-soft: #f9fafb;
  --bg-muted: #f3f4f6;
  --border: #e5e7eb;
  --border-strong: #d1d5db;
  --text: #111827;
  --text-2: #374151;
  --muted: #6b7280;

  --ok: #047857;      --ok-soft: #ecfdf5;      --ok-line: #10b981;
  --warn: #b45309;    --warn-soft: #fffbeb;    --warn-line: #f59e0b;
  --crit: #b91c1c;    --crit-soft: #fef2f2;    --crit-line: #ef4444;
  --info: #1d4ed8;    --info-soft: #eff6ff;    --info-line: #46b5fc;

  --radius: 10px;
  --radius-sm: 6px;
  --shadow-sm: 0 1px 2px rgba(17, 24, 39, .06);
  --shadow: 0 4px 14px rgba(52, 2, 84, .10);

  font: 13px/1.5 'GtmQaInter', Inter, 'Segoe UI', system-ui, -apple-system, Arial, sans-serif;
  font-feature-settings: 'cv11', 'ss01';
  color: var(--text);
  -webkit-font-smoothing: antialiased;
}

/* --- launcher & panel shell --------------------------------------------------- */

.launcher {
  position: fixed; right: 22px; bottom: 22px; z-index: 2147483647;
  display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 18px 0 14px;
  border-radius: 999px; border: 1px solid rgba(255, 255, 255, .18); cursor: pointer;
  background: var(--gradient); color: #fff; font: 700 15px/1 'GtmQaInter', Inter, system-ui, sans-serif; letter-spacing: .05em;
  box-shadow: 0 8px 22px rgba(52, 2, 84, .38);
  transition: transform .15s ease, box-shadow .15s ease;
}
.launcher .brand-mark { width: 17px; height: 22px; display: block; }
.launcher .brand-mark svg { width: 100%; height: 100%; display: block; }
.launcher-dot {
  position: absolute; top: -3px; right: -3px; width: 14px; height: 14px; border-radius: 50%;
  background: #ef4444; border: 2px solid #fff;
}
.launcher-dot[hidden] { display: none; }

.link-btn {
  border: none; background: none; padding: 0; cursor: pointer; font: inherit; font-size: 12px; font-weight: 500;
  color: var(--primary); text-decoration: underline; text-underline-offset: 2px;
}
.link-btn:hover { color: var(--primary-hover); }
.link-btn:disabled { opacity: .45; cursor: default; }

.filter-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 12px 0 4px;
  padding: 8px 12px; background: var(--primary-softer); border: 1px solid var(--primary-soft); border-radius: var(--radius-sm); font-size: 12px;
}

/* reminder bubble above the launcher */
.launcher-hint {
  position: fixed; right: 22px; bottom: 82px; z-index: 2147483647; max-width: 300px;
  display: flex; align-items: center; gap: 10px; padding: 10px 10px 10px 14px;
  background: var(--bg); color: var(--text); border: 1px solid var(--primary-soft); border-radius: 14px;
  box-shadow: 0 10px 30px rgba(52, 2, 84, .22); font-size: 12.5px; line-height: 1.4;
  animation: gtmqa-hint-in .25s ease-out;
}
.launcher-hint[hidden] { display: none; }
.launcher-hint::after {
  content: ''; position: absolute; right: 34px; bottom: -7px; width: 12px; height: 12px;
  background: var(--bg); border-right: 1px solid var(--primary-soft); border-bottom: 1px solid var(--primary-soft);
  transform: rotate(45deg);
}
.launcher-hint .hint-text { flex: 1; }
.launcher-hint .hint-close {
  border: none; background: transparent; color: var(--muted); cursor: pointer; font-size: 16px; line-height: 1;
  padding: 2px 4px; border-radius: 6px;
}
.launcher-hint .hint-close:hover { background: var(--bg-muted); color: var(--text); }
@keyframes gtmqa-hint-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.launcher:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(52, 2, 84, .4); }

.panel {
  position: fixed; top: 0; right: 0; z-index: 2147483647;
  width: 372px; max-width: 100vw; height: 100vh;
  display: flex; flex-direction: column;
  background: var(--bg-soft); border-left: 1px solid var(--border);
  box-shadow: -8px 0 30px rgba(17, 24, 39, .14);
  container: gtmqa-panel / inline-size;
}
.panel[hidden] { display: none; }
/* Width grip (breite.ts): an 8 px strip over the left edge, a short handle line on hover, focus and while dragging. */
.breite-griff { position: absolute; top: 0; bottom: 0; left: -4px; width: 8px; z-index: 2; cursor: ew-resize; touch-action: none; }
.breite-griff::after {
  content: ''; position: absolute; left: 3px; top: 50%; width: 2px; height: 40px; margin-top: -20px; border-radius: 2px;
  background: var(--primary); opacity: 0; transition: opacity .15s;
}
.breite-griff:hover::after, .breite-griff:focus-visible::after, .breite-griff.zieht::after { opacity: 1; }
.breite-griff:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; border-radius: 4px; }

header {
  padding: 10px 12px; display: flex; align-items: center; gap: 8px;
  background: var(--gradient); color: #fff;
}
header .brand-mark { width: 20px; height: 26px; flex: none; display: block; }
header .brand-mark svg { width: 100%; height: 100%; display: block; }
header .title { font-size: 14px; font-weight: 700; letter-spacing: -.01em; }
header .ctx { color: rgba(255, 255, 255, .78); font-size: 12px; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
header .grow { flex: 1; min-width: 0; }
.icon-btn {
  border: none; background: transparent; cursor: pointer; font-size: 20px; line-height: 1;
  color: rgba(255, 255, 255, .92); padding: 4px 8px; border-radius: var(--radius-sm);
}
.icon-btn:hover { background: rgba(255, 255, 255, .16); color: #fff; }

.lang-switch { display: flex; gap: 2px; padding: 2px; background: rgba(255, 255, 255, .14); border-radius: 999px; }
.lang-switch button {
  border: none; background: transparent; color: rgba(255, 255, 255, .92); cursor: pointer;
  font-family: inherit; font-size: 11px; font-weight: 600; line-height: 1; padding: 7px 9px; border-radius: 999px;
}
.lang-switch button:hover { background: rgba(255, 255, 255, .14); color: #fff; }
.lang-switch button.active { background: #fff; color: var(--primary); }

nav {
  display: flex; gap: 2px; padding: 0 8px; background: var(--bg);
  border-bottom: 1px solid var(--border); overflow-x: auto;
}
nav button {
  flex: 1; padding: 9px 8px 7px; border: none; background: none; cursor: pointer;
  font: inherit; font-weight: 500; color: var(--muted); border-bottom: 2px solid transparent; white-space: nowrap;
  transition: color .12s ease, border-color .12s ease;
}
nav button:hover { color: var(--primary); }
nav button[aria-selected="true"] { color: var(--primary); border-bottom-color: var(--primary); font-weight: 600; }

main { flex: 1; overflow-y: auto; padding: 10px; }
main section {
  background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 12px; box-shadow: var(--shadow-sm);
}
section + section { margin-top: 10px; }
main section.plain { background: transparent; border: none; box-shadow: none; padding: 0; }
main section section { border: none; box-shadow: none; padding: 0; background: transparent; margin-top: 12px; }
h3 {
  font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em;
  color: var(--primary); margin: 0 0 10px;
}
p { margin: 0 0 8px; }
.muted { color: var(--muted); }
.small { font-size: 12px; }
strong { font-weight: 600; }

/* --- key/value, tables, lists ------------------------------------------------ */

.kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; }
.kv dt { color: var(--muted); }
.kv dd { margin: 0; font-family: ui-monospace, 'Cascadia Code', Consolas, monospace; font-size: 12px; color: var(--text-2); }

table { width: 100%; border-collapse: separate; border-spacing: 0; }
th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
th {
  font-weight: 600; color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: .05em;
  background: var(--bg-soft);
}
th:first-child { border-top-left-radius: var(--radius-sm); }
th:last-child { border-top-right-radius: var(--radius-sm); }
tbody tr:last-child td { border-bottom: none; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
tr.clickable { cursor: pointer; }
tr.clickable:hover td { background: var(--primary-softer); }
tr.selected td { background: var(--primary-soft); }

.list { list-style: none; margin: 0; padding: 0; }
.list li { padding: 7px 0; border-bottom: 1px solid var(--bg-muted); display: flex; gap: 8px; justify-content: space-between; align-items: center; }
.list li:last-child { border-bottom: none; }
.list li .name { overflow-wrap: anywhere; }
.list li .type { color: var(--muted); font-size: 12px; white-space: nowrap; }

details { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 8px 12px; background: var(--bg); }
details + details { margin-top: 8px; }
summary { cursor: pointer; font-weight: 600; list-style-position: outside; }
summary::marker { color: var(--primary-light); }
details[open] > summary { margin-bottom: 6px; }

/* --- controls ------------------------------------------------------------------ */

.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.row.spread { justify-content: space-between; }
.row.spread h3 { margin: 0; }

button.btn {
  font: inherit; font-weight: 600; padding: 7px 14px; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--border-strong); background: var(--bg); color: var(--primary);
  transition: background .12s ease, border-color .12s ease, box-shadow .12s ease;
}
button.btn:hover { background: var(--primary-softer); border-color: var(--primary-light); }
button.btn.primary { background: var(--primary); border-color: var(--primary); color: #fff; box-shadow: 0 2px 6px rgba(52, 2, 84, .25); }
button.btn.primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
button.btn:disabled { opacity: .45; cursor: default; box-shadow: none; }
button.btn.small { padding: 3px 10px; font-size: 12px; }
/* focus: primary ring on light surfaces, white ring on the gradient (header, launcher) */
button.btn:focus-visible, nav button:focus-visible {
  outline: 2px solid var(--primary); outline-offset: 2px;
}
.lang-switch button:focus-visible, .icon-btn:focus-visible, .launcher:focus-visible {
  outline: 2px solid #fff; outline-offset: 2px;
}
.launcher:focus-visible { box-shadow: 0 0 0 5px var(--primary); }

label { display: block; font-weight: 600; font-size: 12px; color: var(--text-2); margin: 12px 0 5px; }
label.inline { display: flex; gap: 8px; align-items: center; font-weight: 400; font-size: 13px; color: var(--text); }
input[type=text], input[type=password], input[type=url], select, textarea {
  width: 100%; font: inherit; padding: 8px 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
  background: var(--bg); color: var(--text); transition: border-color .12s ease, box-shadow .12s ease;
}
input:focus, select:focus, textarea:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 3px rgba(52, 2, 84, .4); }
input[type=checkbox] { accent-color: var(--primary); width: 15px; height: 15px; }
input[type=checkbox]:focus { box-shadow: none; }
input[type=checkbox]:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
textarea { min-height: 60px; resize: vertical; font-family: ui-monospace, 'Cascadia Code', Consolas, monospace; font-size: 12px; }
.status { font-size: 12px; margin-top: 10px; min-height: 1em; color: var(--muted); }
.status:empty { margin-top: 0; min-height: 0; }
.status.ok { color: var(--ok); }
.status.err { color: var(--crit); }

.badge {
  display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; line-height: 1.6;
  background: var(--bg-muted); color: var(--muted); white-space: nowrap;
}
.badge.ok { background: var(--ok-soft); color: var(--ok); }
.badge.warn { background: var(--warn-soft); color: var(--warn); }
.badge.crit { background: var(--crit-soft); color: var(--crit); }
.badge + .badge { margin-left: 4px; }

.empty { padding: 28px 10px; text-align: center; color: var(--muted); }

/* --- data tab -------------------------------------------------------------------- */

.list li.entity { display: block; padding: 0; }
details.plain { border: none; padding: 6px 0; background: transparent; }
details.plain summary { font-weight: 400; display: flex; gap: 6px; align-items: baseline; }
details.plain summary .type { margin-left: auto; }

/* --- debug tab -------------------------------------------------------------------- */

.capture { padding: 8px 0; border-bottom: 1px solid var(--bg-muted); font-size: 12px; }
.capture .url { font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; color: var(--text-2); }
.capture .meta { color: var(--muted); display: flex; gap: 8px; flex-wrap: wrap; margin-top: 3px; }

/* --- diff tab ---------------------------------------------------------------------- */

/* No severity stripe here: the status badge in the summary already says added / changed / deleted in words. */
details.diff-entity { padding: 8px 12px; }
details.diff-entity summary { font-weight: 500; display: flex; gap: 8px; align-items: baseline; }
details.diff-entity summary .name { overflow-wrap: anywhere; }
details.diff-entity summary .type { margin-left: auto; color: var(--muted); font-size: 12px; white-space: nowrap; font-weight: 400; }
table.fields { margin-top: 8px; table-layout: fixed; }
table.fields th:first-child, table.fields td:first-child { width: 28%; overflow-wrap: anywhere; font-size: 12px; }
pre.val {
  margin: 0; padding: 5px 8px; border-radius: var(--radius-sm); max-height: 180px; overflow: auto;
  font: 11px/1.45 ui-monospace, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere;
}
pre.val.before { background: var(--crit-soft); color: #7f1d1d; }
pre.val.after { background: var(--ok-soft); color: #064e3b; }

/* --- QA tab ------------------------------------------------------------------------ */

.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 4px; }
.tile {
  display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; margin: 0;
  border-radius: var(--radius); border: 1px solid var(--border); background: var(--bg);
  cursor: pointer; user-select: none; transition: opacity .12s ease, transform .12s ease;
}
.tile:hover { transform: translateY(-1px); }
.tile input { position: absolute; opacity: 0; pointer-events: none; }
.tile .count { font-size: 22px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.tile .label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; }
.tile.critical { background: var(--crit-soft); border-color: #fecaca; color: var(--crit); }
.tile.warning { background: var(--warn-soft); border-color: #fde68a; color: var(--warn); }
.tile.info { background: var(--info-soft); border-color: #bfdbfe; color: var(--info); }
.tile.off { background: var(--bg); border-style: dashed; border-color: var(--border-strong); color: var(--muted); }

/* The full list names the severity in its badge; the left accent stays on the short list only (mockup 2026-12-11). */
details.finding {
  border-radius: var(--radius-sm); padding: 10px 12px;
  box-shadow: var(--shadow-sm);
}
details.finding + details.finding { margin-top: 8px; }
details.finding summary { font-weight: 500; display: flex; gap: 8px; align-items: baseline; }
details.finding p { margin: 6px 0; color: var(--text-2); }
details.finding > button.btn.small { margin-top: 6px; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0; }
.chip { font-size: 11px; padding: 2px 9px; border-radius: 999px; background: var(--primary-soft); color: var(--primary); font-weight: 500; }
.fixes { margin: 8px 0; padding: 10px 12px; background: var(--bg-soft); border: 1px solid var(--bg-muted); border-radius: var(--radius-sm); max-height: 340px; overflow: auto; }
.fixes-title { font-weight: 600; color: var(--primary); }
.fix { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; align-items: center; padding: 7px 0; border-top: 1px solid var(--bg-muted); }
.fix:first-of-type { border-top: 0; }
.fix-names { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
.fix-old { color: var(--text-2); text-decoration: line-through; text-decoration-color: #ef4444; }
.fix-arrow { color: var(--text-2); }
.fix-new { font: 600 12px/1.4 ui-monospace, Consolas, monospace; color: #15803d; background: #dcfce7; padding: 1px 6px; border-radius: 4px; }
.fix-reason { grid-column: 1 / -1; font-size: 11px; color: var(--text-2); }
.stellen { margin: 6px 0; padding: 7px 10px; background: var(--bg-soft); border: 1px solid var(--bg-muted); border-radius: var(--radius-sm); max-height: 260px; overflow: auto; }
.stelle { padding: 3px 0; overflow-wrap: anywhere; font-size: 12px; }
.stelle code { font: 11.5px/1.4 ui-monospace, Consolas, monospace; }
.stelle-sep { color: var(--text-2); }
.stelle-link { color: var(--primary); font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
.stelle-fehlt { color: #b45309; font-style: italic; }
.stelle-ursache { color: var(--text-2); padding-left: 12px; }
.exception-form textarea { font-family: inherit; font-size: 13px; min-height: 54px; }
.exception-form {
  margin-top: 8px; padding: 10px 12px; background: var(--primary-softer);
  border: 1px dashed var(--primary-light); border-radius: var(--radius-sm);
}

/* --- report tab ---------------------------------------------------------------------- */

textarea.report { min-height: 440px; font-size: 11.5px; line-height: 1.5; background: var(--bg-soft); }

pre.params {
  margin: 6px 0; padding: 9px 10px; background: var(--bg-soft); border: 1px solid var(--bg-muted); border-radius: var(--radius-sm);
  font: 11px/1.5 ui-monospace, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text-2);
  max-height: 260px; overflow: auto;
}

/* --- compact panel: Checker ---------------------------------------------------------- */

button.btn.wide { width: 100%; padding: 9px 14px; }
.run-bar .status:empty { display: none; }
.summary { margin-top: 10px; }
.numbers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.num-tile {
  display: flex; align-items: baseline; gap: 5px; padding: 6px 8px; border-radius: var(--radius-sm);
  border: 1px solid var(--border); background: var(--bg); min-width: 0;
}
.num-tile .count { font-size: 20px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.num-tile .label { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.num-tile.critical { background: var(--crit-soft); border-color: #fecaca; color: var(--crit); }
.num-tile.warning { background: var(--warn-soft); border-color: #fde68a; color: var(--warn); }
.num-tile.info { background: var(--info-soft); border-color: #bfdbfe; color: var(--info); }
.empty-line { margin: 10px 2px 0; }

ol.top { list-style: none; margin: 8px 0 0; padding: 0; }
ol.top li + li { margin-top: 4px; }
.top-item {
  display: block; width: 100%; text-align: left; cursor: pointer; font: inherit; color: var(--text);
  background: var(--bg); border: 1px solid var(--border);
  border-radius: var(--radius-sm); padding: 7px 10px; transition: background .12s ease, border-color .12s ease;
}
.top-item:hover { background: var(--primary-softer); }
.top-what { display: flex; align-items: center; gap: 7px; min-width: 0; }
.top-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.top-el { font-size: 12.5px; font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
.top-title.sub { display: block; padding-left: 15px; font-weight: 400; color: var(--text-2); }
.top-fix {
  display: block; margin-top: 1px; padding-left: 15px; font-size: 12px; color: var(--text-2);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.top-fix-label { color: var(--ok); font-weight: 600; }
/* Block "Vorschläge" (2026-12-14): tick box per change, old and new, grouped, one button for the ticked ones. */
ol.top li.vl-kopf { margin-top: 2px; }
.vl-titel { font-size: 12.5px; font-weight: 700; color: var(--text); }
ol.top li.vl-gruppe { margin-top: 8px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--text-2); }
ol.top li.vl-zeile { display: flex; align-items: flex-start; gap: 8px; }
.vl-haken { flex: none; width: 16px; height: 16px; margin: 9px 0 0; accent-color: var(--primary); cursor: pointer; }
.vl-haken:disabled { cursor: default; opacity: .45; }
.vl-haken:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.vl-inhalt { flex: 1 1 auto; min-width: 0; }
.vl-wechsel { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin: 3px 0 0; padding: 0 10px; font-size: 12px; }
.vl-alt { color: var(--crit); text-decoration: line-through; overflow-wrap: anywhere; min-width: 0; }
.vl-neu { color: var(--ok); font-weight: 500; overflow-wrap: anywhere; min-width: 0; }
.vl-alt.beschreibung, .vl-neu.beschreibung { color: var(--text-2); font-style: italic; font-weight: 400; text-decoration: none; }
.vl-pfeil { color: var(--text-2); }
@container gtmqa-panel (min-width: 520px) {
  .vl-wechsel { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; }
}
.vl-ergebnis { margin: 3px 0 0; padding: 0 10px; font-size: 12px; color: var(--text-2); }
.vl-ergebnis.err { color: var(--crit); font-weight: 600; }
ol.top li.vl-fuss { margin-top: 10px; }
.vl-knoepfe { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.vl-hinweis { margin-top: 6px; }
.vl-hinweis:empty { display: none; }
.vl-bestaetigen { padding: 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--primary-softer); }
.vl-frage { font-size: 12.5px; font-weight: 700; }
.vl-liste { margin: 6px 0; padding-left: 18px; font-size: 12px; overflow-wrap: anywhere; }
.vl-bestaetigen .vl-knoepfe { margin-top: 8px; }
/* Block "Einschätzung von Claude" (2026-12-14): sources, summary, contradictions, findings, suggestions, by hand. */
.ki-box:empty { display: none; }
.ki-box .ki { margin-top: 10px; }
.ki-titel { margin: 0; font-size: 12.5px; font-weight: 700; color: var(--text); }
.ki-zustand { margin: 6px 0 0; }
.ki-quellen { margin: 6px 0 0; font-size: 12px; color: var(--text-2); overflow-wrap: anywhere; }
.ki-quellen div + div { margin-top: 2px; }
.ki-q { font-weight: 600; color: var(--text); }
.ki-aelter { color: var(--warn); font-weight: 600; }
.ki-text { margin: 8px 0 0; font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; }
/* Loading state (2026-12-15): three stations on one rail, mark plus word (colour never alone). Only the running
   station's arc turns; the skeleton has the shape of the result and stands still. */
.ki-stationen { list-style: none; margin: 10px 0 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: 10px; }
.ki-st { position: relative; display: grid; grid-template-rows: 16px auto auto; align-content: start; row-gap: 3px; min-width: 0; }
.ki-st:not(:last-child)::after {
  content: ''; position: absolute; top: 7.25px; left: 23px; right: -5px; height: 1.5px; border-radius: 1px; background: var(--border);
}
.ki-st--fertig:not(:last-child)::after, .ki-st--ohne:not(:last-child)::after { background: var(--primary-light); }
.ki-st-name { margin-top: 3px; font-size: 12px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
.ki-st-zustand { font-size: 11.5px; line-height: 1.35; color: var(--muted); overflow-wrap: anywhere; }
.ki-st--fertig .ki-st-zustand { color: var(--text-2); }
.ki-st--laeuft .ki-st-zustand, .ki-st--prueft .ki-st-zustand { color: var(--primary); font-weight: 600; }
.ki-marke { display: block; width: 16px; height: 16px; overflow: visible; }
.mk-ring { fill: var(--bg); stroke: var(--border-strong); stroke-width: 1.5; }
.mk-strich { stroke: var(--muted); stroke-width: 1.6; stroke-linecap: round; }
.mk-spur { fill: var(--bg); stroke: #e2d7f0; stroke-width: 2; }
.mk-bogen {
  fill: none; stroke: var(--primary); stroke-width: 2; stroke-linecap: round; stroke-dasharray: 26 74;
  transform-box: view-box; transform-origin: 8px 8px; transform: rotate(-90deg);
  animation: gtmqa-ki-dreh 1.1s linear infinite;
}
@keyframes gtmqa-ki-dreh { from { transform: rotate(-90deg); } to { transform: rotate(270deg); } }
.mk-voll { fill: var(--primary); }
.mk-haken { fill: none; stroke: #fff; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.mk-fehler { fill: var(--crit-soft); stroke: var(--crit-line); stroke-width: 1.5; }
.mk-kreuz { stroke: var(--crit); stroke-width: 1.6; stroke-linecap: round; }
.ki-lauf { margin: 12px 0 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; font-size: 12px; color: var(--text-2); }
.ki-sek { color: var(--muted); font-variant-numeric: tabular-nums; }
.ki-sek::before { content: '\\00B7'; margin-right: 6px; color: var(--border-strong); }
.ki-laenger { margin: 2px 0 0; font-size: 12px; color: var(--text-2); }
.ki-laenger[hidden] { display: none; }
.ki-skelett { margin-top: 8px; }
.sk-balken { display: block; height: 9px; border-radius: 4px; background: #eceef2; }
.sk-quellen .sk-balken { height: 8px; }
.sk-quellen .sk-balken + .sk-balken { margin-top: 9px; }
.sk-text { margin-top: 18px; }
.sk-text .sk-balken + .sk-balken { margin-top: 10px; }
.sk-kopf { margin: 20px 0 8px; }
.sk-kopf .sk-balken { height: 10px; background: #e3e5ea; }
.sk-kopf .sk-balken + .sk-balken { margin-top: 14px; height: 8px; background: #eceef2; }
.sk-befund { display: flex; align-items: center; gap: 8px; padding: 12px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
.sk-befund + .sk-befund { margin-top: 4px; }
.sk-befund .sk-balken { flex: 0 1 auto; min-width: 0; }
.sk-punkt { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #dcdfe5; }
.sk-pille { flex: none; margin-left: auto; width: 52px; height: 14px; border-radius: 999px; background: var(--bg-muted); }
.ki-fehler { display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-soft); }
.ki-fehler--stoerung { border-color: #f5cccc; background: var(--crit-soft); }
.ki-fehler .ki-marke { flex: none; margin-top: 2px; }
.ki-fehler-text { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; }
.ki-fehler .ki-erneut { flex: none; align-self: center; }
.ki-fehler-haupt { margin: 0; font-weight: 600; }
.ki-fehler-grund { margin: 2px 0 0; font-size: 11.5px; color: var(--text-2); }
.ki-stand { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 6px; }
.ki-stand .ki-zustand { flex: 1 1 200px; margin: 0; }
.ki-stand .ki-neu { flex: none; }
.ki-gruppe { margin: 12px 0 4px; font-size: 12.5px; font-weight: 700; color: var(--text); }
.ki-bereich { margin: 8px 0 4px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--text-2); }
.ki-liste { list-style: none; margin: 0; padding: 0; }
.ki-liste > li + li { margin-top: 4px; }
.ki-karte { border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); padding: 7px 10px; font-size: 12px; overflow-wrap: anywhere; }
.ki-wer { margin-top: 2px; color: var(--text-2); font-weight: 600; }
details.ki-befund { padding: 7px 10px; font-size: 12px; overflow-wrap: anywhere; }
details.ki-befund + details.ki-befund { margin-top: 4px; }
details.ki-befund > summary { display: flex; align-items: baseline; gap: 7px; list-style: none; font-size: 12.5px; font-weight: 600; }
details.ki-befund > summary::-webkit-details-marker { display: none; }
details.ki-befund > summary .sev-dot { align-self: center; }
.ki-was { flex: 1 1 auto; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.ki-quelle { flex: none; font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: var(--bg-muted); color: var(--text-2); }
.ki-zeilen { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; margin: 4px 0 0; }
.ki-zeilen dt { color: var(--text-2); font-weight: 600; }
.ki-zeilen dd { margin: 0; min-width: 0; }
.ki-ort { font-size: 12px; text-align: left; }
ol.top.ki-vorschlaege { margin-top: 12px; }
.ki-kopf { padding: 0 10px; font-size: 12.5px; font-weight: 600; overflow-wrap: anywhere; }
.ki-feld { font-weight: 400; color: var(--text-2); }
.ki-grund { margin: 3px 0 0; padding: 0 10px; font-size: 12px; color: var(--text-2); overflow-wrap: anywhere; }
.ki-betroffen { margin: 3px 0 0; padding: 0 10px; font-size: 12px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
.ki-braucht { margin: 3px 0 0; padding: 0 10px; font-size: 12px; font-weight: 600; color: var(--warn); }
.sev-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--border-strong); }
.sev-dot.critical { background: var(--crit-line); }
.sev-dot.warning { background: var(--warn-line); }
.sev-dot.info { background: var(--info-line); }
/* Cards (2026-12-15, Zielzustand): one card per finding. Line 1 finding, line 2 suggestion or steps or by hand,
   line 3 Accept / Decline / Ignore. Severity is a drawn shape plus a word for screen readers, never colour alone. */
.kz { margin-top: 10px; }
details.kz-mehr { padding: 0; border: none; background: transparent; }
details.kz-mehr > summary { display: flex; align-items: center; gap: 6px; list-style: none; font-size: 13px; font-weight: 700; color: var(--text); }
details.kz-mehr > summary::-webkit-details-marker { display: none; }
details.kz-mehr > summary::after { content: '\\25B8'; font-size: 11px; color: var(--primary); transition: transform .12s ease; }
details.kz-mehr[open] > summary::after { transform: rotate(90deg); }
.kz-zahl { font-variant-numeric: tabular-nums; }
.kz-offen { margin-top: 2px; overflow-wrap: anywhere; }
.kz-liste { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 2px; font-size: 12px; }
.kz-punkt { display: flex; justify-content: space-between; gap: 8px; padding: 3px 0; border-bottom: 1px solid var(--bg-muted); }
.kz-punkt:last-child { border-bottom: none; }
.kz-name { min-width: 0; overflow-wrap: anywhere; }
.kz-stand { flex: none; color: var(--text-2); }
.kz-punkt--erfuellt .kz-stand { color: var(--ok); font-weight: 600; }
.kz-punkt--nicht_erfuellt .kz-stand { color: var(--crit); font-weight: 600; }
.kz-punkt--trifft_nicht_zu .kz-stand { color: var(--muted); }

.kk-block { margin-top: 10px; }
.kk-liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.kk {
  min-width: 0; padding: 10px 12px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm); font-size: 12px; overflow-wrap: anywhere;
}
.kk--vorgemerkt { border-color: var(--primary-light); background: var(--primary-softer); }
.kk--erledigt { background: var(--bg-soft); box-shadow: none; }
.kk-kopf { display: flex; align-items: flex-start; gap: 7px; min-width: 0; }
.kk-was {
  flex: 1 1 auto; min-width: 0; font-size: 12.5px; font-weight: 600; color: var(--text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.kk-quelle { flex: none; font-size: 11px; font-weight: 600; padding: 0 7px; line-height: 18px; border-radius: 999px; background: var(--bg-muted); color: var(--text-2); }
.km { flex: none; display: inline-flex; margin-top: 2px; }
.km svg { display: block; overflow: visible; }
.km-form { stroke-width: 1.2; }
.km-zeichen { fill: none; stroke: #fff; stroke-width: 1.7; stroke-linecap: round; }
.km-punkt { fill: #fff; }
.km--kritisch .km-form { fill: var(--crit-line); stroke: var(--crit); }
.km--warnung .km-form { fill: var(--warn-line); stroke: var(--warn); stroke-linejoin: round; }
.km--hinweis .km-form { fill: var(--info); stroke: var(--info); }
.kk-vorschlag { margin: 5px 0 0 21px; color: var(--text-2); }
.kk-kurz { color: var(--text); font-weight: 500; }
.kk-schritte { margin: 3px 0 0; padding-left: 18px; }
.kk-schritte--eins { list-style: none; padding-left: 0; margin: 0; }
.kk-schritt + .kk-schritt { margin-top: 3px; }
.kk-el { color: var(--text); font-weight: 500; }
.kk-neu-kurz { color: var(--ok); font-weight: 500; }
.kk-wechsel { padding: 0; }
.kk-betroffen { padding: 0; font-weight: 500; color: var(--text-2); }
.kk-intern { font: 11.5px/1.4 ui-monospace, Consolas, monospace; color: var(--text-2); overflow-wrap: anywhere; }
.kk-hand-label { font-weight: 700; color: var(--text); }
.kk-wer { color: var(--text-2); font-weight: 600; }
.kk-widerspruch { padding: 0; margin-left: 21px; }
.kk-knoepfe { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0 0 21px; }
.kk .btn.small { padding: 4px 12px; }
.kk-leise { border-color: transparent; color: var(--text-2); background: transparent; }
button.btn.kk-leise:hover { background: var(--bg-muted); border-color: transparent; }
.kk-vorgemerkt { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; color: var(--primary); }
.kk-haken { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.kk-sperre { margin: 5px 0 0 21px; font-size: 12px; color: var(--text-2); }
.kk-stand { display: flex; align-items: center; gap: 6px; margin: 8px 0 0 21px; font-weight: 600; color: var(--text-2); }
.kk-stand--ok { color: var(--ok); }
.kk-stand--fehler { color: var(--crit); }
fieldset.kk-form { margin: 8px 0 0 21px; padding: 8px 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-soft); min-width: 0; }
.kk-form legend { padding: 0 4px; font-size: 12px; font-weight: 700; color: var(--text); }
label.kk-grund { display: flex; align-items: center; gap: 6px; margin: 2px 0 0; font-size: 12px; font-weight: 400; color: var(--text); cursor: pointer; }
.kk-grund input { accent-color: var(--primary); margin: 0; }
.kk-form input.kk-text { margin-top: 6px; padding: 5px 8px; font-size: 12px; }
.kk-form .kk-knoepfe { margin-left: 0; }
.kk-form-fehler { margin-top: 4px; font-size: 12px; color: var(--crit); font-weight: 600; }
.kk-form-fehler:empty { display: none; }
details.kk-mehr { margin: 6px 0 0 21px; padding: 0; border: none; background: transparent; }
details.kk-mehr > summary { display: inline-flex; align-items: center; gap: 4px; list-style: none; font-size: 12px; font-weight: 600; color: var(--primary); }
details.kk-mehr > summary::-webkit-details-marker { display: none; }
details.kk-mehr > summary::before { content: '\\25B8'; font-size: 11px; transition: transform .12s ease; }
details.kk-mehr[open] > summary::before { transform: rotate(90deg); }
details.kk-mehr[open] > summary { margin-bottom: 2px; }
details.kk-rest { margin-top: 10px; padding: 0; border: none; background: transparent; }
details.kk-rest > summary { display: flex; align-items: center; gap: 6px; padding: 6px 2px; list-style: none; font-size: 12.5px; font-weight: 600; color: var(--text-2); }
details.kk-rest > summary::-webkit-details-marker { display: none; }
details.kk-rest > summary::before { content: '\\25B8'; font-size: 11px; color: var(--primary); transition: transform .12s ease; }
details.kk-rest[open] > summary::before { transform: rotate(90deg); }
details.kk-rest .kk-liste { margin-top: 4px; }
.kk-leer { margin: 8px 0 0; }
/* Fixed footer: stays at the bottom of the scrolling panel body, always reachable. */
.kf {
  position: sticky; bottom: -10px; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px;
  margin: 12px -10px -10px; padding: 10px 12px; background: var(--bg); border-top: 1px solid var(--border);
  box-shadow: 0 -4px 12px rgba(17, 24, 39, .06);
}
.kf-status:empty { display: none; }
.kf-ignoriert { margin-left: auto; font-size: 12px; color: var(--text-2); }
.kf--frage { display: block; }
.kf-frage { font-size: 12.5px; font-weight: 700; color: var(--text); }
.kf-liste { margin: 6px 0; padding-left: 18px; max-height: 160px; overflow: auto; font-size: 12px; overflow-wrap: anywhere; }
.kf--frage .kk-knoepfe { margin: 8px 0 0; }

/* disclosures of the compact panel: one chevron inside the box, rotated when open */
details.more > summary, details.advanced > summary, details.sub > summary { display: flex; align-items: center; gap: 6px; list-style: none; }
details.more > summary::-webkit-details-marker, details.advanced > summary::-webkit-details-marker, details.sub > summary::-webkit-details-marker { display: none; }
details.more > summary::before, details.advanced > summary::before, details.sub > summary::before {
  content: '\\25B8'; flex: none; width: 12px; font-size: 12px; color: var(--primary); transition: transform .12s ease;
}
details.more[open] > summary::before, details.advanced[open] > summary::before, details.sub[open] > summary::before { transform: rotate(90deg); }
details.more { margin-top: 8px; padding: 0; border: none; background: transparent; }
details.more > summary { padding: 6px 8px; border-radius: var(--radius-sm); color: var(--primary); font-size: 12.5px; font-weight: 600; }
details.more > summary:hover { background: var(--primary-soft); }
.qa-form {
  background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 4px 12px 10px; margin-bottom: 10px;
}
.qa-form label:first-child { margin-top: 8px; }
.more .tiles { gap: 6px; }
.more .tile { flex-direction: row; align-items: baseline; gap: 6px; padding: 5px 8px; }
.more .tile .count { font-size: 15px; }
.more .tile .label { font-size: 10.5px; }

section.report-bar { margin-top: 10px; }
section.report-bar textarea.report { min-height: 280px; }

/* --- compact panel: Settings ---------------------------------------------------------- */

.lang-row label.inline { justify-content: space-between; margin: 0; }
.lang-row .field-label { font-weight: 600; font-size: 12px; color: var(--text-2); }
.lang-row select { width: auto; min-width: 150px; padding: 5px 8px; }
.hub-row { margin-top: 6px; }
.hub-line { margin: 0; flex: 1; min-width: 0; color: var(--text-2); }
.hub-line.ok { color: var(--ok); font-weight: 600; }
.save-row { margin-top: 10px; }
.status.warn { color: var(--warn); }

details.advanced {
  margin-top: 10px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--bg); box-shadow: var(--shadow-sm);
}
details.advanced > summary {
  color: var(--primary); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; padding: 4px 0;
}
details.sub { border: none; border-top: 1px solid var(--bg-muted); border-radius: 0; padding: 4px 0; background: transparent; }
details.sub + details.sub { margin-top: 0; }
details.sub > summary { font-size: 12.5px; font-weight: 600; color: var(--text-2); padding: 4px 0; }
details.sub[open] > summary { color: var(--primary); }
section.report-bar details.sub { margin-top: 8px; }
.sub section, .sub .live > section {
  background: transparent; border: none; box-shadow: none; padding: 0; margin-top: 8px;
}
.sub label { margin: 10px 0 4px; }
.sub label.inline { margin: 6px 0 0; }
.sub-row { margin: 2px 0 8px; }
.team-line { margin: 2px 0 6px; padding: 6px 8px; background: var(--primary-softer); border-radius: var(--radius-sm); overflow-wrap: anywhere; }
.report-options label.inline { margin: 4px 0 0; }

summary:focus-visible, .top-item:focus-visible, .link-btn:focus-visible, .stelle-link:focus-visible, .launcher-hint .hint-close:focus-visible {
  outline: 2px solid var(--primary); outline-offset: 2px; border-radius: var(--radius-sm);
}
/* the tile keeps its own radius when its hidden checkbox has focus */
.tile:focus-within { outline: 2px solid var(--primary); outline-offset: 2px; }
/* a card or row that takes focus after a redraw (tabindex -1): no ring for the programmatic focus */
.vk:focus { outline: none; }

/* text for screen readers only (severity of a row, said in words next to the colour) */
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .launcher, .launcher:hover, .tile:hover { transform: none; }
  .launcher-hint { animation: none; }
  /* the running station stands still and shows only its state (arc and word) */
  .mk-bogen { animation: none; }
}

/* thin scrollbars inside the panel */
main::-webkit-scrollbar, pre::-webkit-scrollbar, textarea::-webkit-scrollbar { width: 8px; height: 8px; }
main::-webkit-scrollbar-thumb, pre::-webkit-scrollbar-thumb, textarea::-webkit-scrollbar-thumb { background: #d4c8e6; border-radius: 8px; }
main::-webkit-scrollbar-track, pre::-webkit-scrollbar-track, textarea::-webkit-scrollbar-track { background: transparent; }
`;

/** smarketer group mark (from the official logo), recoloured for the dark header. Static markup only. */
export const BRAND_MARK_SVG = `<svg viewBox="55 35 245 330" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="m294 282-234-84v-60l234 84z" fill="#ffffff"/>
<path d="m258 120-198 78v-60l198-78z" fill="#ae93d6"/>
<path d="m294 222-234 78v60l234-78z" fill="#ffffff" fill-opacity=".72"/>
</svg>`;

/**
 * Inter ships with the extension (OFL). @font-face must live in the document, not the shadow root;
 * GTM's CSP restricts scripts only, so extension-hosted fonts load fine.
 */
export function installFonts(): void {
  if (document.getElementById('gtm-qa-checker-fonts')) return;
  const url = (file: string) => chrome.runtime.getURL(`fonts/${file}`);
  const style = document.createElement('style');
  style.id = 'gtm-qa-checker-fonts';
  style.textContent = `
@font-face { font-family: 'GtmQaInter'; font-style: normal; font-display: swap; font-weight: 100 900;
  src: url(${url('inter-latin-ext-wght-normal.woff2')}) format('woff2-variations');
  unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF; }
@font-face { font-family: 'GtmQaInter'; font-style: normal; font-display: swap; font-weight: 100 900;
  src: url(${url('inter-latin-wght-normal.woff2')}) format('woff2-variations');
  unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD; }`;
  document.head.append(style);
}
