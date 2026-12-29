// Draws the tracker. The data comes from runtime.js.
dash.calc('totals', {title: 'Tracker totals', description: 'Counts and sums over leads, weekly outreach and content.', inputs: ['leads', 'weekly', 'content'], fn: (leads, weekly, content) => {
  const sum = (rows, k) => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
  const texts = sum(weekly, 'texts_sent'), outs = sum(weekly, 'opt_outs');
  return [{
    waiting: leads.filter((r) => r.waiting_on_us).length,
    demos: leads.filter((r) => r.stage === 'Demo booked').length,
    signed: leads.filter((r) => r.stage === 'Signed up').length,
    yes: sum(weekly, 'yes_replies'), texts,
    opt_rate: texts ? Math.round(outs / texts * 1000) / 10 : null,
    views: sum(content.filter((r) => r.owner === 'Mine'), 'views'),
    drafts: content.filter((r) => r.owner === 'Mine' && r.status === 'Draft').length,
  }];
}});
const num = d3.format(',');
const day = (s) => s ? d3.utcFormat('%b %-d, %Y')(new Date(s + 'T00:00:00Z')) : '';
const one = (name, k) => dash.draw(name, (el) => {
  const t = dash.data('totals'), v = t.status === 'ok' ? t.data[0][k] : null;
  el.textContent = v == null ? '—' : num(v);
});
[['s-due','waiting'],['s-demo','demos'],['s-draft','drafts'],['k-demo','demos'],['k-signed','signed'],['k-yes','yes'],['k-texts','texts'],['k-opt','opt_rate'],['k-views','views']].forEach(([a, b]) => one(a, b));

const td = (v, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (v instanceof Node) c.append(v); else c.textContent = v ?? ''; return c; };
const span = (t, cls) => { const s = document.createElement('span'); s.className = cls; s.textContent = t; return s; };
const link = (text, url) => { if (!/^(https?:\/\/|mailto:|tel:)/.test(url || '')) return document.createTextNode(text ?? ''); const a = document.createElement('a'); a.href = url; if (/^http/.test(url)) { a.target = '_blank'; a.rel = 'noopener'; } a.textContent = text; return a; };
const phone = (r) => { if (!r.phone) return ''; const p = r.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'); return r.phone_status === 'OK' ? link(p, 'tel:+1' + r.phone) : p; };
const checks = {'OK': ['Not on a list', 'gt-ok'], 'Not checked': ['Not checked', 'gt-warn'], 'Check is old': ['Check is old', 'gt-warn'], 'Do not call list': ['Do not call list', 'gt-bad'], 'Do not contact': ['Do not contact', 'gt-bad']};
const check = (r) => { const c = checks[r.phone_status] || [r.phone_status, '']; return span(c[0], c[1]); };
const row = (id, cells) => { const tr = document.createElement('tr'); tr.dataset.key = id; tr.append(...cells); return tr; };
const say = (el, cols, text) => { const tr = document.createElement('tr'), c = td(text, 'gt-sub'); c.colSpan = cols; tr.append(c); el.replaceChildren(tr); };
const why = (s) => s === 'loading' ? 'Loading…' : s === 'error' ? 'This table could not load. Refresh to try again.' : 'No data yet.';

const order = {New: 1, Contacted: 2, Replied: 3, 'Demo booked': 4, 'Signed up': 5, Closed: 6};
const sorts = {lead: {k: 'due_on', up: true}, con: {k: 'published_on', up: false}};
const sorted = (rows, s) => [...rows].sort((a, b) => {
  let x = a[s.k], y = b[s.k];
  if (s.k === 'stage') { x = order[x]; y = order[y]; }
  const ex = x == null || x === '', ey = y == null || y === '';
  if (ex || ey) return ex && ey ? String(a.name || a.title).localeCompare(String(b.name || b.title)) : ex ? 1 : -1;
  const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', {sensitivity: 'base', numeric: true});
  return s.up ? c : -c;
});
const val = (id) => { let v = ''; document.querySelectorAll('#' + id).forEach((e) => { v = e.value; }); return v; };
const leadRows = () => { const q = val('lead-q').trim().toLowerCase(), st = val('lead-stage'), so = val('lead-source'), ph = val('lead-phone');
  return dash.data('leads').data.filter((r) => (!st || r.stage === st) && (!so || r.source === so) && (!ph || r.phone_status === ph) && (!q || [r.name, r.contact_name, r.location].join(' ').toLowerCase().includes(q))); };
const conRows = () => { const o = val('con-owner'), st = val('con-status'); return dash.data('content').data.filter((r) => (!o || r.owner === o) && (!st || r.status === st)); };

dash.draw('lead-rows', (el) => {
  const g = dash.data('leads'); if (g.status !== 'ok') return say(el, 11, why(g.status));
  const rows = sorted(leadRows(), sorts.lead); if (!rows.length) return say(el, 11, 'No leads match these filters.');
  el.replaceChildren(...rows.map((r) => row(r.id, [td(link(r.name, r.website), 'gt-name'), td([r.contact_name, r.contact_role].filter(Boolean).join(', '), 'gt-name'), td(span(r.stage, 'gt-pill')), td(r.next_step, 'gt-name'), td(day(r.due_on), 'gt-nw' + (r.due_now ? ' gt-bad' : '')), td(day(r.last_touch), 'gt-nw'), td(check(r), 'gt-nw'), td(phone(r), 'gt-nw'), td(r.email && r.phone_status !== 'Do not contact' ? link(r.email, 'mailto:' + r.email) : r.email), td(r.source, 'gt-nw'), td(r.notes, 'gt-wide')])));
});
dash.draw('lead-count', (el) => { el.textContent = dash.data('leads').status === 'ok' ? num(leadRows().length) : '—'; });
dash.draw('con-rows', (el) => {
  const g = dash.data('content'); if (g.status !== 'ok') return say(el, 10, why(g.status));
  const rows = sorted(conRows(), sorts.con); if (!rows.length) return say(el, 10, 'No content matches these filters.');
  const n = (v) => v == null ? '' : num(v);
  el.replaceChildren(...rows.map((r) => row(r.id, [td(link(r.title, r.url), 'gt-wide'), td(r.brand, 'gt-nw'), td(r.platform, 'gt-nw'), td(span(r.status, 'gt-pill')), td(day(r.published_on), 'gt-nw'), td(n(r.views)), td(r.views_change == null ? '' : d3.format('+,')(r.views_change)), td(n(r.likes)), td(r.next_step, 'gt-name'), td(r.notes, 'gt-wide')])));
});
dash.draw('con-count', (el) => { el.textContent = dash.data('content').status === 'ok' ? num(conRows().length) : '—'; });
dash.draw('checked', (el) => { const g = dash.data('content'), d = d3.max(g.data || [], (r) => r.checked_on); el.textContent = g.status === 'ok' && d ? day(d) : '—'; });
dash.draw('due-rows', (el) => {
  const g = dash.data('leads'); if (g.status !== 'ok') return say(el, 5, why(g.status));
  const rows = sorted(g.data.filter((r) => r.due_on), {k: 'due_on', up: true}); if (!rows.length) return say(el, 5, 'Nothing is due.');
  el.replaceChildren(...rows.map((r) => row(r.id, [td(day(r.due_on), 'gt-nw' + (r.due_now ? ' gt-bad' : '')), td(link(r.name, r.website), 'gt-name'), td(r.contact_name), td(r.next_step, 'gt-name'), td(r.last_reply, 'gt-wide')])));
});

const bars = (name, keys) => dash.draw(name, (el) => {
  const g = dash.data('weekly'); if (g.status !== 'ok') { el.textContent = why(g.status); return; }
  const rows = g.data, W = Math.max(el.clientWidth, 220), H = 210, M = {t: 18, r: 6, b: 24, l: 6};
  el.replaceChildren();
  const x = d3.scaleBand().domain(rows.map((r) => r.week)).range([M.l, W - M.r]).padding(0.25);
  const xi = d3.scaleBand().domain(keys.map((k) => k.k)).range([0, x.bandwidth()]).padding(keys.length > 1 ? 0.1 : 0);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => d3.max(keys, (k) => Number(r[k.k]))) || 1]).range([H - M.b, M.t]);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', keys.map((k) => k.label + ': ' + rows.map((r) => day(r.week) + ' ' + num(r[k.k])).join(', ')).join('. '));
  svg.append('line').attr('x1', M.l).attr('x2', W - M.r).attr('y1', H - M.b).attr('y2', H - M.b).style('stroke', 'var(--cds-chart-axis)');
  const every = Math.ceil(rows.length * 48 / (W - 12));
  const tip = d3.select(el).append('div').attr('class', 'gt-tip').style('display', 'none');
  const grp = svg.selectAll('g').data(rows).join('g').attr('transform', (r) => `translate(${x(r.week)},0)`);
  keys.forEach((k) => {
    grp.append('rect').attr('x', xi(k.k)).attr('width', xi.bandwidth()).attr('y', (r) => y(r[k.k])).attr('height', (r) => y(0) - y(r[k.k])).attr('rx', 2).style('fill', k.color);
    grp.filter((r) => Number(r[k.k]) > 0).append('text').attr('x', xi(k.k) + xi.bandwidth() / 2).attr('y', (r) => y(r[k.k]) - 4).attr('text-anchor', 'middle').text((r) => num(r[k.k]));
  });
  grp.filter((r, i) => (rows.length - 1 - i) % every === 0).append('text').attr('x', x.bandwidth() / 2).attr('y', H - 7).attr('text-anchor', 'middle').text((r) => d3.utcFormat('%b %-d')(new Date(r.week + 'T00:00:00Z')));
  grp.append('rect').attr('width', x.bandwidth()).attr('y', M.t).attr('height', H - M.b - M.t).style('fill', 'transparent')
    .on('pointerenter', (e, r) => { tip.style('display', null).text('Week of ' + day(r.week) + ': ' + keys.map((k) => num(r[k.k]) + ' ' + k.tip).join(', ')); const w = tip.node().offsetWidth; tip.style('top', '0px').style('left', Math.max(0, Math.min(W - w, x(r.week) + x.bandwidth() / 2 - w / 2)) + 'px'); })
    .on('pointerleave', () => tip.style('display', 'none'));
});
bars('c-texts', [{k: 'texts_sent', label: 'Texts sent', tip: 'texts', color: dash.colors[0]}]);
bars('c-replies', [{k: 'yes_replies', label: 'YES replies', tip: 'YES', color: 'var(--color-ok)'}, {k: 'opt_outs', label: 'Opt outs', tip: 'opt outs', color: 'var(--color-bad)'}]);

const wire = (table, key, draws, controls) => {
  const show = () => document.querySelectorAll(table + ' th').forEach((th) => th.setAttribute('aria-sort', th.dataset.field === sorts[key].k ? (sorts[key].up ? 'ascending' : 'descending') : 'none'));
  document.querySelectorAll(table + ' th').forEach((th) => th.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const k = th.dataset.field, s = sorts[key]; sorts[key] = {k, up: s.k === k ? !s.up : !['views', 'likes', 'views_change', 'last_touch', 'published_on'].includes(k)}; show(); draws.forEach((d) => dash.draw(d));
  })));
  controls.forEach((id) => document.querySelectorAll('#' + id).forEach((e) => e.addEventListener('input', () => draws.forEach((d) => dash.draw(d)))));
  show();
};
wire('#lead-table', 'lead', ['lead-rows', 'lead-count'], ['lead-q', 'lead-stage', 'lead-source', 'lead-phone']);
wire('#con-table', 'con', ['con-rows', 'con-count'], ['con-owner', 'con-status']);
