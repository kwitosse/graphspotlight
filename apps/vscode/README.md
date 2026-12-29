# GraphSpotlight Project Graph

See how the files of your project depend on each other, and what a change could
reach. Everything stays on your computer.

![An edited file next to the graph of the files that could notice the change](https://raw.githubusercontent.com/kwitosse/graphspotlight/main/apps/vscode/listing/changes.jpg)

- **Your changes first.** Run _Show What My Changes Could Reach_ and see which
  files could notice your uncommitted work, or everything since your main
  branch, step by step.
- **Looks through index files.** An import from an index file leads to the file
  the name really comes from. Without that, every change behind an index seems
  to reach the whole project. Works for JavaScript, TypeScript and Python
  packages.
- **Tests that matter.** The list of tests that import what you changed,
  directly or through other files, ready to copy.
- **A click opens the file.** The graph follows the active editor, too.
- **Import cycles** and files that nobody imports.
- **Places stay put.** Files sit inside their folders. An edit moves nothing.

It reads TypeScript, JavaScript, Vue, Svelte, Astro, Python, Go, Rust, Java,
Kotlin, PHP, Ruby, C and C++, without setup.

![A project with 1,966 files, drawn as circles inside their folders](https://raw.githubusercontent.com/kwitosse/graphspotlight/main/apps/vscode/listing/project.jpg)

## Commands

| Command                          | What it does                                               |
| -------------------------------- | ---------------------------------------------------------- |
| Show Project Graph               | Opens the graph of the current folder.                     |
| Show What My Changes Could Reach | Starts with the files that Git reports as changed.         |
| Show in Project Graph            | Selects a file. Also in the menu of a file and of its tab. |

## Settings

| Setting                       | Default | Meaning                                                                        |
| ----------------------------- | ------- | ------------------------------------------------------------------------------ |
| `graphspotlight.maxFiles`     | 3000    | Files on one graph. A larger project starts with its largest folder that fits. |
| `graphspotlight.followEditor` | on      | Selects the file of the active editor.                                         |

## Privacy

The extension has no account, no telemetry and no network access of its own.
It reads the files of the folder and asks your local Git what changed. In a
folder that you do not trust, it does not start Git.

## Limits

- Imports are read from the text of each file. Ones that are put together while
  the code runs are missing, and so are aliases that only a bundler knows.
- "Could reach" follows imports. It does not know whether the changed line
  matters to the other file.
- A saved file updates the graph. Unsaved edits do not.
- Files that Git ignores, generated files and files over 400 KB are left out.

Built with [GraphSpotlight](https://graphspotlight.dev), an open source graph
library for TypeScript.
