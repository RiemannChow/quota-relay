const ICONS = {
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M8.6 17.5C13 16 11 9 15.4 6.6"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 4v7h-7"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 8.2-8.2"/><path d="m16 7 2 2"/><path d="m14 9 2 2"/></svg>',
  input: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M8 9h8"/><path d="m8 13 3 3 3-3"/></svg>',
  output: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M8 9h8"/><path d="m13 13 3 3-3 3"/></svg>',
  gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14 16 9"/><path d="M3.5 18a9 9 0 1 1 17 0"/><circle cx="12" cy="14" r="1.5"/></svg>',
  logo: '<svg viewBox="0 0 32 32" fill="none"><rect x="3" y="3" width="26" height="26" rx="9" fill="url(#logoBg)"/><path d="M10 11h8a4 4 0 0 1 0 8h-4" stroke="#06231E" stroke-width="2.4" stroke-linecap="round"/><path d="M13 17h10" stroke="#06231E" stroke-width="2.4" stroke-linecap="round"/><circle cx="22" cy="11" r="2" fill="#06231E"/><defs><linearGradient id="logoBg" x1="3" y1="3" x2="29" y2="29"><stop stop-color="#8DF3D8"/><stop offset="1" stop-color="#34D399"/></linearGradient></defs></svg>',
};

function icon(name) {
  return ICONS[name] || '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderDashboardLogin(invalid) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>登录 · Quota Relay</title>
<style>
*{box-sizing:border-box}
body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#080c13;color:#e4ecf7;font:15px/1.6 system-ui,sans-serif}
main{width:min(400px,93vw);padding:32px;background:#101824;border:1px solid #253145;border-radius:18px}
header{display:flex;gap:10px;align-items:center;color:#7cb6ff;font-weight:650}
svg{height:22px;width:22px}
h1{font-size:24px;margin:20px 0}
label{color:#b4c2d6}
input,button{font:inherit;width:100%;border-radius:9px;padding:11px 14px}
input{background:#080c13;border:1px solid #35465d;color:inherit;margin-top:6px}
button{border:0;background:#87baff;color:#071221;margin-top:20px;cursor:pointer;font-weight:650}
p{color:#ffacb2;font-size:14px}
</style></head><body><main>
<header>${icon('shield')}Quota Relay</header><h1>登录看板</h1>
<form action="/dashboard" method="post">
<label for="token">访问令牌</label>
<input name="token" id="token" type="password" autocomplete="current-password" required autofocus>
${invalid ? '<p role="alert">令牌无效，请检查后重试。</p>' : ''}
<button type="submit">打开看板</button>
</form></main></body></html>`;
}

export function renderDashboard({ token = '', version = '0.1.0' } = {}) {
  const safeTokenJson = JSON.stringify(token).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Quota Relay · 控制台</title>
<style>
  :root {
    --bg: #080c13;
    --bg-soft: #0b111b;
    --panel: #101824;
    --panel-2: #141e2c;
    --panel-3: #1a2635;
    --line: rgba(148, 171, 198, 0.13);
    --line-strong: rgba(148, 171, 198, 0.22);
    --text: #eaf1f8;
    --text-dim: #b6c3d3;
    --muted: #8494a8;
    --faint: #5d6d81;
    --accent: #45e0b4;
    --accent-soft: rgba(69, 224, 180, 0.12);
    --blue: #6aa8ff;
    --blue-soft: rgba(106, 168, 255, 0.12);
    --amber: #f4bd61;
    --amber-soft: rgba(244, 189, 97, 0.12);
    --red: #ff7a7a;
    --red-soft: rgba(255, 122, 122, 0.12);
    --violet: #a78bfa;
    --violet-soft: rgba(167, 139, 250, 0.12);
    --shadow: 0 18px 50px rgba(0, 0, 0, 0.28);
    --radius: 16px;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    min-width: 320px;
    min-height: 100vh;
    background:
      radial-gradient(900px 420px at 72% -10%, rgba(52, 211, 153, 0.09), transparent 70%),
      radial-gradient(700px 380px at 8% 0%, rgba(96, 165, 250, 0.07), transparent 72%),
      var(--bg);
    color: var(--text);
    font: 14px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  button, a { -webkit-tap-highlight-color: transparent; }
  button { font: inherit; }
  a { color: inherit; }
  [hidden] { display: none !important; }
  ::selection { background: rgba(69, 224, 180, 0.28); }

  .app { display: flex; min-height: 100vh; }
  .side {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 244px;
    height: 100vh;
    flex: none;
    padding: 24px 16px 20px;
    border-right: 1px solid var(--line);
    background: linear-gradient(180deg, rgba(14, 21, 32, 0.94), rgba(8, 12, 19, 0.96));
    backdrop-filter: blur(18px);
    z-index: 20;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 0 10px 28px;
    text-decoration: none;
  }
  .brand-mark { display: flex; width: 32px; height: 32px; flex: none; filter: drop-shadow(0 4px 12px rgba(69, 224, 180, 0.24)); }
  .brand-mark svg { width: 100%; height: 100%; }
  .brand-copy { min-width: 0; }
  .brand-copy strong { display: block; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
  .brand-copy small { display: block; margin-top: 1px; color: var(--faint); font-size: 9px; font-weight: 700; letter-spacing: 0.19em; }
  .nav-label { padding: 0 12px 9px; color: var(--faint); font-size: 10px; font-weight: 700; letter-spacing: 0.16em; }
  .nav { display: grid; gap: 4px; }
  .nav button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    padding: 10px 12px;
    border: 1px solid transparent;
    border-radius: 10px;
    background: transparent;
    color: var(--muted);
    text-align: left;
    cursor: pointer;
    transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
  }
  .nav button:hover { background: rgba(255, 255, 255, 0.045); color: var(--text-dim); }
  .nav button.active {
    border-color: rgba(69, 224, 180, 0.16);
    background: linear-gradient(90deg, rgba(69, 224, 180, 0.15), rgba(69, 224, 180, 0.035));
    color: var(--accent);
  }
  .nav button.active::before {
    content: '';
    position: absolute;
    left: -16px;
    top: 9px;
    bottom: 9px;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
    box-shadow: 0 0 12px rgba(69, 224, 180, 0.6);
  }
  .nav-icon { display: flex; width: 18px; height: 18px; flex: none; }
  .nav-icon svg { width: 100%; height: 100%; }
  .nav-text { font-size: 13px; font-weight: 600; }
  .side-bottom { display: grid; gap: 12px; }
  .service-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.025);
    color: var(--text-dim);
    font-size: 12px;
  }
  .service-pill small { margin-left: auto; color: var(--faint); font-size: 10px; font-variant-numeric: tabular-nums; }
  .pulse-dot { position: relative; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--accent); }
  .pulse-dot::after {
    content: '';
    position: absolute;
    inset: -4px;
    border: 1px solid var(--accent);
    border-radius: 50%;
    opacity: 0;
    animation: pulse 2.4s ease-out infinite;
  }
  .metrics-link {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--muted);
    font-size: 12px;
    text-decoration: none;
    transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
  }
  .metrics-link:hover { border-color: rgba(106, 168, 255, 0.35); background: var(--blue-soft); color: var(--blue); }
  .metrics-link svg { width: 16px; height: 16px; }
  .metrics-link svg:last-child { width: 13px; height: 13px; margin-left: auto; opacity: 0.6; }

  .main { flex: 1; min-width: 0; padding: 28px 34px 44px; }
  .topbar {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 26px;
  }
  .eyebrow { color: var(--accent); font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; }
  .heading h1 { margin: 6px 0 4px; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.2; }
  .subtitle { margin: 0; color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .top-actions { display: flex; align-items: center; gap: 10px; padding-bottom: 2px; }
  .sync-chip {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 11px;
    border: 1px solid rgba(69, 224, 180, 0.17);
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  .sync-chip.error { border-color: rgba(255, 122, 122, 0.24); background: var(--red-soft); color: var(--red); }
  .sync-chip.busy .sync-dot { animation: blink 0.8s ease-in-out infinite; }
  .sync-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .refresh-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.02));
    color: var(--text-dim);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: border-color 0.18s ease, color 0.18s ease, transform 0.18s ease;
  }
  .refresh-btn:hover { border-color: rgba(69, 224, 180, 0.36); color: var(--accent); transform: translateY(-1px); }
  .refresh-btn:disabled { cursor: default; opacity: 0.7; transform: none; }
  .refresh-btn svg { width: 15px; height: 15px; }
  .refresh-btn.loading svg { animation: spin 0.9s linear infinite; }
  .error-banner {
    margin: -10px 0 18px;
    padding: 10px 14px;
    border: 1px solid rgba(255, 122, 122, 0.25);
    border-radius: 10px;
    background: var(--red-soft);
    color: #ffc4c4;
    font-size: 12px;
  }

  .view { display: none; animation: rise 0.32s ease both; }
  .view.active { display: block; }
  .hero-grid { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(240px, 0.8fr); gap: 14px; margin-bottom: 26px; }
  .hero-card, .health-ring-card { position: relative; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); box-shadow: var(--shadow); }
  .hero-card { padding: 20px 22px; background: linear-gradient(120deg, rgba(69, 224, 180, 0.09), transparent 46%), var(--panel); }
  .hero-card::after {
    content: '';
    position: absolute;
    right: -40px;
    top: -80px;
    width: 220px;
    height: 220px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(69, 224, 180, 0.13), transparent 68%);
    pointer-events: none;
  }
  .hero-card.warning { background: linear-gradient(120deg, rgba(244, 189, 97, 0.1), transparent 46%), var(--panel); }
  .hero-card.danger { background: linear-gradient(120deg, rgba(255, 122, 122, 0.1), transparent 46%), var(--panel); }
  .hero-main { display: flex; align-items: center; gap: 14px; }
  .hero-icon { display: grid; place-items: center; width: 42px; height: 42px; flex: none; border: 1px solid rgba(69, 224, 180, 0.22); border-radius: 12px; background: var(--accent-soft); color: var(--accent); }
  .warning .hero-icon { border-color: rgba(244, 189, 97, 0.24); background: var(--amber-soft); color: var(--amber); }
  .danger .hero-icon { border-color: rgba(255, 122, 122, 0.24); background: var(--red-soft); color: var(--red); }
  .hero-icon svg { width: 21px; height: 21px; }
  .hero-title { font-size: 16px; font-weight: 700; letter-spacing: -0.01em; }
  .hero-desc { margin-top: 3px; color: var(--muted); font-size: 12px; }
  .hero-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); }
  .hero-stats > div { min-width: 0; }
  .hero-stats span { display: block; color: var(--faint); font-size: 10px; font-weight: 600; letter-spacing: 0.08em; }
  .hero-stats strong { display: block; margin-top: 4px; font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; }
  .health-ring-card { display: flex; align-items: center; gap: 16px; padding: 20px; }
  .health-ring { position: relative; display: grid; place-items: center; width: 76px; height: 76px; flex: none; border-radius: 50%; background: conic-gradient(var(--accent) calc(var(--percent, 0) * 1%), rgba(148, 171, 198, 0.12) 0); }
  .health-ring::before { content: ''; position: absolute; inset: 7px; border-radius: 50%; background: var(--panel); }
  .health-ring span { position: relative; font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .ring-copy { min-width: 0; }
  .ring-copy strong { display: block; font-size: 13px; }
  .ring-copy p { margin: 4px 0 0; color: var(--muted); font-size: 11px; }
  .ring-copy small { display: inline-block; margin-top: 8px; padding: 3px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 10px; font-weight: 600; }

  .section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 11px; }
  .section-head h2 { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.01em; }
  .section-head span { color: var(--faint); font-size: 11px; font-variant-numeric: tabular-nums; }
  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 14px; }
  .card { position: relative; overflow: hidden; padding: 17px 18px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14); transition: transform 0.2s ease, border-color 0.2s ease; }
  .card:hover { transform: translateY(-2px); border-color: var(--line-strong); }
  .card-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .card-label { color: var(--muted); font-size: 11px; font-weight: 600; }
  .card-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: var(--blue-soft); color: var(--blue); }
  .card-icon svg { width: 15px; height: 15px; }
  .card.tone-accent .card-icon { background: var(--accent-soft); color: var(--accent); }
  .card.tone-violet .card-icon { background: var(--violet-soft); color: var(--violet); }
  .card.tone-amber .card-icon { background: var(--amber-soft); color: var(--amber); }
  .card.tone-red .card-icon { background: var(--red-soft); color: var(--red); }
  .card-value { margin-top: 10px; font-size: 27px; font-weight: 700; letter-spacing: -0.035em; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .card-note { margin-top: 7px; color: var(--faint); font-size: 10px; }
  .card-note em { color: var(--accent); font-style: normal; font-weight: 600; }

  .metrics-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-bottom: 26px; }
  .metric-chip { display: flex; align-items: center; gap: 12px; padding: 13px 16px; border: 1px solid var(--line); border-radius: 12px; background: rgba(16, 24, 36, 0.72); }
  .metric-chip > svg { width: 18px; height: 18px; flex: none; color: var(--muted); }
  .metric-chip strong { display: block; font-size: 16px; font-weight: 650; font-variant-numeric: tabular-nums; }
  .metric-chip small { display: block; margin-top: 1px; color: var(--faint); font-size: 10px; }

  .panel { overflow: hidden; margin-bottom: 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); box-shadow: var(--shadow); }
  .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 17px 20px; border-bottom: 1px solid var(--line); }
  .panel-head h2 { margin: 0; font-size: 14px; font-weight: 700; }
  .panel-head p { margin: 3px 0 0; color: var(--faint); font-size: 11px; }
  .panel-badge { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: rgba(255, 255, 255, 0.03); color: var(--muted); font-size: 10px; font-weight: 600; white-space: nowrap; }
  .panel-body { padding: 8px 12px 12px; }
  .table-scroll { width: 100%; overflow-x: auto; }
  table { width: 100%; min-width: 760px; border-collapse: collapse; }
  th { padding: 10px 12px; color: var(--faint); font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-align: left; white-space: nowrap; }
  td { padding: 12px; border-top: 1px solid var(--line); color: var(--text-dim); font-size: 12px; vertical-align: middle; }
  tbody tr { transition: background 0.16s ease; }
  tbody tr:hover { background: rgba(255, 255, 255, 0.025); }
  .mono { font-variant-numeric: tabular-nums; font-feature-settings: "tnum"; }
  .muted { color: var(--muted); }
  .account-cell { display: flex; align-items: center; gap: 10px; min-width: 130px; }
  .avatar { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border: 1px solid rgba(69, 224, 180, 0.2); border-radius: 9px; background: var(--accent-soft); color: var(--accent); font-size: 11px; font-weight: 700; text-transform: uppercase; }
  .account-cell strong { display: block; color: var(--text); font-size: 12px; font-weight: 600; white-space: nowrap; }
  .account-cell small { display: block; max-width: 180px; margin-top: 2px; overflow: hidden; color: var(--faint); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
  .badge { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .badge::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .badge.healthy { background: var(--accent-soft); color: var(--accent); }
  .badge.cooling, .badge.half-open { background: var(--amber-soft); color: var(--amber); }
  .badge.unhealthy, .badge.error { background: var(--red-soft); color: var(--red); }
  .badge.neutral { background: rgba(148, 171, 198, 0.1); color: var(--muted); }
  .rate { display: flex; align-items: center; gap: 8px; min-width: 112px; }
  .rate-track { width: 64px; height: 5px; overflow: hidden; border-radius: 999px; background: var(--panel-3); }
  .rate-track i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #2fc99c, var(--accent)); }
  .rate b { color: var(--text-dim); font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .quota strong { display: block; color: var(--text-dim); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .quota span { display: block; margin-top: 2px; color: var(--faint); font-size: 10px; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { padding: 3px 7px; border: 1px solid var(--line); border-radius: 6px; background: rgba(255, 255, 255, 0.025); color: var(--text-dim); font-size: 10px; white-space: nowrap; }
  .empty { display: grid; place-items: center; gap: 8px; padding: 44px 16px; color: var(--faint); font-size: 12px; text-align: center; }
  .empty svg { width: 26px; height: 26px; opacity: 0.6; }
  .panel-foot { padding: 10px 20px; border-top: 1px solid var(--line); color: var(--faint); font-size: 10px; }

  .model-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; padding: 18px; }
  .model-card { padding: 15px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); transition: border-color 0.18s ease, transform 0.18s ease; }
  .model-card:hover { border-color: rgba(69, 224, 180, 0.28); transform: translateY(-2px); }
  .model-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .model-card-top svg { width: 18px; height: 18px; color: var(--accent); }
  .model-card h3 { margin: 13px 0 3px; font-size: 13px; font-weight: 700; word-break: break-word; }
  .model-card p { margin: 0; color: var(--faint); font-size: 10px; }
  .model-card-bottom { display: flex; align-items: center; justify-content: space-between; margin-top: 15px; padding-top: 12px; border-top: 1px solid var(--line); }
  .usage-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .usage-grid .panel { margin-bottom: 0; }
  .usage-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
  .usage-summary .metric-chip { background: var(--panel); }

  @keyframes pulse { 0% { opacity: 0.7; transform: scale(0.7); } 100% { opacity: 0; transform: scale(1.6); } }
  @keyframes blink { 50% { opacity: 0.25; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes rise { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }

  @media (max-width: 1180px) {
    .side { width: 76px; padding: 22px 12px 18px; }
    .brand { justify-content: center; padding: 0 0 28px; }
    .brand-copy, .nav-label, .nav-text, .service-pill span, .service-pill small, .metrics-link span, .metrics-link svg:last-child { display: none; }
    .nav button { justify-content: center; padding: 11px; }
    .nav button.active::before { left: -12px; }
    .service-pill, .metrics-link { justify-content: center; padding: 10px; }
    .main { padding: 26px 24px 40px; }
    .hero-grid { grid-template-columns: 1fr; }
    .health-ring-card { max-width: 420px; }
  }
  @media (max-width: 900px) {
    .app { display: block; }
    .side { position: sticky; top: 0; width: 100%; height: auto; flex-direction: row; align-items: center; padding: 10px 16px; border-right: 0; border-bottom: 1px solid var(--line); }
    .side-top { display: flex; align-items: center; gap: 16px; min-width: 0; }
    .brand { padding: 0; }
    .brand-copy { display: block; }
    .nav { display: flex; gap: 4px; overflow-x: auto; }
    .nav button { width: auto; padding: 8px 10px; white-space: nowrap; }
    .nav button.active::before { display: none; }
    .side-bottom { margin-left: auto; }
    .metrics-link span { display: none; }
    .main { padding: 22px 18px 36px; }
    .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .usage-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 620px) {
    .topbar { align-items: flex-start; flex-direction: column; gap: 14px; }
    .brand-copy, .service-pill { display: none; }
    .side { padding: 9px 12px; }
    .nav-text { display: none; }
    .nav button { padding: 9px; }
    .main { padding: 20px 14px 32px; }
    .heading h1 { font-size: 22px; }
    .top-actions { width: 100%; justify-content: space-between; }
    .cards, .metrics-strip, .usage-summary { grid-template-columns: 1fr; }
    .hero-stats { grid-template-columns: 1fr 1fr; }
    .panel-head { padding: 14px; }
    .panel-body { padding: 6px 8px 10px; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
  }
</style>
</head>
<body>
<div class="app">
  <aside class="side">
    <div class="side-top">
      <a class="brand" href="#overview" aria-label="Quota Relay 首页">
        <span class="brand-mark">${icon('logo')}</span>
        <span class="brand-copy"><strong>Quota Relay</strong><small>CONTROL CENTER</small></span>
      </a>
      <div class="nav-label">工作台</div>
      <nav class="nav" id="nav" aria-label="主导航">
        <button type="button" data-view="overview" class="active" title="总览"><span class="nav-icon">${icon('grid')}</span><span class="nav-text">总览</span></button>
        <button type="button" data-view="accounts" title="账号池"><span class="nav-icon">${icon('users')}</span><span class="nav-text">账号池</span></button>
        <button type="button" data-view="models" title="模型路由"><span class="nav-icon">${icon('route')}</span><span class="nav-text">模型路由</span></button>
        <button type="button" data-view="usage" title="用量统计"><span class="nav-icon">${icon('chart')}</span><span class="nav-text">用量统计</span></button>
      </nav>
    </div>
    <div class="side-bottom">
      <div class="service-pill"><span class="pulse-dot"></span><span>网关在线</span><small>v${escapeHtml(version)}</small></div>
      <a class="metrics-link" href="/metrics" id="metrics-link" target="_blank" rel="noopener">${icon('chart')}<span>Prometheus 指标</span>${icon('external')}</a>
    </div>
  </aside>

  <main class="main">
    <header class="topbar">
      <div class="heading">
        <div class="eyebrow" id="eyebrow">WORKSPACE / OVERVIEW</div>
        <h1 id="title">总览</h1>
        <p class="subtitle" id="meta">正在同步网关状态…</p>
      </div>
      <div class="top-actions">
        <div class="sync-chip" id="sync-chip"><span class="sync-dot"></span><span id="sync-text">实时同步 · 5s</span></div>
        <button type="button" class="refresh-btn" id="refresh">${icon('refresh')}<span>立即刷新</span></button>
      </div>
    </header>

    <div class="error-banner" id="error-banner" hidden></div>

    <section class="view active" id="view-overview">
      <div class="hero-grid">
        <div class="hero-card" id="hero-card">
          <div class="hero-main">
            <div class="hero-icon" id="hero-icon">${icon('shield')}</div>
            <div>
              <div class="hero-title" id="hero-title">网关运行正常</div>
              <div class="hero-desc">自动故障转移与配额调度已启用</div>
            </div>
          </div>
          <div class="hero-stats">
            <div><span>运行时长</span><strong id="hero-uptime">—</strong></div>
            <div><span>上游账号</span><strong id="hero-accounts">—</strong></div>
            <div><span>访问保护</span><strong id="hero-token">—</strong></div>
          </div>
        </div>
        <div class="health-ring-card">
          <div class="health-ring" id="health-ring"><span id="health-percent">—</span></div>
          <div class="ring-copy">
            <strong>账号健康度</strong>
            <p id="health-detail">正在读取账号状态</p>
            <small id="health-tag">等待数据</small>
          </div>
        </div>
      </div>

      <div class="section-head"><h2>今日指标</h2><span id="updated-at">等待首次同步</span></div>
      <div class="cards" id="cards"></div>

      <div class="section-head"><h2>流量与性能</h2><span>Today's traffic</span></div>
      <div class="metrics-strip" id="metrics-strip"></div>

      <div class="panel">
        <div class="panel-head">
          <div><h2>账号池健康</h2><p>实时跟踪各上游账号的成功率、延迟与剩余额度</p></div>
          <div class="panel-badge" id="account-count">—</div>
        </div>
        <div class="panel-body" id="overview-accounts"></div>
        <div class="panel-foot">状态每 5 秒自动同步，也可点击右上角立即刷新。</div>
      </div>
    </section>

    <section class="view" id="view-accounts">
      <div class="panel">
        <div class="panel-head">
          <div><h2>账号池</h2><p>查看每个上游账号的详细运行状态</p></div>
          <div class="panel-badge" id="accounts-count">—</div>
        </div>
        <div class="panel-body" id="accounts"></div>
      </div>
    </section>

    <section class="view" id="view-models">
      <div class="panel">
        <div class="panel-head">
          <div><h2>模型路由</h2><p>模型别名及其可用的上游候选</p></div>
          <div class="panel-badge" id="models-count">—</div>
        </div>
        <div class="model-grid" id="models"></div>
      </div>
    </section>

    <section class="view" id="view-usage">
      <div class="usage-summary" id="usage-summary"></div>
      <div class="usage-grid">
        <div class="panel">
          <div class="panel-head"><div><h2>按账号</h2><p>今日调用与 Token 消耗</p></div></div>
          <div class="panel-body" id="usage-accounts"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><div><h2>按模型</h2><p>今日调用分布</p></div></div>
          <div class="panel-body" id="usage-models"></div>
        </div>
      </div>
    </section>
  </main>
</div>

<script>
const TOKEN = ${safeTokenJson};
const ICONS = ${JSON.stringify(ICONS)};
const heads = TOKEN ? { 'x-admin-token': TOKEN } : {};
if (TOKEN) document.getElementById('metrics-link').addEventListener('click', async (event) => {
  event.preventDefault();
  const page = window.open('about:blank', '_blank');
  if (!page) return;
  page.opener = null;
  const output = page.document.body.appendChild(page.document.createElement('pre'));
  output.textContent = '正在加载指标…';
  try {
    const response = await fetch('/metrics', { headers: heads });
    output.textContent = await response.text();
  } catch {
    output.textContent = '指标加载失败，请重试。';
  }
});

const VIEW_META = {
  overview: { title: '总览', eyebrow: 'WORKSPACE / OVERVIEW' },
  accounts: { title: '账号池', eyebrow: 'WORKSPACE / ACCOUNTS' },
  models: { title: '模型路由', eyebrow: 'WORKSPACE / MODELS' },
  usage: { title: '用量统计', eyebrow: 'WORKSPACE / USAGE' }
};

function icon(name) { return ICONS[name] || ''; }
function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}
function fmt(value) {
  return num(value).toLocaleString('zh-CN');
}
function fmtCompact(value) {
  const n = num(value);
  if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1).replace(/\\.0$/, '') + 'M';
  if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1).replace(/\\.0$/, '') + 'K';
  return fmt(n);
}
function fmtDuration(ms) {
  const seconds = Math.max(0, Math.floor(num(ms) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours) return hours + ' 小时 ' + minutes + ' 分';
  if (minutes) return minutes + ' 分 ' + rest + ' 秒';
  return seconds + ' 秒';
}
function statusClass(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'healthy') return 'healthy';
  if (value === 'cooling' || value === 'half-open') return 'cooling';
  if (value === 'unhealthy' || value === 'error' || value === 'failed') return 'unhealthy';
  return 'neutral';
}
function statusLabel(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'healthy') return '健康';
  if (value === 'cooling') return '冷却中';
  if (value === 'half-open') return '半开探测';
  if (value === 'unhealthy' || value === 'error' || value === 'failed') return '异常';
  return status ? String(status) : '未知';
}
function badge(status) {
  return '<span class="badge ' + statusClass(status) + '">' + esc(statusLabel(status)) + '</span>';
}
function table(headers, rows) {
  if (!rows.length) return '<div class="empty">' + icon('layers') + '<span>暂无数据</span></div>';
  return '<div class="table-scroll"><table><thead><tr>' + headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map((row) => '<tr>' + row.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
function renderAccounts(list, detailed) {
  const headers = ['账号', '状态', '成功率', '平均延迟', '冷却剩余', '剩余额度', '模型'];
  const rows = (list || []).map((a) => {
    const rate = Math.min(100, Math.max(0, Math.round((num(a.successRate ?? 1)) * 100)));
    const initial = esc(String(a.name || a.id || '?').trim().charAt(0) || '?');
    const name = esc(a.name || a.id || '未命名账号');
    const cooldown = Math.ceil(num(a.cooldownRemainingMs) / 1000);
    const requests = a.remainingRequests == null ? '—' : fmtCompact(a.remainingRequests);
    const tokens = a.remainingTokens == null ? '—' : fmtCompact(a.remainingTokens);
    const models = (a.models || []).length
      ? '<div class="chips">' + a.models.map((m) => '<span class="chip">' + esc(m) + '</span>').join('') + '</div>'
      : '<span class="muted">—</span>';
    return [
      '<div class="account-cell"><span class="avatar">' + initial + '</span><div><strong>' + name + '</strong>' + (detailed ? '<small>' + esc(a.id) + '</small>' : '') + '</div></div>',
      badge(a.status),
      '<div class="rate"><span class="rate-track"><i style="width:' + rate + '%"></i></span><b>' + rate + '%</b></div>',
      '<span class="mono">' + fmt(Math.round(num(a.ewmaLatencyMs))) + ' ms</span>',
      cooldown ? '<span class="mono">' + cooldown + ' s</span>' : '<span class="muted">—</span>',
      '<div class="quota"><strong>' + requests + ' / ' + tokens + '</strong><span>请求 / tokens</span></div>',
      models
    ];
  });
  return table(headers, rows);
}
function metricChip(iconName, label, value) {
  return '<div class="metric-chip">' + icon(iconName) + '<div><strong>' + value + '</strong><small>' + esc(label) + '</small></div></div>';
}
function renderHero(status) {
  const health = status.health || [];
  const total = health.length;
  const healthy = health.filter((a) => a.status === 'healthy').length;
  const percent = total ? Math.round((healthy / total) * 100) : 0;
  const card = document.getElementById('hero-card');
  card.classList.toggle('warning', total > 0 && healthy > 0 && healthy < total);
  card.classList.toggle('danger', total > 0 && healthy === 0);
  document.getElementById('hero-icon').innerHTML = healthy === 0 && total ? icon('alert') : icon('shield');
  document.getElementById('hero-title').textContent = !total ? '等待上游账号数据' : (healthy === total ? '网关运行正常' : (healthy ? '部分账号需要关注' : '暂无可用账号'));
  document.getElementById('hero-uptime').textContent = fmtDuration(status.uptimeMs);
  document.getElementById('hero-accounts').textContent = fmt((status.accounts || []).length) + ' 个';
  document.getElementById('hero-token').textContent = status.server && status.server.tokenConfigured ? '已启用' : '未启用';
  const ring = document.getElementById('health-ring');
  ring.style.setProperty('--percent', percent);
  document.getElementById('health-percent').textContent = total ? percent + '%' : '—';
  document.getElementById('health-detail').textContent = total ? healthy + ' / ' + total + ' 个账号健康' : '暂无账号';
  const tag = document.getElementById('health-tag');
  tag.textContent = !total ? '等待数据' : (healthy === total ? '全部可用' : (healthy ? '部分降级' : '服务中断'));
  tag.style.color = healthy === 0 && total ? 'var(--red)' : '';
  tag.style.background = healthy === 0 && total ? 'var(--red-soft)' : '';
  const count = document.getElementById('account-count');
  count.textContent = total + ' 个账号';
  const accountsCount = document.getElementById('accounts-count');
  if (accountsCount) accountsCount.textContent = total + ' 个账号';
  const modelsCount = document.getElementById('models-count');
  if (modelsCount) modelsCount.textContent = (status.models || []).length + ' 条路由';
}
function renderStats(stats) {
  const calls = num(stats.calls);
  const failures = num(stats.failures);
  const rescues = num(stats.rescues);
  const turns = num(stats.turns);
  const successRate = calls ? Math.max(0, Math.round((1 - failures / calls) * 100)) : 100;
  const tokens = stats.tokens || {};
  const cards = [
    { label: '请求数', value: fmt(calls), note: '今日累计请求', iconName: 'activity', tone: '' },
    { label: '今日轮次', value: fmt(turns), note: '负载均衡轮转次数', iconName: 'layers', tone: 'tone-violet' },
    { label: '失败', value: fmt(failures), note: calls ? '成功率 <em>' + successRate + '%</em>' : '暂无请求', iconName: 'alert', tone: 'tone-red' },
    { label: '切换救援', value: fmt(rescues), note: '自动故障转移次数', iconName: 'shield', tone: 'tone-accent' }
  ];
  document.getElementById('cards').innerHTML = cards.map((card) =>
    '<div class="card ' + card.tone + '"><div class="card-top"><span class="card-label">' + esc(card.label) + '</span><span class="card-icon">' + icon(card.iconName) + '</span></div>' +
    '<div class="card-value">' + card.value + '</div><div class="card-note">' + card.note + '</div></div>'
  ).join('');
  document.getElementById('metrics-strip').innerHTML =
    metricChip('input', 'Prompt tokens', fmt(num(tokens.prompt))) +
    metricChip('output', 'Completion tokens', fmt(num(tokens.completion))) +
    metricChip('gauge', '平均延迟', fmt(Math.round(num(stats.avgLatencyMs))) + ' ms');
  renderUsageSummary(stats);
}
function renderUsageSummary(stats) {
  const tokens = stats.tokens || {};
  const totalTokens = num(tokens.prompt) + num(tokens.completion);
  const box = document.getElementById('usage-summary');
  if (box) {
    box.innerHTML =
      metricChip('activity', '总请求', fmt(stats.calls)) +
      metricChip('input', '总 Tokens', fmt(totalTokens)) +
      metricChip('gauge', '平均延迟', fmt(Math.round(num(stats.avgLatencyMs))) + ' ms');
  }
}
function renderUsage(stats) {
  const accounts = Object.entries(stats.accounts || {}).map(([id, data]) => [
    '<span class="mono">' + esc(id) + '</span>', esc(fmt(data.calls)), esc(fmt(data.failures)), esc(fmt(data.tokens))
  ]);
  const models = Object.entries(stats.models || {}).map(([name, data]) => [
    '<span class="chip">' + esc(name) + '</span>', esc(fmt(data.calls)), esc(fmt(data.failures))
  ]);
  document.getElementById('usage-accounts').innerHTML = table(['账号', '调用', '失败', 'Tokens'], accounts);
  document.getElementById('usage-models').innerHTML = table(['模型', '调用', '失败'], models);
}
function renderModels(models) {
  const box = document.getElementById('models');
  if (!models.length) {
    box.innerHTML = '<div class="empty" style="grid-column:1/-1">' + icon('route') + '<span>暂无模型路由</span></div>';
    return;
  }
  box.innerHTML = models.map((m) =>
    '<article class="model-card"><div class="model-card-top">' + icon('route') + '<span class="badge neutral">' + esc(m.strategy || 'adaptive') + '</span></div>' +
    '<h3>' + esc(m.name) + '</h3><p>模型别名 / 路由入口</p>' +
    '<div class="model-card-bottom"><span class="muted">上游候选</span><strong class="mono">' + esc(fmt(m.candidates)) + ' 个</strong></div></article>'
  ).join('');
}
let loading = false;
let hasLoaded = false;
async function load() {
  if (loading) return;
  loading = true;
  const refresh = document.getElementById('refresh');
  const syncChip = document.getElementById('sync-chip');
  refresh.classList.add('loading');
  refresh.disabled = true;
  syncChip.classList.add('busy');
  try {
    const [statusRes, statsRes] = await Promise.all([
      fetch('/admin/status', { headers: heads }),
      fetch('/stats', { headers: heads })
    ]);
    if (!statusRes.ok || !statsRes.ok) throw new Error('HTTP ' + statusRes.status + '/' + statsRes.status);
    const status = await statusRes.json();
    const statsData = await statsRes.json();
    const stats = statsData.ledger || statsData;
    document.getElementById('meta').textContent =
      '运行 ' + fmtDuration(status.uptimeMs) + ' · ' + (status.accounts || []).length + ' 个账号 · ' + (status.models || []).length + ' 个模型 · 每 5 秒自动刷新';
    document.getElementById('updated-at').textContent = '更新于 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    renderHero(status);
    renderStats(stats);
    renderUsage(stats);
    document.getElementById('overview-accounts').innerHTML = renderAccounts(status.health || [], false);
    document.getElementById('accounts').innerHTML = renderAccounts(status.health || [], true);
    renderModels(status.models || []);
    const banner = document.getElementById('error-banner');
    banner.hidden = !stats.partial;
    banner.textContent = stats.partial ? '今日历史用量暂时无法读取。以下统计仅包含恢复记账后的请求，账号状态仍实时更新。' : '';
    syncChip.classList.remove('error');
    document.getElementById('sync-text').textContent = stats.partial ? '今日用量不完整' : '实时同步 · 5s';
    hasLoaded = true;
  } catch (error) {
    document.getElementById('error-banner').textContent = '状态同步失败：' + error.message + '。请检查服务或访问令牌后重试。';
    document.getElementById('error-banner').hidden = false;
    document.getElementById('sync-text').textContent = '连接异常';
    syncChip.classList.add('error');
    if (!hasLoaded) document.getElementById('meta').textContent = '加载失败：' + error.message;
  } finally {
    loading = false;
    refresh.classList.remove('loading');
    refresh.disabled = false;
    syncChip.classList.remove('busy');
  }
}
function setView(view, updateHash) {
  const target = VIEW_META[view] ? view : 'overview';
  const meta = VIEW_META[target];
  document.querySelectorAll('#nav button').forEach((button) => button.classList.toggle('active', button.dataset.view === target));
  document.querySelectorAll('.view').forEach((section) => section.classList.toggle('active', section.id === 'view-' + target));
  document.getElementById('title').textContent = meta.title;
  document.getElementById('eyebrow').textContent = meta.eyebrow;
  if (updateHash && location.hash !== '#' + target) location.hash = target;
}
document.getElementById('nav').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-view]');
  if (button) setView(button.dataset.view, true);
});
window.addEventListener('hashchange', () => setView(location.hash.slice(1), false));
document.getElementById('refresh').addEventListener('click', load);
setView(location.hash.slice(1), false);
load();
setInterval(load, 5000);
</script>
</body>
</html>`;
}
