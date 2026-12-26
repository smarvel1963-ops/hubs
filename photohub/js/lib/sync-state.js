// sync-state.js - C:\MarvelApps\photohub\www\js\lib\sync-state.js
// 0.17.0 HOME STATUS CARDS (Scott 12/11 "Yes, build them", from his 11/25 design): "Cloud Sync - N items - In Sync", in a few words, from
// the backup engine's own status (backup/runner.js status()) and the cloud's own count. Nothing here is made up: before the cloud has
// answered the count is "--", and "In Sync" shows only when the last backup pass ended with nothing left waiting.

const fmt = (n) => Number(n || 0).toLocaleString('en-US');

/** s: { user (signed in: true / object), phase, reason, summary: { total, backedUp, queued, failed, uploading }, tooBig (videos over the
 *  backup's size limit, left out), me: { photos, partial } (the cloud's own /v1/me answer), full: { count } (Storage & Plan's full count,
 *  kept up to 6 hours), counting (a /v1/me question is on its way) }.
 *  -> { items: 'N items' line, text: state line, state: 'ok' | 'wait' | 'off' }. */
export function cloudSync(s = {}) {
  const sum = s.summary || { total: 0, backedUp: 0, queued: 0, failed: 0, uploading: 0 };
  const left = (Number(sum.queued) || 0) + (Number(sum.failed) || 0) + (Number(sum.uploading) || 0);
  const sending = (Number(sum.queued) || 0) + (Number(sum.uploading) || 0);
  const big = Number(s.tooBig) || 0, bigLeft = Number(s.bigLeft) || 0;   // 12/26 bigLeft: big videos the phone's background sends in parts
  let items = '--';
  if (s.user) {
    // review 12/11: the cloud's fresh count wins; a saved full count only fills in when /v1/me stopped early (over its first chunk)
    const me = s.me && Number.isFinite(Number(s.me.photos)) ? s.me : null;
    const full = s.full && Number.isFinite(Number(s.full.count)) ? Number(s.full.count) : null;
    let n = null, plus = false;
    if (me && !me.partial) n = Number(me.photos);
    else if (me) { if (full !== null && full >= Number(me.photos)) n = full; else { n = Number(me.photos); plus = true; } }
    else if (full !== null) n = full;
    if (n !== null) items = `${fmt(n)}${plus ? '+' : ''} item${n === 1 && !plus ? '' : 's'}`;
    else items = s.counting ? 'Counting...' : '--';
  }
  const out = (text, state) => ({ items, text, state });
  switch (s.phase) {
    case 'no_signin': return { items: 'Not set up yet', text: 'Comes with an update', state: 'off' };
    case 'signed_out': return { items: 'Not signed in', text: 'Tap to set it up', state: 'off' };
    case 'idle': case undefined: case '': case 'scanning': return out('Checking...', 'wait');
    default: break;
  }
  if (!s.user) return { items: 'Not signed in', text: 'Tap to set it up', state: 'off' };
  switch (s.phase) {
    case 'off': return out('Auto Backup is off', 'off');
    case 'paused': return out('Backup paused', 'wait');
    case 'waiting': return out(s.reason === 'waiting_for_wifi' ? 'Waits for Wi-Fi' : 'Waits for a connection', 'wait');
    case 'not_allowed': return out('Not open to this account yet', 'off');
    case 'unreachable': return out("Can't reach the cloud now", 'wait');
    case 'uploading':   // review 12/11: a pass with nothing to send is only a check
      return sending ? out(`Backing up - ${fmt(sum.backedUp)} of ${fmt(sum.total)}`, 'wait') : out('Checking...', 'wait');
    case 'done':
      if (left) return out(`${fmt(left)} not backed up yet`, 'wait');
      if (bigLeft) return out(`${fmt(bigLeft)} big video${bigLeft === 1 ? '' : 's'} going up`, 'wait');   // never "In Sync" before they are there
      if (big) return out(`${fmt(big)} big video${big === 1 ? '' : 's'} not backed up`, 'wait');   // over the size limit - never "In Sync"
      return out('In Sync', 'ok');
    default: return out('Checking...', 'wait');
  }
}

/** The On This Phone card: "1,200 photos · 34 videos" from the library summary (null before it answers). */
export function phoneLine(summary) {
  if (!summary || !summary.photos) return '-- photos · -- videos';
  const p = Number(summary.photos.count) || 0, v = Number((summary.videos || {}).count) || 0;
  return `${fmt(p)} photo${p === 1 ? '' : 's'} · ${fmt(v)} video${v === 1 ? '' : 's'}`;
}
