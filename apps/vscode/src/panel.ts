import path from 'node:path'
import { Worker } from 'node:worker_threads'
import * as vscode from 'vscode'
import {
  isIgnored,
  isSettings,
  languageOf
} from '../../../examples/react/repo-map/src/choose-files'
import { createGit, listFiles, readChanges } from './git'
import type { FromView, Scope, Target, ToView } from './messages'
import { folderFor, type Read, type Request } from './project'
import type { FromWorker } from './worker'

/** The part of the built-in Git extension that is used here. */
interface GitExtension {
  getAPI(version: 1): {
    git: { path: string }
    getRepository(uri: vscode.Uri): {
      state: { onDidChange: vscode.Event<void> }
    } | null
  }
}

/** One graph for one folder of the workspace. */
export class ProjectPanel {
  readonly #folder: vscode.WorkspaceFolder
  readonly #panel: vscode.WebviewPanel
  readonly #worker: Worker
  readonly #parts: vscode.Disposable[] = []
  readonly onDidDispose: vscode.Event<void>

  #target: Target | null = null
  #scope: Scope = 'working'
  /** The part of the project on the graph. Null lets the map choose. */
  #part: string | null = null
  #lastColumn = vscode.window.activeTextEditor?.viewColumn
  #read: Read | null = null
  #isReady = false
  #isStale = false
  #run = 0
  #timer: NodeJS.Timeout | undefined
  #disposed = false

  constructor(
    context: vscode.ExtensionContext,
    folder: vscode.WorkspaceFolder,
    nonce: string
  ) {
    this.#folder = folder
    this.#worker = new Worker(
      context.asAbsolutePath(path.join('dist', 'worker.js')),
      { workerData: { root: folder.uri.fsPath } }
    )
    this.#worker.on('error', (error) => this.#fail(String(error)))
    const files = vscode.Uri.joinPath(context.extensionUri, 'dist', 'view')
    this.#panel = vscode.window.createWebviewPanel(
      'graphspotlight.project',
      `Graph: ${folder.name}`,
      {
        viewColumn: vscode.window.activeTextEditor
          ? vscode.ViewColumn.Beside
          : vscode.ViewColumn.Active
      },
      {
        enableScripts: true,
        localResourceRoots: [files],
        // Zoom and selection survive when another tab is in front.
        retainContextWhenHidden: true
      }
    )
    this.#panel.iconPath = vscode.Uri.joinPath(
      context.extensionUri,
      'media',
      'tab.svg'
    )
    this.onDidDispose = this.#panel.onDidDispose
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(folder, '**/*')
    )
    const changed = (uri: vscode.Uri) => {
      const at = this.toPath(uri)
      if (!isIgnored(at) && (languageOf(at) !== null || isSettings(at)))
        this.#refreshSoon()
    }
    this.#parts.push(
      this.#panel.onDidDispose(() => this.#close()),
      this.#panel.webview.onDidReceiveMessage((message: FromView) =>
        this.#receive(message)
      ),
      this.#panel.onDidChangeViewState(() => {
        if (this.#panel.visible && this.#isStale) this.#refreshSoon()
      }),
      watcher,
      watcher.onDidChange(changed),
      watcher.onDidCreate(changed),
      watcher.onDidDelete(changed),
      vscode.window.onDidChangeActiveTextEditor((editor) =>
        this.#follow(editor)
      ),
      vscode.workspace.onDidGrantWorkspaceTrust(() => void this.#refresh())
    )
    void gitExtension().then((git) => {
      const repository = git?.getRepository(folder.uri)
      if (repository && !this.#disposed)
        this.#parts.push(
          // A commit or another branch changes no open file.
          repository.state.onDidChange(() => this.#refreshSoon())
        )
    })
    this.#panel.webview.html = page(this.#panel.webview, files, nonce)
  }

  toPath(uri: vscode.Uri): string {
    return path
      .relative(this.#folder.uri.fsPath, uri.fsPath)
      .replaceAll(path.sep, '/')
  }

  show(target: Target) {
    this.#panel.reveal(undefined, false)
    if (this.#read) {
      this.#send({ type: 'target', target })
      this.#widen(target)
    } else this.#target = target
  }

  dispose() {
    this.#panel.dispose()
  }

  /** Shows another part when a file is not on this one. */
  #widen(target: Target) {
    const at = Array.isArray(target.show) ? target.show[0] : undefined
    const { map } = this.#read!
    if (!at || map.files.some((file) => file.path === at)) return
    const part = folderFor(map, at, maxFiles())
    if (part === null || part === map.folder) return
    this.#part = part
    this.#target = target
    void this.#refresh()
  }

  #receive(message: FromView) {
    switch (message.type) {
      case 'ready':
        this.#isReady = true
        void this.#refresh()
        break
      case 'open':
        void this.#open(message.path)
        break
      case 'folder':
        this.#part = message.folder
        void this.#refresh()
        break
      case 'scope':
        this.#scope = message.scope
        void this.#refresh()
        break
      case 'copy':
        void vscode.env.clipboard.writeText(message.paths.join('\n'))
        break
      case 'image':
        void this.#saveImage(message.url)
        break
      case 'reload':
        void this.#refresh()
    }
  }

  async #open(at: string) {
    // Only files of this project, whatever the view asks for.
    if (!this.#read?.map.files.some((file) => file.path === at)) return
    // Next to the graph: where the person last worked, or any other column.
    const own = this.#panel.viewColumn
    const others = vscode.window.tabGroups.all
      .map(({ viewColumn }) => viewColumn)
      .filter((column) => column !== own)
    const last = others.find((column) => column === this.#lastColumn)
    try {
      await vscode.window.showTextDocument(
        vscode.Uri.joinPath(this.#folder.uri, ...at.split('/')),
        {
          viewColumn: last ?? others[0] ?? vscode.ViewColumn.Beside,
          preserveFocus: true,
          preview: true
        }
      )
    } catch {
      void vscode.window.showWarningMessage(`${at} could not be opened.`)
    }
  }

  async #saveImage(url: string) {
    const start = 'data:image/png;base64,'
    if (!url.startsWith(start)) return
    const to = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.joinPath(
        this.#folder.uri,
        `${this.#folder.name}-graph.png`
      ),
      filters: { Images: ['png'] }
    })
    if (to)
      await vscode.workspace.fs.writeFile(
        to,
        Buffer.from(url.slice(start.length), 'base64')
      )
  }

  #follow(editor: vscode.TextEditor | undefined) {
    if (!editor || editor.document.uri.scheme !== 'file') return
    this.#lastColumn = editor.viewColumn
    if (!settings().get('followEditor', true)) return
    const at = this.toPath(editor.document.uri)
    if (this.#read?.map.files.some((file) => file.path === at))
      this.#send({ type: 'active', path: at })
  }

  #refreshSoon() {
    this.#isStale = true
    if (!this.#panel.visible) return
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.#refresh(), 350)
  }

  async #refresh() {
    if (!this.#isReady || this.#disposed) return
    clearTimeout(this.#timer)
    this.#isStale = false
    const run = ++this.#run
    try {
      const git = await this.#git()
      const [listed, changes] = git
        ? await Promise.all([listFiles(git), readChanges(git, this.#scope)])
        : [null, null]
      if (run !== this.#run) return
      const request = { listed, folder: this.#part, maxFiles: maxFiles() }
      const read = await this.#ask(run, request)
      // A newer run is on its way.
      if (run !== this.#run || this.#disposed) return
      if (!read) {
        this.#fail(
          `${this.#folder.name} has no code in a language this graph can read.`
        )
        return
      }
      const target = this.#target
      this.#target = null
      this.#read = read
      this.#send({ type: 'project', project: { ...read, changes }, target })
      if (target) this.#widen(target)
    } catch (error) {
      if (run === this.#run)
        this.#fail(error instanceof Error ? error.message : String(error))
    }
  }

  #ask(run: number, request: Request): Promise<Read | null> {
    return new Promise((done, fail) => {
      const listen = (message: FromWorker) => {
        if (message.id !== run) return
        if (message.type === 'progress') {
          if (run === this.#run && !this.#read)
            this.#send({
              type: 'reading',
              name: this.#folder.name,
              read: message.read,
              all: message.all
            })
          return
        }
        this.#worker.off('message', listen)
        if (message.type === 'done') done(message.result)
        else fail(new Error(message.text))
      }
      this.#worker.on('message', listen)
      this.#worker.postMessage({ id: run, request })
    })
  }

  /** A repository can hold settings that start programs, so trust comes first. */
  async #git() {
    if (!vscode.workspace.isTrusted) return null
    const command = (await gitExtension())?.git.path ?? 'git'
    return createGit(command, this.#folder.uri.fsPath)
  }

  #fail(text: string) {
    this.#send({ type: 'failed', text })
  }
  #send(message: ToView) {
    if (!this.#disposed) void this.#panel.webview.postMessage(message)
  }
  #close() {
    this.#disposed = true
    clearTimeout(this.#timer)
    void this.#worker.terminate()
    for (const part of this.#parts) part.dispose()
  }
}

const settings = () => vscode.workspace.getConfiguration('graphspotlight')
const maxFiles = () =>
  Math.min(10_000, Math.max(50, settings().get('maxFiles', 3000)))

async function gitExtension() {
  const extension = vscode.extensions.getExtension<GitExtension>('vscode.git')
  try {
    return (await extension?.activate())?.getAPI(1) ?? null
  } catch {
    // Git is switched off or not installed.
    return null
  }
}

function page(webview: vscode.Webview, files: vscode.Uri, nonce: string) {
  const at = (name: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(files, name)).toString()
  // Nothing can be sent anywhere: `default-src 'none'` covers connections.
  const policy = [
    `default-src 'none'`,
    `script-src 'nonce-${nonce}'`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `img-src data: blob:`
  ].join('; ')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${policy}" />
    <meta name="viewport" content="width=device-width" />
    <link rel="stylesheet" href="${at('view.css')}" />
    <title>Project graph</title>
  </head>
  <body>
    <div id="root"></div>
    <script nonce="${nonce}" src="${at('view.js')}"></script>
  </body>
</html>`
}
