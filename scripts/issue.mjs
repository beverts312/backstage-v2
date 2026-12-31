#!/usr/bin/env node
// Keeps GitHub issues, their epics and the Backstage project board in step.
//
//   yarn issue start 12              an issue, and its epic, are being worked on
//   yarn issue status 12 in-review   sets the status on the board
//   yarn issue sync 10               makes an epic's boxes match its sub-issues
//
// The process around it is in .claude/skills/issues/SKILL.md. It never closes
// an issue: the board does more by itself when that happens.
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const OWNER = 'beverts312';
const REPO = 'backstage-v2';
const PROJECT = 'Backstage';
const STATUSES = {
  backlog: 'Backlog',
  ready: 'Ready',
  'in-progress': 'In progress',
  'in-review': 'In review',
  'on-hold': 'On Hold',
};
// The board has automation of its own. It sets "In progress" some seconds after
// a PR is linked, which would replace a status that was set just before.
const CHECKS = 5;
const PAUSE_MS = 2000;

const USAGE = `Usage: yarn issue <command>

  start <issue>            set "In progress", also on its epic, and sync the epic
  status <issue> <status>  set a status: ${Object.keys(STATUSES).join(', ')}
  sync <epic>              check or uncheck the boxes of the epic's sub-issues`;

class UserError extends Error {}

/**
 * Makes the lines of an epic's child issues match the state of its sub-issues.
 * Only changes lines that start with the number of a sub-issue and have a box,
 * or are struck through because the issue wasn't planned.
 */
export function syncBody(body, subIssues) {
  const byNumber = new Map(subIssues.map(issue => [issue.number, issue]));
  const listed = new Set();
  const changes = [];
  const unknown = [];
  let fence;

  const lines = body.split('\n').map(line => {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence)) fence = undefined;
      return line;
    }
    if (fence) return line;

    const match = line.match(
      /^(\s*[-*] )(\[[ xX]\] )?#(\d+)\b(:?\s*)(.*?)(\s*)$/,
    );
    if (!match) return line;
    const [, bullet, box, digits, separator, text, end] = match;
    const struck = text.match(/^~~(.*)~~(.*)$/);
    // Such as a note about an issue, under "Decisions".
    if (!box && !struck) return line;

    const number = Number(digits);
    const issue = byNumber.get(number);
    if (!issue) {
      if (box) unknown.push(number);
      return line;
    }
    listed.add(number);

    const dropped =
      issue.state === 'CLOSED' &&
      ['NOT_PLANNED', 'DUPLICATE'].includes(issue.stateReason);
    const start = `#${number}${separator}`;
    let next;
    if (dropped) {
      const reason =
        issue.stateReason === 'DUPLICATE' ? '(duplicate)' : '(not planned)';
      const rest = struck ? text : `~~${text}~~`;
      next = `${bullet}${start}${rest}${
        struck?.[2].trim() ? '' : ` ${reason}`
      }`;
    } else {
      // A box that is there keeps what its author wrote. Without one, the line
      // was struck through by hand or by this script, and the issue is back.
      const rest = box ? text : struck[1];
      next = `${bullet}[${
        issue.state === 'CLOSED' ? 'x' : ' '
      }] ${start}${rest}`;
    }
    next += end;
    if (next.toLowerCase() === line.toLowerCase()) return line;
    changes.push({ from: line.trim(), to: next.trim() });
    return next;
  });

  return {
    body: lines.join('\n'),
    changes,
    unknown,
    unlisted: subIssues.filter(({ number }) => !listed.has(number)),
  };
}

function gh(args, input) {
  const result = spawnSync('gh', args, { input, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') {
    throw new UserError('Install the GitHub CLI first: https://cli.github.com');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (/required scopes/.test(result.stderr)) {
      throw new UserError(
        'gh may not use projects yet. Run: gh auth refresh -s project',
      );
    }
    throw new UserError(`gh failed: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

function graphql(query, variables = {}) {
  const input = JSON.stringify({ query, variables });
  return JSON.parse(gh(['api', 'graphql', '--input', '-'], input)).data;
}

function getIssue(number) {
  const { issue } = graphql(
    `
      query ($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) {
          issue(number: $number) {
            id
            number
            title
            state
            body
            labels(first: 50) {
              nodes {
                name
              }
            }
            parent {
              number
            }
            subIssues(first: 100) {
              nodes {
                number
                title
                state
                stateReason
                repository {
                  nameWithOwner
                }
              }
            }
            projectItems(first: 20) {
              nodes {
                project {
                  title
                }
                fieldValueByName(name: "Status") {
                  ... on ProjectV2ItemFieldSingleSelectValue {
                    name
                  }
                }
              }
            }
          }
        }
      }
    `,
    { owner: OWNER, repo: REPO, number },
  ).repository;
  return {
    ...issue,
    isEpic: issue.labels.nodes.some(({ name }) => name === 'epic'),
    status: issue.projectItems.nodes.find(
      ({ project }) => project.title === PROJECT,
    )?.fieldValueByName?.name,
    subIssues: issue.subIssues.nodes.filter(
      ({ repository }) => repository.nameWithOwner === `${OWNER}/${REPO}`,
    ),
  };
}

function getBoard() {
  const project = graphql(
    `
      query ($owner: String!, $title: String!) {
        user(login: $owner) {
          projectsV2(first: 50, query: $title) {
            nodes {
              id
              title
              field(name: "Status") {
                ... on ProjectV2SingleSelectField {
                  id
                  options {
                    id
                    name
                  }
                }
              }
            }
          }
        }
      }
    `,
    { owner: OWNER, title: PROJECT },
  ).user.projectsV2.nodes.find(({ title }) => title === PROJECT);
  if (!project) throw new UserError(`There is no project "${PROJECT}".`);
  return project;
}

function setStatus(board, issue, status) {
  const option = board.field.options.find(({ name }) => name === status);
  if (!option) throw new UserError(`The board has no status "${status}".`);
  // Gives the item that exists if the issue is on the board already.
  const { item } = graphql(
    `
      mutation ($project: ID!, $issue: ID!) {
        addProjectV2ItemById(
          input: { projectId: $project, contentId: $issue }
        ) {
          item {
            id
          }
        }
      }
    `,
    { project: board.id, issue: issue.id },
  ).addProjectV2ItemById;
  graphql(
    `
      mutation ($project: ID!, $item: ID!, $field: ID!, $option: String!) {
        updateProjectV2ItemFieldValue(
          input: {
            projectId: $project
            itemId: $item
            fieldId: $field
            value: { singleSelectOptionId: $option }
          }
        ) {
          projectV2Item {
            id
          }
        }
      }
    `,
    {
      project: board.id,
      item: item.id,
      field: board.field.id,
      option: option.id,
    },
  );
}

/** Sets a status on issues, and again if the board's automation replaces it. */
async function setStatuses(issues, status) {
  const board = getBoard();
  for (const issue of issues) setStatus(board, issue, status);
  let wrong = [];
  for (let i = 0; i < CHECKS; i++) {
    await sleep(PAUSE_MS);
    wrong = issues
      .map(({ number }) => getIssue(number))
      .filter(issue => issue.status !== status);
    for (const issue of wrong) {
      if (issue.state === 'CLOSED') {
        throw new UserError(`#${issue.number} was closed in the meantime.`);
      }
      setStatus(board, issue, status);
    }
  }
  if (wrong.length) {
    const numbers = wrong.map(({ number }) => `#${number}`).join(', ');
    throw new UserError(`The board keeps changing the status of ${numbers}.`);
  }
  for (const { number, title, status: before } of issues) {
    console.log(`#${number} ${title}: ${before ?? 'no status'} → ${status}`);
  }
}

function sync(number) {
  // Read right before it is written, so an edit made meanwhile isn't lost.
  const epic = getIssue(number);
  if (!epic.isEpic) throw new UserError(`#${number} has no label "epic".`);
  const { body, changes, unknown, unlisted } = syncBody(
    epic.body,
    epic.subIssues,
  );
  if (changes.length) {
    gh(
      [
        'issue',
        'edit',
        String(number),
        '--repo',
        `${OWNER}/${REPO}`,
        '--body-file',
        '-',
      ],
      body,
    );
  }

  console.log(`Epic #${number}: ${changes.length} lines changed.`);
  for (const { from, to } of changes) console.log(`  ${from}\n    → ${to}`);
  for (const child of unlisted) {
    console.log(`  Not in the epic's text: #${child.number} ${child.title}`);
  }
  for (const child of unknown) {
    console.log(`  Has a box, but isn't a sub-issue: #${child}`);
  }
  const open = epic.subIssues.filter(({ state }) => state === 'OPEN');
  if (epic.subIssues.length && !open.length && epic.state === 'OPEN') {
    console.log(
      '  All sub-issues are closed. Check "Epic is done when", then ask' +
        ' before closing the epic.',
    );
  }
}

async function start(number) {
  const issue = getIssue(number);
  if (issue.isEpic) {
    throw new UserError(`#${number} is an epic. Start one of its sub-issues.`);
  }
  if (issue.state === 'CLOSED') throw new UserError(`#${number} is closed.`);

  const parent = issue.parent && getIssue(issue.parent.number);
  const epic = parent?.isEpic ? parent : undefined;
  const issues = [issue];
  if (
    epic?.state === 'OPEN' &&
    [undefined, 'Backlog', 'Ready', 'On Hold'].includes(epic.status)
  ) {
    issues.push(epic);
  }
  await setStatuses(issues, STATUSES['in-progress']);
  if (epic) sync(epic.number);
}

async function status(number, name) {
  if (name === 'done') {
    throw new UserError(
      'The board sets "Done" when an issue is closed. Setting it by hand can' +
        ' close the issue.',
    );
  }
  if (!Object.hasOwn(STATUSES, name ?? '')) throw new UserError(USAGE);
  const issue = getIssue(number);
  if (issue.state === 'CLOSED') throw new UserError(`#${number} is closed.`);
  await setStatuses([issue], STATUSES[name]);
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: { help: { type: 'boolean', short: 'h' } },
    });
  } catch (error) {
    throw new UserError(`${error.message}\n\n${USAGE}`);
  }
  const [command, issue, ...rest] = parsed.positionals;
  if (parsed.values.help) {
    console.log(USAGE);
    return;
  }
  const digits = issue?.match(/^#?([1-9]\d*)$/)?.[1];
  const commands = { start, status, sync };
  if (
    !digits ||
    !Object.hasOwn(commands, command) ||
    rest.length !== (command === 'status' ? 1 : 0)
  ) {
    throw new UserError(USAGE);
  }
  await commands[command](Number(digits), ...rest);
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error instanceof UserError ? error.message : error);
    process.exitCode = 1;
  });
}
