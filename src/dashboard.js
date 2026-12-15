function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderDashboard({ token = '', version = '0.1.0' } = {}) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Quota Relay Dashboard</title>
<style>
  :root {
    --bg: #0e1116; --panel: #161b22; --panel-2: #1c222b; --line: #2a323d;
    --text: #e6edf3; --muted: #8b949e; --green: #3fb950; --red: #f85149;
    --amber: #d29922; --blue: #58a6ff;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  .app { display: flex; min-height: 100vh; }
  .side { width: 210px; flex: none; border-right: 1px solid var(--line); padding: 20px 12px; background: #0b0e13; }
  .brand { display: flex; align-items: center; gap: 10px; padding: 0 8px 18px; font-weight: 700; font-size: 16px; }
  .brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--green); box-shadow: 0 0 12px var(--green); }
  .brand small { display: block; color: var(--muted); font-size: 11px; font-weight: 400; }
  .nav button { display: block; width: 100%; text-align: left; border: 0; background: transparent; color: var(--muted); padding: 9px 12px; border-radius: 6px; cursor: pointer; font-size: 14px; }
  .nav button:hover { background: var(--panel-2); color: var(--text); }
  .nav button.active { background: #1f6feb22; color: var(--blue); }
  .side-foot { position: fixed; bottom: 16px; left: 12px; color: var(--muted); font-size: 11px; }
  .side-foot a { color: var(--muted); text-decoration: none; }
  .main { flex: 1; min-width: 0; padding: 24px 28px; }
  .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
  .head h1 { margin: 0; font-size: 20px; }
  .head .meta { color: var(--muted); font-size: 12px; margin-top: 4px; }
  .btn { border: 1px solid var(--line); background: var(--panel); color: var(--text); border-radius: 6px; padding: 7px 12px; cursor: pointer; }
  .btn:hover { border-color: var(--blue); }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
  .card .label { color: var(--muted); font-size: 12px; }
  .card .value { font-size: 24px; font-weight: 700; margin-top: 4px; }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .panel h2 { margin: 0 0 14px; font-size: 15px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 500; font-size: 12px; }
  tr:last-child td { border-bottom: 0; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
  .healthy { color: var(--green); background: #3fb95022; }
  .cooling, .half-open { color: var(--amber); background: #d2992222; }
  .muted { color: var(--muted); }
  .bar { height: 5px; border-radius: 3px; background: var(--panel-2); overflow: hidden; min-width: 70px; }
  .bar > i { display: block; height: 100%; background: var(--green); }
  .view { display: none; }
  .view.active { display: block; }
  .empty { color: var(--muted); padding: 20px 0; text-align: center; }
  a { color: var(--blue); }
</style>
</head>
<body>
<div class="app">
  <aside class="side">
    <div class="brand"><span class="dot"></span><div>Quota Relay<small>v${escapeHtml(version)}</small></div></div>
    <nav class="nav" id="nav">
      <button data-view="overview" class="active">总览</button>
      <button data-view="accounts">账号池</button>
      <button data-view="models">模型路由</button>
      <button data-view="usage">用量统计</button>
    </nav>
    <div class="side-foot"><a href="/metrics" id="metrics-link" target="_blank">Prometheus 指标 ↗</a></div>
  </aside>
  <main class="main">
    <div class="head">
      <div><h1 id="title">总览</h1><div class="meta" id="meta">加载中…</div></div>
      <button class="btn" id="refresh">立即刷新</button>
    </div>
    <section class="view active" id="view-overview">
      <div class="cards" id="cards"></div>
      <div class="panel"><h2>账号池健康</h2><div id="overview-accounts"></div></div>
    </section>
    <section class="view" id="view-accounts">
      <div class="panel"><h2>账号池</h2><div id="accounts"></div></div>
    </section>
    <section class="view" id="view-models">
      <div class="panel"><h2>模型路由</h2><div id="models"></div></div>
    </section>
    <section class="view" id="view-usage">
      <div class="panel"><h2>按账号</h2><div id="usage-accounts"></div></div>
      <div class="panel"><h2>按模型</h2><div id="usage-models"></div></div>
    </section>
  </main>
</div>
<script>
const TOKEN = ${JSON.stringify(token)};
const heads = TOKEN ? { 'x-admin-token': TOKEN } : {};
document.getElementById('metrics-link').href = '/metrics' + (TOKEN ? '?token=' + encodeURIComponent(TOKEN) : '');
let currentView = 'overview';

function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function badge(status) {
  return '<span class="badge ' + esc(status) + '">' + esc(status) + '</span>';
}
function table(headers, rows) {
  if (!rows.length) return '<div class="empty">暂无数据</div>';
  return '<table><thead><tr>' + headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map((row) => '<tr>' + row.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}
function renderAccounts(list, detailed) {
  const headers = ['账号', '状态', '成功率', '平均延迟', '冷却剩余', '剩余额度', '模型'];
  const rows = (list || []).map((a) => {
    const rate = Math.round((a.successRate ?? 1) * 100);
    return [
      esc(a.name || a.id) + (detailed ? '<div class="muted">' + esc(a.id) + '</div>' : ''),
      badge(a.status),
      '<div class="bar"><i style="width:' + rate + '%"></i></div><span class="muted">' + rate + '%</span>',
      esc(a.ewmaLatencyMs ?? 0) + ' ms',
      esc(Math.round((a.cooldownRemainingMs ?? 0) / 1000)) + ' s',
      esc(a.remainingRequests ?? '—') + ' / ' + esc(a.remainingTokens ?? '—'),
      esc((a.models || []).join(', ')),
    ];
  });
  return table(headers, rows);
}
function renderStats(stats) {
  const pairs = [
    ['今日轮次', stats.turns], ['请求数', stats.calls], ['失败', stats.failures],
    ['切换救援', stats.rescues], ['Prompt tokens', stats.tokens?.prompt ?? 0],
    ['Completion tokens', stats.tokens?.completion ?? 0], ['平均延迟', Math.round(stats.avgLatencyMs ?? 0) + ' ms'],
  ];
  document.getElementById('cards').innerHTML = pairs.map(([label, value]) =>
    '<div class="card"><div class="label">' + esc(label) + '</div><div class="value">' + esc(value) + '</div></div>'
  ).join('');
  document.getElementById('overview-accounts').innerHTML = renderAccounts(window.__status?.health || [], false);
}
function renderUsage(stats) {
  const accounts = Object.entries(stats.accounts || {}).map(([id, data]) => [
    esc(id), esc(data.calls), esc(data.failures), esc(data.tokens),
  ]);
  const models = Object.entries(stats.models || {}).map(([name, data]) => [
    esc(name), esc(data.calls), esc(data.failures),
  ]);
  document.getElementById('usage-accounts').innerHTML = table(['账号', '调用', '失败', 'Tokens'], accounts);
  document.getElementById('usage-models').innerHTML = table(['模型', '调用', '失败'], models);
}
async function load() {
  try {
    const [statusRes, statsRes] = await Promise.all([
      fetch('/admin/status', { headers: heads }), fetch('/stats', { headers: heads }),
    ]);
    if (!statusRes.ok || !statsRes.ok) throw new Error('HTTP ' + statusRes.status + '/' + statsRes.status);
    const status = await statusRes.json();
    const statsData = await statsRes.json();
    window.__status = status;
    document.getElementById('meta').textContent =
      '运行 ' + Math.round((status.uptimeMs || 0) / 1000) + 's · ' +
      (status.accounts || []).length + ' 个账号 · ' + (status.models || []).length + ' 个模型 · 自动刷新 5s';
    renderStats(statsData.ledger || statsData);
    renderUsage(statsData.ledger || statsData);
    document.getElementById('accounts').innerHTML = renderAccounts(status.health || [], true);
    document.getElementById('models').innerHTML = table(
      ['模型', '策略', '候选数'],
      (status.models || []).map((m) => [esc(m.name), esc(m.strategy || 'adaptive'), esc(m.candidates)])
    );
  } catch (error) {
    document.getElementById('meta').textContent = '加载失败：' + error.message;
  }
}
document.getElementById('nav').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-view]');
  if (!button) return;
  currentView = button.dataset.view;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b === button));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + currentView));
  document.getElementById('title').textContent = button.textContent;
});
document.getElementById('refresh').addEventListener('click', load);
load();
setInterval(load, 5000);
</script>
</body>
</html>`;
}
