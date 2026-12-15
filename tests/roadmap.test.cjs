const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const bundle = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const template = JSON.parse(bundle.match(/<script type="__bundler\/template">([\s\S]*?)<\/script>/)[1]);
const logic = template.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

function openPrivateRoadmap(storage = new Map(), globals = {}) {
  const context = {
    DCLogic: class {
      constructor(props) { this.props = props; }
      setState(next) { Object.assign(this.state, next); }
    },
    React: { createRef: () => ({ current: null }) },
    localStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value)
    },
    sessionStorage: { getItem: () => null },
    confirm: () => true,
    document: { addEventListener() {}, removeEventListener() {} },
    ...globals
  };
  const localLogic = logic.replace(/const SUPABASE_URL = '[^']*';/, "const SUPABASE_URL = '';");
  const app = vm.runInNewContext(localLogic + '\nnew Component({})', context);
  app.componentDidMount();
  return app;
}

test('workstreams collapse independently and links follow the visible rows', () => {
  const storage = new Map();
  const app = openPrivateRoadmap(storage);
  const view = () => app.renderVals();
  const group = name => view().groups.find(g => g.name === name);
  const before = view();
  const event = group('Chamber of Connection event (Jan 6)');
  event.toggle();
  assert.equal(group(event.name).count, event.count);
  assert.equal(group(event.name).tasks.length, 0);
  assert.equal(view().bodyH, before.bodyH - event.count * 34);
  const shown = new Set(view().groups.flatMap(g => g.tasks.map(t => t.id)));
  const visibleLinks = app.state.tasks.filter(t => shown.has(t.id))
    .flatMap(t => t.deps.filter(dep => shown.has(dep)));
  assert.equal(view().arrows.length, visibleLinks.length);
  group('Connection Fund').toggle();
  group(event.name).toggle();
  assert.equal(group(event.name).expanded, true);
  const reopened = openPrivateRoadmap(storage);
  const fund = reopened.renderVals().groups.find(g => g.name === 'Connection Fund');
  assert.equal(fund.expanded, false);
  fund.add();
  assert.equal(reopened.renderVals().groups.find(g => g.name === fund.name).tasks.length, fund.count + 1);
});

test('manual row order survives edits and reloads without changing dates or other workstreams', () => {
  const storage = new Map();
  let app = openPrivateRoadmap(storage);
  const rows = name => Array.from(app.renderVals().groups.find(g => g.name === name).tasks, t => t.id);
  const before = rows('Connection Fund');
  const other = rows('Chamber funding');
  const tasks = JSON.stringify(app.state.tasks);
  const last = before.at(-1);
  app.reorderTask(last, before[0], false);
  assert.deepEqual(rows('Connection Fund'), [last, ...before.slice(0, -1)]);
  assert.equal(JSON.stringify(app.state.tasks), tasks);
  app.reorderTask(last, other[0], false);
  assert.deepEqual(rows('Chamber funding'), other);
  app = openPrivateRoadmap(storage);
  assert.equal(rows('Connection Fund')[0], last);
  app.reorderTask(last, before[1], true);
  assert.deepEqual(rows('Connection Fund').slice(0, 3), [before[0], before[1], last]);
  app.insertTask('cf', app.state.tasks.find(t => t.id === last));
  assert.equal(rows('Connection Fund')[3], app.state.selId);
});

test('collapsed workstreams can be dragged or nudged into a new order that persists', () => {
  const storage = new Map();
  let app = openPrivateRoadmap(storage, { requestAnimationFrame: () => {} });
  const ids = () => Array.from(app.state.ws, w => w.id);
  const group = id => app.renderVals().groups.find(g => g.id === id);
  const before = ids();
  const [event, a, b, c] = before;
  assert.equal(event, 'event');
  assert.equal(group(a).canReorder, false);
  group(a).toggle(); group(c).toggle();
  assert.equal(group(a).canReorder, true);
  assert.equal(group(event).canReorder, false);
  group(event).toggle();
  assert.equal(group(event).canReorder, true);

  const box = { getBoundingClientRect: () => ({ top: 0, height: 32 }), contains: () => false };
  const ev = y => ({ clientY: y, currentTarget: box, preventDefault() {}, dataTransfer: { setData() {} } });
  group(a).dragStart(ev(0));
  group(c).dragOver(ev(30));
  assert.deepEqual({ ...app.state.dropHint }, { ws: c, after: true });
  group(c).drop(ev(30));
  assert.deepEqual(ids(), [event, b, c, a, ...before.slice(4)]);
  assert.equal(app.state.dropHint, null);

  // The event workstream can be dragged and nudged like any other.
  group(event).dragStart(ev(0));
  group(b).dragOver(ev(30));
  group(b).drop(ev(30));
  assert.deepEqual(ids().slice(0, 4), [b, event, c, a]);
  group(c).dragStart(ev(0));
  group(b).drop(ev(0));
  assert.deepEqual(ids().slice(0, 4), [c, b, event, a]);
  group(event).reorderKey({ key: 'ArrowUp', preventDefault() {} });
  group(event).reorderKey({ key: 'ArrowUp', preventDefault() {} });
  assert.deepEqual(ids().slice(0, 4), [event, c, b, a]);
  group(event).reorderKey({ key: 'ArrowDown', preventDefault() {} });
  assert.deepEqual(ids().slice(0, 4), [c, event, b, a]);
  group(event).reorderKey({ key: 'ArrowUp', preventDefault() {} });

  app = openPrivateRoadmap(storage);
  assert.deepEqual(ids().slice(0, 4), [event, c, b, a]);
});

test('January 6 outcomes stay on time and later deadlines are flagged', () => {
  const app = openPrivateRoadmap();
  const rows = app.renderVals().groups.flatMap(group => group.tasks);
  const goals = rows.filter(row => row.id.startsWith('goal-'));
  assert.equal(goals.length, 12);
  for (const row of goals) {
    assert.equal(row.dueLabel, '1/6', row.title);
    assert.doesNotMatch(row.ownerText, /runs past event/, row.title);
  }
  assert.match(rows.find(row => row.id === 'post-event-comms').ownerText, /runs past event/);
});

test('a private plan gains the meeting rows once and keeps team changes and deletions', () => {
  const pipeline = {
    id: 't22', title: 'Our donor pipeline', ws: 'funding', owners: ['Claire'],
    s: 2, d: 3, deps: [], notes: 'Call after lunch.', status: 'doing'
  };
  const saved = {
    tasks: [pipeline],
    ws: [
      { id: 'event', name: 'Event', color: '#111111' },
      { id: 'funding', name: 'Partner funding', color: '#abcdef' },
      { id: 'custom-pm', name: 'Project management', color: '#233344' }
    ],
    markers: [{ id: 'board', label: 'Board check-in', day: 6, color: '#abcdef' }]
  };
  const storage = new Map([['gantt-jan6-v2', JSON.stringify({ doc: saved })]]);
  let app = openPrivateRoadmap(storage);
  const funding = app.state.tasks.find(t => t.id === 't22');
  assert.match(funding.notes, /Call after lunch\./);
  assert.match(funding.notes, /\$250K/);
  assert.deepEqual(JSON.parse(JSON.stringify(funding)), {
    ...pipeline, key: funding.key, ws: 'parked', s: 31, d: 1, notes: funding.notes
  });
  assert.equal(app.state.markers[0].label, 'Board check-in');
  assert.equal(app.state.ws.length, 9);
  assert.equal(app.state.tasks.find(t => t.id === 'ownership-doc').ws, 'custom-pm');
  assert.equal(app.state.tasks.some(t => t.id === 't33'), false);
  assert.equal(app.state.tasks.find(t => t.id === 'goal-stage').deps.length, 0);

  app.setState({ selId: 'goal-media' });
  app.renderVals().deleteSel();
  app = openPrivateRoadmap(storage);
  const ids = Array.from(app.state.tasks, t => t.id);
  assert.equal(ids.includes('goal-media'), false);
  assert.equal(ids.filter(id => id.startsWith('goal-')).length, 11);
  assert.equal(new Set(ids).size, ids.length);
});

test('the grouped plan distinguishes Chamber and Fund work and schedules the verification send', () => {
  const app = openPrivateRoadmap();
  const tasks = new Map(app.state.tasks.map(t => [t.id, t]));
  for (const [ws, ids] of Object.entries({
    event: ['event', 't8', 'goal-stage', 'goal-council', 'staffing-gaps'],
    members: ['t18', 'goal-founding-members', 'founding-send'],
    funding: ['goal-total-funding', 'funding-followup'],
    cf: ['goal-fund-pledge', 'goal-verified', 'goal-microgrants', 'site-content'],
    website: ['t36', 'chamber-site-implementation', 'goal-site'],
    outreach: ['verification-send', 'instagram-outreach', 'event-invite-send', 'outreach-inbox'],
    comms: ['goal-creator-posts', 'goal-media', 'marketing-session', 'marketing-engine'],
    pm: ['team-roles', 'weekly-status', 'ownership-doc', 'ownership-session'],
    parked: ['t22', 'park-hire', 'park-homeless', 'park-real-estate']
  })) {
    for (const id of ids) assert.equal(tasks.get(id).ws, ws, id);
  }
  app.patch('goal-attendance', t => { t.status = 'doing'; });
  const send = app.state.tasks.find(t => t.id === 'verification-send');
  assert.deepEqual([send.s, send.d], [3, 2]);
  assert.ok(send.deps.includes('site-content'));
  assert.deepEqual(Array.from(tasks.get('goal-site').deps), ['chamber-site-implementation']);
  assert.equal(tasks.get('outreach-inbox').status, 'done');
  const parked = app.renderVals().groups.find(g => g.name === 'Parked until after Jan 6');
  assert.ok(parked.tasks.every(t => t.dueLabel === 'After 1/6' && !t.ownerText.includes('runs past event')));
});

test('regrouping a previously updated plan respects a deleted goal and existing edits', () => {
  const legacy = {
    tasks: [
      { id: 'goal-registrations', title: 'Team registration tracker', ws: 'event', s: 2, d: 29, owners: ['Claire'], status: 'doing', notes: 'RSVP update.', deps: [] },
      { id: 'crew', title: 'Crew setup', ws: 'venue', s: 4, d: 2, owners: ['Lei Lei'], status: 'todo', notes: '', deps: [] },
      { id: 't36', title: 'Content review', ws: 'comms', s: 10, d: 3, owners: ['Michael'], status: 'doing', notes: 'Keep the edits.', deps: [] }
    ],
    ws: [{ id: 'event', name: 'Event' }, { id: 'venue', name: 'Venue & event production' }, { id: 'comms', name: 'Comms & web' }],
    markers: []
  };
  const storage = new Map([['gantt-jan6-v2', JSON.stringify({ doc: legacy, meetingGoalsApplied: true })]]);
  let app = openPrivateRoadmap(storage);
  const byId = new Map(app.state.tasks.map(t => [t.id, t]));
  assert.equal(byId.has('goal-media'), false);
  assert.equal(byId.get('crew').ws, 'event');
  const { key: registrationsKey, ...registrations } = JSON.parse(JSON.stringify(byId.get('goal-registrations')));
  assert.match(registrationsKey, /^EV-\d+$/);
  assert.deepEqual(registrations, legacy.tasks[0]);
  assert.equal(byId.get('chamber-site-implementation').s, 13);
  app.setState({ selId: 'instagram-outreach' });
  app.renderVals().deleteSel();
  app = openPrivateRoadmap(storage);
  assert.ok(!app.state.tasks.some(t => t.id === 'instagram-outreach'));
});

test('markers can be dragged or nudged to another day and stay there', () => {
  const storage = new Map(), listeners = {};
  const window = { addEventListener: (k, f) => listeners[k] = f, removeEventListener: k => delete listeners[k] };
  const app = openPrivateRoadmap(storage, { window, requestAnimationFrame: () => {} });
  app.renderVals().addMarker();
  app.setState({ mkSelId: null });
  const id = app.state.mkSelId ?? app.state.markers.at(-1).id;
  const marker = () => app.renderVals().markers.find(m => m.id === id);
  const day = () => app.state.markers.find(m => m.id === id).day;
  const at = x => ({ clientX: x, button: 0, preventDefault() {}, stopPropagation() {} });
  app.moveMk(id, 10);

  marker().onMove(at(500));
  listeners.pointermove(at(500 - 3 * app.dw()));
  assert.equal(day(), 7);
  listeners.pointerup(at(500 - 3 * app.dw()));
  assert.equal(app.state.mkSelId, null);
  assert.equal(openPrivateRoadmap(storage).state.markers.find(m => m.id === id).day, 7);

  marker().onMove(at(500));
  listeners.pointerup(at(501));
  assert.equal(app.state.mkSelId, id);
  app.setState({ mkSelId: null });

  marker().nudge({ key: 'ArrowRight', shiftKey: true, preventDefault() {} });
  marker().nudge({ key: 'ArrowLeft', shiftKey: false, preventDefault() {} });
  assert.equal(day(), 13);
  app.moveMk(id, -5);
  assert.equal(day(), 0);
  assert.equal(openPrivateRoadmap(storage).state.markers.find(m => m.id === id).day, 0);
});

test('clicking a dependency line selects it and its delete button removes only that link', () => {
  const app = openPrivateRoadmap();
  const view = () => app.renderVals();
  const click = { stopPropagation() {} };
  const deps = id => Array.from(app.state.tasks.find(t => t.id === id).deps);
  const line = key => view().arrows.find(a => a.key === key);
  const before = deps('t6');
  assert.ok(before.includes('t1') && before.length > 1);
  assert.equal(view().linkSelOpen, false);

  line('t1>t6').select(click);
  assert.equal(view().linkSelOpen, true);
  assert.equal(view().arrows.filter(a => a.w === 2.5).length, 1);
  line('t1>t6').select(click);
  assert.equal(view().linkSelOpen, false);

  const total = view().arrows.length;
  line('t1>t6').select(click);
  view().linkSel.remove();
  assert.deepEqual(deps('t6'), before.filter(id => id !== 't1'));
  assert.equal(view().arrows.length, total - 1);
  assert.equal(view().linkSelOpen, false);

  let prevented = false;
  line('t3>t6').onKey({ key: 'Delete', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(deps('t6').includes('t3'), false);
});

test('a selected link is deselected by Escape or a click elsewhere, but not by clicking the link or its delete button', () => {
  const listeners = {};
  const document = {
    addEventListener: (k, f) => listeners[k] = f,
    removeEventListener: (k, f) => { if (listeners[k] === f) delete listeners[k]; }
  };
  const app = openPrivateRoadmap(new Map(), { document });
  const view = () => app.renderVals();
  const select = () => view().arrows.find(a => a.key === 't1>t6').select({ stopPropagation() {} });
  const down = match => listeners.pointerdown({ target: { closest: sel => match && sel.includes(match) ? {} : null } });

  select();
  down('[data-link]');
  down('[data-link-delete]');
  assert.equal(view().linkSelOpen, true);
  down(null);
  assert.equal(view().linkSelOpen, false);

  select();
  listeners.keydown({ key: 'Enter' });
  assert.equal(view().linkSelOpen, true);
  listeners.keydown({ key: 'Escape' });
  assert.equal(view().linkSelOpen, false);
});

test('task milestones are edited in the task modal, drawn only on that task bar, and move with the task', () => {
  const storage = new Map();
  let app = openPrivateRoadmap(storage, { requestAnimationFrame: () => {} });
  const task = () => app.state.tasks.find(t => t.id === 't6');
  const bar = id => app.renderVals().groups.flatMap(g => g.tasks).find(t => t.id === id);
  app.patch('t6', t => { t.s = 4; t.d = 6; });
  app.setState({ selId: 't6' });

  app.renderVals().addMilestone();
  app.renderVals().addMilestone();
  let ms = app.renderVals().selMilestones;
  assert.equal(ms.length, 2);
  assert.equal(ms[0].date, app.renderVals().selEnd);
  ms[0].onLabel({ target: { value: '3 organizations signed up' } });
  ms[1].onLabel({ target: { value: '5 organizations signed up' } });
  // Pick the second day of the task for the first milestone.
  const startIso = app.renderVals().selStart;
  const second = new Date(startIso + 'T00:00:00'); second.setDate(second.getDate() + 1);
  const p = n => String(n).padStart(2, '0');
  app.renderVals().selMilestones.find(m => m.label.startsWith('3')).onDate({ target: { value: second.getFullYear() + '-' + p(second.getMonth() + 1) + '-' + p(second.getDate()) } });

  ms = app.renderVals().selMilestones;
  assert.deepEqual(Array.from(ms, m => m.label), ['3 organizations signed up', '5 organizations signed up']);
  assert.deepEqual(Array.from(task().milestones, m => m.off).sort(), [1, 5]);
  const dw = app.dw();
  assert.deepEqual(Array.from(bar('t6').milestones, m => m.left), [1 * dw + dw / 2 - 7, 5 * dw + dw / 2 - 7]);
  assert.match(bar('t6').milestones[0].title, /^3 organizations signed up · \d+\/\d+$/);
  assert.ok(app.renderVals().groups.flatMap(g => g.tasks).filter(t => t.id !== 't6').every(t => t.milestones.length === 0));

  // Moving the task keeps milestones on the same task days; shortening it pins them to the last day.
  app.patch('t6', t => t.s += 3);
  assert.deepEqual(Array.from(task().milestones, m => m.off).sort(), [1, 5]);
  app.patch('t6', t => t.d = 3);
  assert.deepEqual(Array.from(bar('t6').milestones, m => m.left), [1 * dw + dw / 2 - 7, 2 * dw + dw / 2 - 7]);

  app = openPrivateRoadmap(storage, { requestAnimationFrame: () => {} });
  assert.equal(task().milestones.length, 2);
  app.setState({ selId: 't6' });
  app.renderVals().selMilestones.forEach(m => m.remove());
  assert.equal('milestones' in task(), false);
});

test('clicking a milestone diamond shows its details without opening or moving the task', () => {
  const listeners = {}, docListeners = {};
  const window = { addEventListener: (k, f) => listeners[k] = f, removeEventListener: k => delete listeners[k] };
  const document = { addEventListener: (k, f) => docListeners[k] = f, removeEventListener() {} };
  const app = openPrivateRoadmap(new Map(), { window, document, requestAnimationFrame: () => {} });
  app.patch('t6', t => { t.s = 4; t.d = 6; t.milestones = [{ id: 'a', label: '3 organizations signed up', off: 2 }]; });
  const diamond = () => app.renderVals().groups.flatMap(g => g.tasks).find(t => t.id === 't6').milestones[0];
  const at = x => ({ clientX: x, button: 0, preventDefault() {}, stopPropagation() {} });
  const docDown = match => docListeners.pointerdown({ target: { closest: sel => match && sel.includes(match) ? {} : null } });
  const start = app.state.tasks.find(t => t.id === 't6').s;

  assert.equal(app.renderVals().msPopOpen, false);
  docDown('[data-milestone-mark]');
  diamond().onDown(at(300));
  listeners.pointerup(at(301));
  let view = app.renderVals();
  assert.equal(view.msPopOpen, true);
  assert.equal(view.msPop.label, '3 organizations signed up');
  assert.equal(view.msPop.task, app.state.tasks.find(t => t.id === 't6').title);
  assert.match(view.msPop.date, /Dec/);
  assert.equal(app.state.selId, null);
  assert.equal(app.state.tasks.find(t => t.id === 't6').s, start);
  assert.equal(diamond().open, true);

  docDown('[data-ms-pop]');
  assert.equal(app.renderVals().msPopOpen, true);
  docDown(null);
  assert.equal(app.renderVals().msPopOpen, false);

  diamond().onKey({ key: 'Enter', preventDefault() {} });
  assert.equal(app.renderVals().msPopOpen, true);
  docListeners.keydown({ key: 'Escape' });
  assert.equal(app.renderVals().msPopOpen, false);

  diamond().onKey({ key: ' ', preventDefault() {} });
  app.renderVals().msPop.edit();
  assert.equal(app.renderVals().msPopOpen, false);
  assert.equal(app.state.selId, 't6');
  app.setState({ selId: null });

  // Dragging from a diamond still moves the task.
  diamond().onDown(at(300));
  listeners.pointermove(at(300 + 2 * app.dw()));
  listeners.pointerup(at(300 + 2 * app.dw()));
  assert.equal(app.state.tasks.find(t => t.id === 't6').s, start + 2);
  assert.equal(app.renderVals().msPopOpen, false);
});

test('milestone rows hold their order while dates are edited, and half-typed dates are not forced into range', () => {
  const app = openPrivateRoadmap(new Map(), { requestAnimationFrame: () => {} });
  app.patch('t6', t => { t.d = 6; t.milestones = [{ id: 'late', label: 'late', off: 4 }, { id: 'early', label: 'early', off: 1 }]; });
  const task = () => app.state.tasks.find(t => t.id === 't6');
  const rows = () => Array.from(app.renderVals().selMilestones, m => m.id);
  const row = id => app.renderVals().selMilestones.find(m => m.id === id);
  const off = id => task().milestones.find(m => m.id === id).off;
  const iso = o => { const d = new Date(2026, 11, 7 + o), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const s = task().s;

  app.setState({ selId: 't6' });
  assert.deepEqual(rows(), ['early', 'late']);
  app.renderVals().addMilestone();
  const added = rows()[2];
  assert.equal(off(added), 5);

  // Moving the new milestone before the others leaves its row where it is.
  row(added).onDate({ target: { value: iso(s) } });
  assert.equal(off(added), 0);
  assert.deepEqual(rows(), ['early', 'late', added]);

  // A half-typed date outside the task stays in the box and does not move the milestone.
  row(added).onDate({ target: { value: '0002-12-09' } });
  assert.equal(row(added).date, '0002-12-09');
  assert.equal(off(added), 0);
  row(added).onDate({ target: { value: iso(s + 3) } });
  assert.equal(off(added), 3);
  row(added).onDateBlur();
  assert.equal(row(added).date, iso(s + 3));

  // A finished date outside the task is pulled to the nearest task day once the field loses focus.
  row(added).onDate({ target: { value: iso(s + 40) } });
  assert.equal(off(added), 3);
  row(added).onDateBlur();
  assert.equal(off(added), 5);
  assert.equal(row(added).date, iso(s + 5));
  assert.deepEqual(rows(), ['early', 'late', added]);

  // A half-typed date left behind when the modal closes is forgotten.
  row(added).onDate({ target: { value: iso(s) } });
  row(added).onDateBlur();
  row(added).onDate({ target: { value: '0002-12-09' } });
  app.setState({ selId: null }); app.renderVals();
  app.setState({ selId: 't6' });
  assert.equal(row(added).date, iso(s));

  // Reopening the task shows the rows in date order.
  app.setState({ selId: null }); app.renderVals();
  app.setState({ selId: 't6' });
  assert.deepEqual(rows(), [added, 'early', 'late']);
});
