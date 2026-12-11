// What the door page shows for each reply. One pure function, so the tests read
// the same words the staff read: door-page.js puts this function's source into
// the page. It must stay self-contained (no imports, no outer names).
// kind: 'lookup' | 'checkin'. Returns { tone: 'ok' | 'bad' | 'warn' | 'plain',
// title, detail, rows: [[label, value]] | null, canCheckIn }.
export function doorView(kind, reply) {
  const r = reply && typeof reply === 'object' ? reply : {};
  // The PIN form shows only after a lookup found the ticket; a lookup error never shows it.
  const pinStep = kind === 'checkin';
  const usedAt = typeof r.used === 'string' ? r.used : '';
  const rows = [];
  if (r.ticket_no) rows.push(['TICKET', String(r.ticket_no)]);
  if (r.name) rows.push(['NAME', String(r.name)]);
  if (r.guests !== undefined || r.label) {
    rows.push(['ADMITS', [r.guests, r.label].filter((v) => v !== undefined && v !== '').join(' · ')]);
  }
  const view = (tone, title, detail, canCheckIn) => ({ tone, title, detail: detail || '', rows: rows.length ? rows : null, canCheckIn });

  if (r.error === 'bad_ticket' || (kind === 'lookup' && r.error === 'bad_input')) {
    return view('bad', 'NOT A VALID TICKET', 'Do not admit on this code.', false);
  }
  if (r.error === 'already_used' || (kind === 'lookup' && r.ok === true && r.used)) {
    return view('bad', usedAt ? 'ALREADY USED · ' + usedAt : 'ALREADY USED', 'This ticket was checked in before.', false);
  }
  if (kind === 'lookup' && r.ok === true) return view('plain', 'TICKET FOUND', 'Enter the door PIN to check in.', true);
  if (kind === 'checkin' && r.ok === true) {
    return view('ok', r.guests !== undefined ? 'CHECKED IN · ADMIT ' + r.guests : 'CHECKED IN', '', false);
  }
  if (r.error === 'wrong_pin') return view('warn', 'WRONG PIN', r.message || 'Check the PIN and try again.', pinStep);
  if (r.error === 'locked') return view('warn', 'LOCKED', r.message || 'Too many wrong PINs. Wait 10 minutes.', pinStep);
  if (r.error === 'rate_limited') return view('warn', 'SLOW DOWN', r.message || 'Too many check-ins from this phone. Wait a minute, then try again.', pinStep);
  if (r.error === 'busy') return view('warn', 'BUSY', r.message || 'Try again in a moment.', pinStep);
  if (r.error === 'no_pin') return view('warn', 'DOOR PIN NOT SET', r.message || 'Ask the organiser to set the door PIN.', pinStep);
  if (r.error === 'bad_input') return view('warn', 'PIN IS NUMBERS ONLY', 'Type the door PIN again.', true);
  // Anything else: the mailer is down, slow, or answered something this page does not know.
  const said = r.message && r.error !== 'door_unavailable' ? r.message : '';
  if (kind === 'checkin') {
    return view('warn', 'DOOR CHECK UNAVAILABLE', said
      || 'Scan the ticket again. If it now says ALREADY USED with the time just now, the check-in went through.', true);
  }
  return view('warn', 'DOOR CHECK UNAVAILABLE', said || 'This is not a verdict on the ticket. Scan it again in a moment.', false);
}
