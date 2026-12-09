# Road to January 6 — Gantt roadmap

A single-file Gantt chart (`index.html`). Open it in a browser, or host it on any static host (e.g. GitHub Pages).

## Editing

- Use the arrow beside a workstream name to collapse or expand its tasks. Each browser remembers its own choices.
- Drag the grip beside a task name above or below another task in the same workstream. You can also focus the grip and use the up and down arrow keys. The roadmap saves the row order independently of the task dates.
- When a workstream is collapsed, a grip appears beside its arrow. Drag it above or below another workstream header to reorder workstreams, or focus the grip and use the up and down arrow keys. The January 6 event workstream always stays first.
- **+ Add task**: adds a task to *Club verification outreach*.
- **+** on a workstream header: adds a task to that workstream.
- **+** at the end of a task row: inserts a new task directly below it, with the same dates.
- **Milestones**: open a task and click **+ Add milestone** to mark a checkpoint inside it, such as *3 organizations signed up*. Each milestone shows as a small diamond on that task's bar. Click a diamond, or Tab to it and press Enter, to see its label, date and task, with an **Edit in task** button. Click it again, click elsewhere or press Escape to close the details. Dragging from a diamond still moves the task. Milestone rows are listed by date when you open the task and stay put while you edit them. Milestones keep their place within the task when you move it. If you shorten the task, any milestone past the new due date shows on its last day. Exported CSVs include a `milestones` column when any task has one.
- Click a line between two tasks to select it, then click the red **×** on the line to delete that link. You can also Tab to a line and press Delete. Click the line again, click anywhere else on the page, or press Escape to deselect it.
- **+ Workstream**: adds a new workstream group. Click any workstream name to rename it, change its color, move it up or down, or delete it (only once it has no tasks).
- **+ Marker**: adds a labeled vertical line on a date, such as a milestone or deadline. Drag the marker's label in the header to move it to another day, or focus it and use the left and right arrow keys (hold Shift to move a week). Click the label to edit or delete it.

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
