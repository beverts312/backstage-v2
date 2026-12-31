---
name: issues
description: How epics, issues and bugs are written, worked on and tracked on the Backstage project board in this repo. Use whenever you plan, create, file, pick up, work on, continue, finish or close an epic, issue or bug here, when the user names an issue number as work to do ("work on #615", "do the next one"), and when you open or merge a pull request for an issue.
---

# Epics, issues and bugs

Issues are on GitHub in `beverts312/backstage-v2` and on its project board
**Backstage**. Use `gh` to read and write them, and `yarn issue` for statuses and
boxes. Don't edit those by hand: the script handles the board's own automation.

In a worktree without `node_modules`, `yarn` can't run scripts. Use
`node scripts/issue.mjs` instead of `yarn issue` there: it needs no packages.

This skill gives no permission to commit, push, merge or close. Those need the
user's request, as always.

## Status

| When                                   | Status                       | How                                                          |
| -------------------------------------- | ---------------------------- | ------------------------------------------------------------ |
| Created                                | `Backlog`                    | The board does it                                            |
| The user picks it as next              | `Ready`                      | `yarn issue status <n> ready`                                |
| Before your first edit                 | `In progress`, also its epic | `yarn issue start <n>`                                       |
| Blocked by something you can't resolve | `On Hold`                    | `yarn issue status <n> on-hold`, and a comment that says why |
| Its PR is open and not a draft         | `In review`                  | `yarn issue status <n> in-review`, after opening the PR      |
| Closed by a merge or a push to `main`  | `Done`                       | The board does it. Then `yarn issue sync <epic>`             |

Never set `Done` yourself: on this board, that can close the issue.

## Create

1. Search for duplicates, also closed ones: `gh issue list --state all --search "…"`.
2. Read the code that it is about, so that the scope names real files.
3. Write it with [templates.md](templates.md).
4. **An epic:** show the user the draft with its child issues, and create nothing
   until they agree. **A single issue or bug** that the user asked for: create it.
5. Labels: `bug` or `enhancement`, `documentation` if it is about docs, `epic` for
   an epic, and each `plugin:*` that applies. Ask before making a new label.
6. Leave Priority, Size and Estimate empty, unless the user gives them.

For an epic, create the epic first, then each child in order with
`gh issue create --parent <epic>`. Put the real numbers in the epic's list, run
`yarn issue sync <epic>`, and fix what it reports. It should name no child that
is missing from the text, and no box that isn't a sub-issue.

Afterwards, check that every new issue is on the board:
`gh issue view <n> --json projectItems`.

## Work on one

1. Read the issue, its comments, its epic, and the issues under "Needs". If one of
   those is still open, say so and ask before going on.
2. Run `yarn issue start <n>` before the first edit. It also checks the boxes of
   issues that were merged since the last session.
3. Work on one child issue at a time, with one PR each. Build to the acceptance
   criteria.
4. If a decision or the scope changes, edit the issue, and the epic if it says the
   same. For other work that you find, suggest a new issue instead of adding it.

## Finish one

1. Go through the acceptance criteria one by one. Tell the user which are met, how
   that was checked, and which aren't.
2. Add a changeset if a published plugin changed (see `CLAUDE.md`).
3. The PR, or the commit if there is no PR, says `Closes #<issue>` and
   `Part of #<epic>`. **Never write `Closes`, `Fixes` or `Resolves` with the number
   of an epic.** Say in the PR what wasn't tested.
4. Once the PR is open, run `yarn issue status <n> in-review`.
5. After the merge, check that the issue is closed and `Done`, and run
   `yarn issue sync <epic>`. A box means that the issue is closed as completed, not
   that its code is written.

If the PR is still open when you stop, tell the user that the box isn't checked
yet, and that the next `start` or `sync` does it.

## Finish an epic

When `sync` says that all sub-issues are closed:

1. Check every point under "Epic is done when" against `main`. Run what can be run.
2. Report each point with its evidence, and say what you couldn't check.
3. Ask the user whether to close it. Close it only after they agree, with a comment
   that sums up the result.
4. Suggest issues for what is left, instead of leaving it in the closed epic.
