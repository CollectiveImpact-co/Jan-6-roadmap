const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const bundle = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const template = JSON.parse(bundle.match(/<script type="__bundler\/template">([\s\S]*?)<\/script>/)[1]);
const logic = template.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

function openPrivateRoadmap(storage = new Map()) {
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
    confirm: () => true
  };
  const localLogic = logic.replace(/const SUPABASE_URL = '[^']*';/, "const SUPABASE_URL = '';");
  const app = vm.runInNewContext(localLogic + '\nnew Component({})', context);
  app.componentDidMount();
  return app;
}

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
    ...pipeline, ws: 'parked', s: 31, d: 1, notes: funding.notes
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
  app.renderVals().resetAll();
  assert.equal(app.state.tasks.filter(t => t.id.startsWith('goal-')).length, 12);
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
  assert.deepEqual(JSON.parse(JSON.stringify(byId.get('goal-registrations'))), legacy.tasks[0]);
  assert.equal(byId.get('chamber-site-implementation').s, 13);
  app.setState({ selId: 'instagram-outreach' });
  app.renderVals().deleteSel();
  app = openPrivateRoadmap(storage);
  assert.ok(!app.state.tasks.some(t => t.id === 'instagram-outreach'));
});
