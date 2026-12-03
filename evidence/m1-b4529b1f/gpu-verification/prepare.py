import hashlib
import json
import shutil
import sys
from pathlib import Path

evidence = Path(__file__).resolve().parent
source = evidence.parent / 'candidate-main'
candidate = Path(sys.argv[1]).resolve()
target = Path(sys.argv[2]).resolve()
target.mkdir(parents=True, exist_ok=False)
m = json.loads((candidate / 'candidate.json').read_text())
packages = {}
records = []
wanted = {'core', 'engine', 'layouts', 'interactions', 'renderer', 'renderer-webgl', 'layout-webgl', 'layer-density'}
for package in m['packages']:
    if package['name'].split('/')[1] not in wanted:
        continue
    archive = candidate / package['file']
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    assert digest == package['sha256'], package['name']
    local = target / 'tarballs' / archive.name
    local.parent.mkdir(exist_ok=True)
    shutil.copyfile(archive, local)
    packages[package['name']] = 'file:./tarballs/' + archive.name
    records.append({'name': package['name'], 'version': package['version'], 'sha256': digest})
assert len(packages) == len(wanted)
(target / 'provenance.json').write_text(json.dumps({'revision': m['revision'], 'packages': records}, indent=2))
(target / 'package.json').write_text(json.dumps({'name': 'private-gpu-smoke', 'private': True, 'type': 'module', 'dependencies': packages}, indent=2))
(target / 'pnpm-workspace.yaml').write_text('nodeLinker: isolated\nhoist: false\nstrictPeerDependencies: true\nautoInstallPeers: false\noverrides:\n' + ''.join(f'  "{key}": "{value}"\n' for key, value in packages.items()))
for page in ['renderer-comparison', 'layout-comparison']:
    src = source / 'examples/performance' / page
    dest = target / 'performance' / page
    shutil.copytree(src/'src', dest/'src')
    (dest/'index.html').write_text((src/'index.html').read_text().replace('src="/src/main.ts"', 'src="./src/main.ts"'))
fixture = Path('performance/medium-graph/src/fixture.ts')
(target / fixture).parent.mkdir(parents=True)
shutil.copyfile(source / 'examples' / fixture, target / fixture)
shutil.copyfile(evidence / 'lifecycle.js', target / 'lifecycle.js')
(target / 'index.html').write_text('<!doctype html><meta charset="utf-8"><div id="host" style="width:640px;height:480px"></div><script type="module" src="./lifecycle.js"></script>')


(target / 'cpu-only.js').write_text("import { createForceLayout } from '@graphspotlight/layouts'; import { CanvasGraphRenderer } from '@graphspotlight/renderer'; globalThis.cpuBaseline = { createForceLayout, CanvasGraphRenderer };")
