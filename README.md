# Road to January 6 — Gantt roadmap

A single-file Gantt chart (`index.html`). Open it in a browser, or host it on any static host (e.g. GitHub Pages).

## Editing

- Use the arrow beside a workstream name to collapse or expand its tasks. Each browser remembers its own choices.
- Drag the grip beside a task name above or below another task in the same workstream. You can also focus the grip and use the up and down arrow keys. The roadmap saves the row order independently of the task dates.
- When a workstream is collapsed, a grip appears beside its arrow. Drag it above or below another workstream header to reorder workstreams, or focus the grip and use the up and down arrow keys.
- **+ Add task**: adds a task to *Club verification outreach*.
- **+** on a workstream header: adds a task to that workstream.
- **+** at the end of a task row: inserts a new task directly below it, with the same dates.
- **Milestones**: open a task and click **+ Add milestone** to mark a checkpoint inside it, such as *3 organizations signed up*. Each milestone shows as a small diamond on that task's bar. Click a diamond, or Tab to it and press Enter, to see its label, date and task, with an **Edit in task** button. Click it again, click elsewhere or press Escape to close the details. Dragging from a diamond still moves the task. Milestone rows are listed by date when you open the task and stay put while you edit them. Milestones keep their place within the task when you move it. If you shorten the task, any milestone past the new due date shows on its last day. Exported CSVs include a `milestones` column when any task has one.
- Click a line between two tasks to select it, then click the red **×** on the line to delete that link. You can also Tab to a line and press Delete. Click the line again, click anywhere else on the page, or press Escape to deselect it.
- **+ Workstream**: adds a new workstream group. Click any workstream name to rename it, change its color, move it up or down, or delete it (only once it has no tasks).
- **+ Marker**: adds a labeled vertical line on a date, such as a milestone or deadline. Drag the marker's label in the header to move it to another day, or focus it and use the left and right arrow keys (hold Shift to move a week). Click the label to edit or delete it.

## Views

The **Timeline / List** switch next to the title changes how the same plan is shown. Both views read and save the same shared plan, so an edit in one appears in the other (and for teammates) right away. The page remembers the last view; a link ending in `#list` opens the List view.

- **Timeline**: the Gantt chart described above.
- **List**: a table of every task, grouped by workstream, with ID, status, owners, start and due dates, length, a schedule column (*3 days overdue*, *Blocked by CF-5*, *Waiting on OUT-7*, *Due in 2 days*, *Starts 12/19*) and the IDs each task depends on.
  - Summary cards at the top show schedule health, progress, overdue tasks, tasks due in the next 7 days, tasks with no owner, and open tasks per person. Click **Overdue**, **Due this week** or **No owner** to filter the table; click a person to show only their tasks (the same filter as the name chips in the header).
  - Search by title, ID or owner, filter by status, group by workstream, status, owner or nothing, and sort by plan order, due date, start date or ID. Collapsed workstreams match the timeline's.
  - Change a task's status straight from its row. Click a task to open its drawer on the right: edit the title, status, dates, workstream, owners, milestones and notes; add or remove dependencies by ID; and see what it blocks, whether a late dependency is holding it up, and its *slack*, the number of days it can slip before the January 6 event moves. Press Escape or × to close the drawer.

## Task IDs

Every task has a short ID such as `CF-8`: its workstream's code plus a number. Use IDs to refer to tasks in messages, notes and automations.

- IDs are saved with the plan and never change, even when a task is renamed, reordered or moved to another workstream. A deleted task's ID is not reused.
- New tasks get the next number for their workstream. Workstreams keep a code (for example `EV`, `CF`, `OUT`); new workstreams get one from their name.
- The CSV export has a `key` column with each task's ID, and importing a CSV keeps them.
- A copy of this page from before IDs existed drops them when it saves. The current page then assigns IDs again from the row order, which can differ from the originals if rows were moved in the meantime. After deploying, ask everyone to reload any open tabs.

## Tests

`node --test tests/*.cjs` runs the tests against the logic inside `index.html`.

## Shared saving (Supabase)

By default, edits are saved only in each person's browser. To share one plan across the team:

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run [`supabase/setup.sql`](supabase/setup.sql).
3. In **Project Settings → API**, copy the **Project URL** and the **anon / publishable** key.
4. Paste them into `index.html`: search for `const SUPABASE_URL = ''` and `const SUPABASE_KEY = ''`.
   They sit inside the JSON-encoded template near the bottom of the file, so keep the quotes as they are.
5. Commit and redeploy.

The status next to the title shows **Saved · shared** once it's connected.

How syncing works:

- Edits save automatically about half a second after you stop typing.
- Each browser checks for teammates' changes every 8 seconds, and again whenever the tab regains focus.
- When two people edit at the same time, the changes are merged item by item (task, workstream, marker). If both people edited the same item, the later save wins.
- Offline edits are kept in the browser and merged in when the connection returns.

Note: the anon key is public by design, and the password screen is checked in the browser. Anyone who has the page can read and edit the plan.
