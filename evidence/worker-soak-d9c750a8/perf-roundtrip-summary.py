import hashlib,json,math,sys
from pathlib import Path
from statistics import median
src,out=map(Path,sys.argv[1:])
raw=src.read_bytes()
records=[json.loads(l) for l in raw.splitlines()]
first,last=records[0],records[-1]
assert last.get('complete') and last['seconds']>=first['targetSeconds']
m=[r for r in records if 'layoutMs' in r]
d=[r for r in records if r.get('label')=='disposed']
assert len(m)==len(d)==first['targetSeconds']//first['periodSeconds']
assert len({r['hash'] for r in m})==1
assert not last['errors'] and last['workers']['closed']==2*len(m)
assert all(r['dom']['jsEventListeners']==0 and r['activeWorkers']==0 for r in d)
def stats(xs):
 return {'median':round(median(xs),3),'p95':round(sorted(xs)[math.ceil(.95*len(xs))-1],3),'min':min(xs),'max':max(xs)}
heap=[r['heap']['usedSize'] for r in d]
res={'sha256':hashlib.sha256(raw).hexdigest(),'seconds':last['seconds'],'browser':first['browser'],'fixtureSha256':m[0]['hash'],'cycles':len(m),'workers':last['workers'],'errors':last['errors'],'layoutMs':stats([r['layoutMs'] for r in m]),'requestAckRoundTripMs':stats([r['requestRoundTripMs'] for r in m]),'commandResultRoundTripMs':stats([r['resultRoundTripMs'] for r in m]),'disposedPostGcUsedHeapBytes':{'first':heap[0],'last':heap[-1],**stats(heap)},'disposedPostGcDomNodes':stats([r['dom']['nodes'] for r in d]),'endState':d[-1]['owned'],'activeWorkersAfterEveryDispose':0,'listenersAfterEveryDispose':0,'scope':'Both endpoints of each echo round trip are observed with performance.now() on the page; the response includes an ACK or command. CDP forces GC before memory checkpoints.'}
out.write_text(json.dumps(res,indent=2)+'\n')
print(json.dumps(res))
