import { randomBytes } from 'node:crypto'
import path from 'node:path'
import * as vscode from 'vscode'
import { ProjectPanel } from './panel'

export function activate(context: vscode.ExtensionContext) {
  const panels = new Map<string, ProjectPanel>()

  async function open(uri?: vscode.Uri): Promise<ProjectPanel | null> {
    const folder = await pickFolder(uri)
    if (!folder) return null
    const key = folder.uri.toString()
    let panel = panels.get(key)
    if (!panel) {
      panel = new ProjectPanel(context, folder, randomBytes(16).toString('hex'))
      panels.set(key, panel)
      panel.onDidDispose(() => panels.delete(key))
    }
    return panel
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('graphspotlight.showProject', async () =>
      (await open())?.show({ show: 'project' })
    ),
    vscode.commands.registerCommand('graphspotlight.showChanges', async () =>
      (await open())?.show({ show: 'changes' })
    ),
    vscode.commands.registerCommand(
      'graphspotlight.showFile',
      async (uri?: vscode.Uri) => {
        const file = uri ?? vscode.window.activeTextEditor?.document.uri
        if (!file) return
        const panel = await open(file)
        panel?.show({ show: [panel.toPath(file)] })
      }
    ),
    { dispose: () => panels.forEach((panel) => panel.dispose()) }
  )
}

async function pickFolder(
  uri?: vscode.Uri
): Promise<vscode.WorkspaceFolder | undefined> {
  const at = uri ?? vscode.window.activeTextEditor?.document.uri
  const around = at && vscode.workspace.getWorkspaceFolder(at)
  if (around) return around
  if (uri) {
    void vscode.window.showInformationMessage(
      `${path.basename(uri.fsPath)} is not in an open folder.`
    )
    return undefined
  }
  const folders = vscode.workspace.workspaceFolders ?? []
  if (folders.length > 1) return vscode.window.showWorkspaceFolderPick()
  if (folders.length === 0)
    void vscode.window.showInformationMessage(
      'Open a folder first. The graph shows the files inside it.'
    )
  return folders[0]
}
