---
title: 'Replay an AI Agent Run as a Graph in React'
description: See how a React example turns the log of a coding agent into a graph that plays back every step, tool call, subagent and file.
---

# Watch an AI agent work

This React example plays the run of a coding agent as a graph. Every step, tool
call, subagent and file appears at the moment it happened.

[Open the agent replay](../../react/agent-replay/index.html) or
[view its source](../../source/examples/react/agent-replay/src/run-graph.tsx.html).

## Things to try

- Drag the slider. Red marks are failures, amber marks are changes to files.
- Click a circle to read the command, its result or the change.
- Click a file to see every step that read or changed it.
- Pan or zoom while it plays. The camera stops following until you choose
  **Follow the agent**.
- Choose **Share** for a link to the selected step of the example.

## Watch your own session

Claude Code saves each session as a `.jsonl` file in a folder for the project:

```text
~/.claude/projects/
```

Choose **Open your session** or drop the file on the page. If the session used
subagents, add the files from the folder with the same name to see their steps too.

The files stay in your browser, and there is no link to share them. Prompts,
commands and file contents are visible on the page. A saved image shows the names of
files and the beginning of prompts and commands, so look at it before you share it.

The format of these files is not documented and can change. The reader skips lines
it does not know. Tell us if a session looks incomplete.

## What you see

- Time runs from left to right. Steps in one column started together.
- Subagents have rows of their own. A line leads back when they report.
- In long sessions, a dotted line leads to the next part.
- Files lie next to the steps that touched them. A file appears again for each new
  prompt. Files in simple commands such as `cat` and `sed -i` count as well.
- Playback shortens waiting, and a long session plays in about two minutes. The
  clock shows the time of the real run.
- The example is a staged run on a small shop project. Its commands and results are
  real, but the texts and the pace were set by hand.

## How it works

| File                                                                               | What it does                                             |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [`session.ts`](../../source/examples/react/agent-replay/src/session.ts)            | Reads session files into steps and agents                |
| [`timeline.ts`](../../source/examples/react/agent-replay/src/timeline.ts)          | Shortens waiting and maps playback to real time          |
| [`layout.ts`](../../source/examples/react/agent-replay/src/layout.ts)              | Places steps, subagents and files                        |
| [`run-graph.tsx`](../../source/examples/react/agent-replay/src/run-graph.tsx.html) | Draws the graph, moves the camera and shows running work |
| [`player.ts`](../../source/examples/react/agent-replay/src/player.ts)              | Keeps the time of the playback                           |

- All positions are known before playback starts. A view filter decides which steps
  are visible, so nothing moves while the graph grows.
- One animation frame loop moves the clock and the camera and draws the pulse of
  running steps in a custom node visual.
- In sessions with more than 1,200 steps, only the newest 300 are drawn while the
  camera follows. The rest returns when you pause or move the graph.
- The list in the panel holds the same facts as the graph and works with the keyboard
  and screen readers. With reduced motion, the page opens with the finished graph.
