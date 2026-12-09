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
  assert.deepEqual({ ...JSON.parse(JSON.stringify(funding)), notes: pipeline.notes }, pipeline);
  assert.equal(app.state.markers[0].label, 'Board check-in');
  assert.equal(app.state.ws.length, 3);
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
