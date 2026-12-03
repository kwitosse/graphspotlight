from hashlib import sha256
import json
from pathlib import Path
import sys
import tarfile

root = Path(sys.argv[1]).resolve()
manifest = (root / 'provenance.json').read_bytes()
assert sha256(manifest).hexdigest() == 'da35fc2a65920385f27bde08a7ee8de750dff7c8460b76f36a193975616d702a'
checked = 0
for row in json.loads(manifest)['packages']:
    name = row['name']
    archive = root / 'tarballs' / (name[1:].replace('/', '-') + '-' + row['version'] + '.tgz')
    assert sha256(archive.read_bytes()).hexdigest() == row['sha256'], name
    package = (root / 'node_modules' / name).resolve()
    assert package.is_relative_to(root / 'node_modules'), name
    with tarfile.open(archive, 'r:gz') as tar:
        for member in tar:
            if not member.isfile(): continue
            path = Path(member.name).relative_to('package')
            if path != Path('package.json') and path.suffix not in ('.js', '.mjs', '.cjs'): continue
            installed = (package / path).resolve()
            assert installed.is_relative_to(package) and installed.read_bytes() == tar.extractfile(member).read(), member.name
            checked += 1
print(json.dumps({'checkedEntries': checked, **json.loads(manifest)}))
