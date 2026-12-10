// The door page: one self-contained HTML document (no external assets). The
// style and script tags carry the response's CSP nonce; nothing else can run.
// Text from the mailer is written with textContent, never as HTML.
import { doorView } from './door-view.js';

const STYLE = `
:root{--bg:#243E3C;--ink:#F2F0E9;--accent:#F6F46C;--ok:#39FF88;--bad:#E5484D;--line:rgba(242,240,233,.22);
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink)}
body{font:17px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh;padding:20px 16px 40px}
main{max-width:460px;margin:0 auto}
h1{font:700 15px/1.3 var(--mono);letter-spacing:.14em;color:var(--accent);margin:4px 0 20px}
#status{border:2px solid var(--line);border-radius:12px;padding:18px 16px;margin-bottom:18px}
#title{font:700 24px/1.2 var(--mono);letter-spacing:.04em;margin:0;overflow-wrap:anywhere}
#detail{margin:8px 0 0}
#detail:empty{display:none}
#status.ok{border-color:var(--ok);background:rgba(57,255,136,.12)}
#status.ok #title{color:var(--ok)}
#status.bad{border-color:var(--bad);background:rgba(229,72,77,.16)}
#status.bad #title{color:var(--bad)}
#status.warn{border-color:var(--accent)}
#status.warn #title{color:var(--accent)}
dl{margin:0 0 18px;border-top:1px solid var(--line)}
dl div{display:flex;gap:14px;padding:12px 2px;border-bottom:1px solid var(--line)}
dt{font:700 12px/1.9 var(--mono);letter-spacing:.14em;opacity:.75;flex:0 0 76px}
dd{margin:0;font-size:19px;overflow-wrap:anywhere}
label{display:block;font:700 12px/1 var(--mono);letter-spacing:.14em;margin:0 0 8px}
input{width:100%;font:700 26px/1 var(--mono);letter-spacing:.3em;padding:16px 14px;border-radius:12px;
border:2px solid var(--line);background:rgba(0,0,0,.22);color:var(--ink)}
button{width:100%;min-height:60px;margin-top:14px;border:0;border-radius:12px;background:var(--accent);
color:#1b2f2d;font:700 18px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase}
button:disabled{opacity:.5}
input:focus-visible,button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
[hidden]{display:none!important}
`;

const BODY = `
<main>
<h1>OUT OF OFFICE · DOOR CHECK</h1>
<section id="status" class="plain" role="status" aria-live="polite">
<p id="title">CHECKING TICKET…</p>
<p id="detail"></p>
</section>
<dl id="rows" hidden></dl>
<form id="form" hidden novalidate>
<label for="pin">DOOR PIN</label>
<input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" required>
<button id="go" type="submit">Check in</button>
</form>
</main>
`;

// Runs in the browser. doorView is pasted in above it by doorPage().
function client() {
  const q = new URLSearchParams(location.search);
  const ticket = { t: q.get('t') || '', s: q.get('s') || '' };
  const el = (id) => document.getElementById(id);
  const status = el('status'), rows = el('rows'), form = el('form'), pin = el('pin'), go = el('go');

  // keepRows: a check-in reply carries less than the lookup, so the ticket rows stay.
  function render(view, keepRows) {
    status.className = view.tone;
    el('title').textContent = view.title;
    el('detail').textContent = view.detail;
    if (view.rows && !keepRows) {
      rows.replaceChildren(...view.rows.map(([k, v]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        row.append(dt, dd);
        return row;
      }));
      rows.hidden = false;
    }
    form.hidden = !view.canCheckIn;
  }

  async function post(path, body) {
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(body)
      });
      return await res.json();
    } catch {
      return { ok: false, error: 'door_unavailable' };
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (go.disabled) return;
    const value = pin.value.trim();
    if (!/^\d{1,12}$/.test(value)) return render(doorView('checkin', { ok: false, error: 'bad_input' }), true);
    go.disabled = true;
    go.textContent = 'Checking…';
    const reply = await post('/door/checkin', { t: ticket.t, s: ticket.s, pin: value });
    go.disabled = false;
    go.textContent = 'Check in';
    pin.value = '';
    render(doorView('checkin', reply), true);
  });

  post('/door/lookup', ticket).then((reply) => render(doorView('lookup', reply)));
}

export function doorPage(nonce) {
  // wrangler's bundler wraps inner functions in __name(fn, "name"). That helper
  // lives in the Worker bundle, not in the page, so the page gets its own.
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#243E3C">
<title>OUT OF OFFICE · DOOR CHECK</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>${BODY}<script nonce="${nonce}">
var __name = function (fn) { return fn; };
${doorView.toString()}
(${client.toString()})();
</script>
</body>
</html>
`;
}
