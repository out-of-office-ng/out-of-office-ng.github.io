// The door page served by the Worker at GET /door. Plain HTML, no outside files.
// It holds no data until the admin token is typed in; the token stays in this
// browser tab only (sessionStorage) and is sent as Authorization: Bearer.
// Names come from buyers, so they are only ever set with textContent.
export const DOOR_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>OOO door</title>
<style>
  :root { --ink: #181818; --muted: #5f5f5f; --line: #d1ccc3; --bg: #f7f4ee; --card: #fff; --ok: #2f6b4f; --warn: #9a3412; --accent: #376a65; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: var(--ink); background: var(--bg); }
  main { max-width: 640px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 1.3rem; margin: 0 0 12px; }
  form, .bar { display: flex; gap: 8px; margin-bottom: 12px; }
  input { flex: 1; min-width: 0; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); }
  button { font: inherit; font-weight: 600; padding: 10px 14px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; cursor: pointer; }
  button.secondary { background: transparent; color: var(--accent); border: 1px solid var(--accent); }
  button:disabled { opacity: .5; cursor: default; }
  .totals { color: var(--muted); margin: 0 0 12px; }
  .msg { padding: 10px 12px; border-radius: 8px; margin-bottom: 12px; background: var(--card); border-left: 4px solid var(--accent); }
  .msg.ok { border-color: var(--ok); }
  .msg.warn { border-color: var(--warn); }
  ul { list-style: none; padding: 0; margin: 0; }
  li { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 12px; margin-bottom: 8px; display: flex; gap: 12px; align-items: center; }
  li.done { opacity: .6; }
  .who { flex: 1; min-width: 0; }
  .name { font-weight: 700; overflow-wrap: anywhere; }
  .meta { color: var(--muted); font-size: .9rem; }
  .count { font-variant-numeric: tabular-nums; font-weight: 700; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<main>
  <h1>OOO 0x04 · Door</h1>
  <form id="login">
    <input id="token" type="password" autocomplete="off" placeholder="Admin token" aria-label="Admin token" required>
    <button>Open</button>
  </form>
  <section id="door" hidden>
    <div id="msg" class="msg" role="status" aria-live="polite" hidden></div>
    <form id="bycode">
      <input id="code" autocomplete="off" autocapitalize="characters" placeholder="Ticket no. or pass code" aria-label="Ticket number or pass code">
      <button>Let in</button>
    </form>
    <div class="bar">
      <input id="search" type="search" placeholder="Search name, ticket no. or code" aria-label="Search name, ticket number or code">
      <button id="refresh" class="secondary" type="button">Refresh</button>
      <button id="logout" class="secondary" type="button">Lock</button>
    </div>
    <p id="totals" class="totals"></p>
    <ul id="list"></ul>
  </section>
</main>
<script>
(() => {
  const KEY = 'ooo-door-token';
  const $ = (id) => document.getElementById(id);
  let token = '';
  let passes = [];
  try { token = sessionStorage.getItem(KEY) || ''; } catch {}

  const ERRORS = {
    unauthorised: 'Wrong admin token.',
    unknown_code: 'No paid pass has that ticket number or code.',
    bad_code: 'Type the ticket number (e.g. OC-007) or the pass code (OOO-LOS-123456).',
    already_checked_in: 'Already let in. Everyone on this pass is inside.',
    too_many_people: 'That is more people than this pass has left.'
  };

  function say(text, kind) {
    const m = $('msg');
    m.textContent = text;
    m.className = 'msg' + (kind ? ' ' + kind : '');
    m.hidden = false;
  }

  async function api(path, options = {}) {
    const res = await fetch(path, { ...options, headers: { ...(options.headers || {}), authorization: 'Bearer ' + token } });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) lock('Wrong admin token.');
    return { status: res.status, body };
  }

  function lock(text) {
    token = '';
    try { sessionStorage.removeItem(KEY); } catch {}
    $('door').hidden = true;
    $('login').hidden = false;
    if (text) alert(text);
  }

  function render() {
    const q = $('search').value.trim().toLowerCase();
    const list = $('list');
    list.replaceChildren();
    for (const p of passes) {
      if (q && !(String(p.name).toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || String(p.ticketNo || '').toLowerCase().includes(q))) continue;
      const left = p.admits - p.admitted;
      const li = document.createElement('li');
      if (left <= 0) li.className = 'done';
      const who = document.createElement('div');
      who.className = 'who';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = p.name;
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = p.ticket + ' · ' + (p.ticketNo ? p.ticketNo + ' · ' : '') + p.code;
      who.append(name, meta);
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = p.admitted + '/' + p.admits;
      count.setAttribute('aria-label', p.admitted + ' of ' + p.admits + ' in');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = left <= 0 ? 'In' : left === 1 ? 'Let in 1' : 'Let in ' + left;
      btn.disabled = left <= 0;
      btn.addEventListener('click', () => letIn(p.code));
      li.append(who, count, btn);
      list.append(li);
    }
  }

  async function load() {
    const { status, body } = await api('/admin/passes');
    if (status !== 200) return;
    passes = body.passes || [];
    const t = body.totals || { passes: 0, people: 0, admitted: 0 };
    $('totals').textContent = t.admitted + ' of ' + t.people + ' people in · ' + t.passes + ' passes';
    render();
  }

  async function letIn(code) {
    const { status, body } = await api('/admin/checkin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    });
    if (status === 200) {
      say('Let in ' + body.let_in + ': ' + body.pass.name + ' (' + body.pass.ticket + ', ' + body.pass.admitted + '/' + body.pass.admits + ').', 'ok');
    } else if (status !== 401) {
      const who = body.pass ? ' ' + body.pass.name + ', ' + body.pass.admitted + '/' + body.pass.admits + '.' : '';
      say((ERRORS[body.error] || 'Something went wrong. Try again.') + who, 'warn');
    }
    await load();
  }

  $('login').addEventListener('submit', (e) => {
    e.preventDefault();
    token = $('token').value.trim();
    $('token').value = '';
    try { sessionStorage.setItem(KEY, token); } catch {}
    open();
  });
  $('bycode').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('code').value.trim();
    $('code').value = '';
    if (code) letIn(code);
  });
  $('search').addEventListener('input', render);
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => lock());

  function open() {
    $('login').hidden = true;
    $('door').hidden = false;
    load();
  }
  if (token) open();
})();
</script>
</body>
</html>
`;
