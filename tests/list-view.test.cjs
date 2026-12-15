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
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    sessionStorage: { getItem: () => null },
    document: { addEventListener() {}, removeEventListener() {} },
    requestAnimationFrame: () => {},
    ...globals
  };
  const localLogic = logic.replace(/const SUPABASE_URL = '[^']*';/, "const SUPABASE_URL = '';");
  const app = vm.runInNewContext(localLogic + '\nnew Component({})', context);
  app.componentDidMount();
  return app;
}
const keyRe = /^[A-Z][A-Z0-9]{0,7}-[1-9][0-9]*$/;
const keyNum = key => Number(key.split('-').pop());

test('every task gets a unique, workstream-prefixed ID that survives a reload', () => {
  const storage = new Map();
  let app = openPrivateRoadmap(storage);
  const keys = app.state.tasks.map(t => t.key);
  assert.ok(keys.every(k => keyRe.test(k)), 'all tasks have an ID');
  assert.equal(new Set(keys).size, keys.length, 'IDs are unique');
  const fund = app.state.ws.find(w => w.id === 'cf');
  assert.equal(fund.code, 'CF');
  assert.ok(app.state.tasks.filter(t => t.ws === 'cf').every(t => t.key.startsWith('CF-')));
  const before = new Map(app.state.tasks.map(t => [t.id, t.key]));
  app = openPrivateRoadmap(storage);
  assert.deepEqual(new Map(app.state.tasks.map(t => [t.id, t.key])), before);
});

test('IDs never change when a task is reordered, renamed or moved, and are never reused', () => {
  const storage = new Map();
  const app = openPrivateRoadmap(storage);
  const cf = () => app.state.tasks.filter(t => t.ws === 'cf');
  const [first, , third] = cf();
  const keyOf = id => app.state.tasks.find(t => t.id === id).key;
  const k1 = first.key, k3 = third.key;
  app.reorderTask(third.id, first.id, false);
  app.patch(first.id, t => { t.title = 'Renamed'; t.ws = 'funding'; });
  assert.equal(keyOf(first.id), k1);
  assert.equal(keyOf(third.id), k3);
  const highest = Math.max(...app.state.tasks.filter(t => t.key.startsWith('CF-')).map(t => keyNum(t.key)));
  app.insertTask('cf');
  const added = app.state.selId;
  assert.equal(keyOf(added), 'CF-' + (highest + 1));
  app.setState({ selId: added });
  app.renderVals().deleteSel();
  app.insertTask('cf');
  assert.equal(keyOf(app.state.selId), 'CF-' + (highest + 2), 'a deleted ID is not handed out again');
});

test('a plan saved without IDs gets the same IDs back, and duplicate IDs are resolved', () => {
  const app = openPrivateRoadmap(new Map());
  const doc = JSON.parse(JSON.stringify(app.doc()));
  const before = new Map(doc.tasks.map(t => [t.id, t.key]));
  // A teammate on an older copy of the page saves the plan without IDs.
  const stripped = { ...doc, tasks: doc.tasks.map(({ key, ...t }) => t), ws: doc.ws.map(({ code, seq, ...w }) => w) };
  app.applyDoc(stripped);
  assert.deepEqual(new Map(app.state.tasks.map(t => [t.id, t.key])), before);
  // Two people added a task at once and picked the same ID.
  const clash = JSON.parse(JSON.stringify(app.doc()));
  const [a, b] = clash.tasks.filter(t => t.ws === 'cf');
  b.key = a.key;
  app.applyDoc(clash);
  const keys = app.state.tasks.map(t => t.key);
  assert.equal(new Set(keys).size, keys.length);
  const winner = [a, b].sort((x, y) => (x.id < y.id ? -1 : 1))[0];
  assert.equal(app.state.tasks.find(t => t.id === winner.id).key, a.key);
});

test('the List view and the timeline edit the same plan', () => {
  const storage = new Map();
  const app = openPrivateRoadmap(storage);
  app.setView('list');
  assert.equal(storage.get('gantt-jan6-v2-view'), 'list');
  let view = app.renderVals();
  assert.equal(view.isList, true);
  assert.equal(view.isTimeline, false);
  const group = view.listGroups.find(g => g.id === 'cf');
  const row = group.rows[0];
  assert.match(row.key, /^CF-/);
  row.onStatus({ target: { value: 'done' } });
  assert.equal(app.state.tasks.find(t => t.id === row.id).status, 'done');
  // The drawer replaces the timeline's task window in the List view.
  row.open();
  view = app.renderVals();
  assert.equal(view.dOpen, true);
  assert.equal(view.selOpen, false);
  assert.equal(view.dKey, row.key);
  // Switching back shows the same task in the timeline's window, with its new status.
  app.setView('timeline');
  view = app.renderVals();
  assert.equal(view.selOpen, true);
  assert.equal(view.selKey, row.key);
  const bar = view.groups.flatMap(g => g.tasks).find(t => t.id === row.id);
  assert.equal(bar.key, row.key);
  assert.equal(bar.deco, 'line-through');
});

test('the drawer adds dependencies without allowing a loop', () => {
  const app = openPrivateRoadmap(new Map());
  app.setView('list');
  const t6 = app.state.tasks.find(t => t.id === 't6'), t7 = app.state.tasks.find(t => t.id === 't7');
  assert.ok(t7.deps.includes('t6'));
  app.setState({ selId: 't6' });
  let view = app.renderVals();
  const offered = view.depOptions.map(o => o.v);
  assert.equal(offered.includes('t7'), false, 't7 already depends on t6, so it cannot also come before it');
  assert.equal(offered.includes('t6'), false);
  const pick = view.depOptions.find(o => o.v === 't5');
  view.addDep({ target: { value: pick.v } });
  assert.ok(app.state.tasks.find(t => t.id === 't6').deps.includes('t5'));
  view = app.renderVals();
  const dep = view.dDeps.find(d => d.key === app.state.tasks.find(t => t.id === 't5').key);
  dep.remove();
  assert.equal(app.state.tasks.find(t => t.id === 't6').deps.includes('t5'), false);
  assert.equal(view.dBlocks.some(b => b.key === t7.key), true);
});

test('List filters, grouping and the summary cards agree with the plan', () => {
  const app = openPrivateRoadmap(new Map());
  app.setView('list');
  const total = app.state.tasks.length;
  let view = app.renderVals();
  assert.equal(view.listGroups.reduce((n, g) => n + g.rows.length, 0), total);
  assert.equal(view.listCountText, 'Showing ' + total + ' tasks');
  app.setState({ fStatus: 'done' });
  view = app.renderVals();
  assert.ok(view.listGroups.flatMap(g => g.rows).every(r => r.status === 'done'));
  app.setState({ fStatus: 'all', groupBy: 'owner' });
  view = app.renderVals();
  const michael = view.listGroups.find(g => g.name === 'Michael');
  assert.equal(michael.rows.length, app.state.tasks.filter(t => t.owners.includes('Michael')).length);
  app.setState({ groupBy: 'ws', q: 'soft launch' });
  view = app.renderVals();
  assert.equal(JSON.stringify(view.listGroups.flatMap(g => g.rows.map(r => r.id))), '["t7"]');
  app.setState({ q: app.state.tasks.find(t => t.id === 't7').key.toLowerCase() });
  assert.equal(JSON.stringify(app.renderVals().listGroups.flatMap(g => g.rows.map(r => r.id))), '["t7"]');
  view.clearFilters();
  view = app.renderVals();
  assert.equal(view.hasFilters, false);
  assert.equal(view.hDone + view.hDoing + view.hTodo, view.hTotal);
  view.cardOverdue.onClick();
  assert.equal(app.state.fShow, 'overdue');
  app.renderVals().cardOverdue.onClick();
  assert.equal(app.state.fShow, 'any');
});

test('CSV export carries the IDs', () => {
  let written = '';
  const app = openPrivateRoadmap(new Map(), {
    Blob: class { constructor(parts) { written = parts.join(''); } },
    URL: { createObjectURL: () => 'blob:csv' },
    document: { addEventListener() {}, removeEventListener() {}, createElement: () => ({ click() {} }) }
  });
  app.renderVals().exportCsv();
  const [header, first] = written.split('\n');
  assert.match(header, /^id,key,title,/);
  const t = app.state.tasks.find(x => first.startsWith('"' + x.id + '"'));
  assert.ok(first.startsWith('"' + t.id + '","' + t.key + '"'));
});
