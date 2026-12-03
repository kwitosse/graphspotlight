"""Summarize complete physical comparisons. Retain trials and distinct memory scopes."""
import hashlib, json, math, sys
from pathlib import Path
from statistics import median

def q(xs,p):
    return sorted(xs)[math.ceil(len(xs)*p)-1]

def describe(values):
    return {"p50":round(median(values),2),"p95":round(q(values,.95),2),"min":round(min(values),2),"max":round(max(values),2)}

def summarize(file):
    raw=Path(file).read_bytes()
    run=json.loads(raw)
    assert run.get('status')=='passed' and not run.get('error')
    assert run['warmup']==3 and run['repetitions']==21
    summaries=[]
    for n in [100,500,1000]:
        for kind,backs in [('renderer',['canvas','webgl']),('layout',['cpuMain','cpuWorker','gpu'])]:
            for backend in backs:
                rows=[r for r in run['rows'] if r['kind']==kind and r['backend']==backend and r['n']==n and r['sample']>=0]
                assert sorted(x['sample'] for x in rows)==list(range(21))
                info={'kind':kind,'nodes':n,'backend':backend,'n':len(rows)}
                if kind=='renderer':
                    for op in ['pan','zoom']:
                        for key in ['renderP95Ms','renderAndSyncP95Ms','frameIntervalP95Ms']:
                            info[op+'_'+key]=describe([row['data'][op][key] for row in rows])
                    info['firstRenderMs']=describe([row['data']['firstRenderMs'] for row in rows])
                else:
                    for key in ['elapsedMs','meanEdgeLength','boundsDiagonal']:
                        info[key]=describe([row['data'][key] for row in rows])
                    info['positionHash']=rows[0]['data']['positionHash']
                    assert len({r['data']['positionHash'] for r in rows})==1
                    stages=rows[0]['data'].get('stages',{})
                    info['stages']={k:describe([r['data']['stages'][k] for r in rows]) for k in stages if isinstance(stages[k],(int,float))}
                info['afterHeapMiB']=describe([row['after']['usedSize']/2**20 for row in rows])
                info['sampledGpuProcessPeakRssMiB']=describe([row['sampledGpuProcessPeakRssBytes']/2**20 for row in rows])
                summaries.append(info)
    return {'file':Path(file).name,'sha256':hashlib.sha256(raw).hexdigest(),'families':run['provenance'],
      'browser':run['browser'],'node':run['node'],'macOS':run['os'],'gl':run['graphics']['glRenderer'],
      'load1min':describe([s['loadavg'][0] for s in run['load']]),'systemBusyPct':describe([s['cpuBusyPercent'] for s in run['load'] if s['cpuBusyPercent'] is not None]),
      'cpuBaseline':run['cpuBaseline'],'warmup':run['warmup'],'repetitions':run['repetitions'],
      'seed':run['graphSeed'],'solverSeed':run['forceSeed'],'forceIterations':run['layoutIterations'],
      'viewport':run['viewport'],'lifecycleVerified':True,'cases':summaries}

out=Path(sys.argv[1])
runs=[summarize(file) for file in sys.argv[2:]]
if len(runs)>1:
    assert all(r['families']==runs[0]['families'] and r['gl']==runs[0]['gl'] and r['browser']==runs[0]['browser'] for r in runs)
out.write_text(json.dumps({'runs':runs},indent=2)+'\n')
print('Complete',len(runs),'x 15 conditions; raw SHA-256 and memory scopes preserved.')
