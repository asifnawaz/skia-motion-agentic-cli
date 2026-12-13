"""Compare real SurfaceView presentation, not JS callback FPS."""
import json, re, statistics, sys
from pathlib import Path

def playback(dir):
    log=(dir/'app.log').read_text()
    begin=re.search(r"^(\d+\.\d+).*?'STREAM_START', 'fast', 1,",log,re.M)
    end=re.search(r"^(\d+\.\d+).*?'STREAM_END', 'fast', 1,",log,re.M)
    if not begin or not end or re.search(r"'STREAM_(?:STALL|ERROR)'",log): raise ValueError(f'invalid run: {dir}')
    def ns(t): return round(float(t)*1e9)
    lo,hi=ns(begin[1]),ns(end[1])
    seams=[ns(m[1]) for m in re.finditer(r"^(\d+\.\d+).*?'STREAM_SEAM',",log,re.M)]
    rows={}
    for f in dir.glob('latency-*.tsv'):
        for line in f.read_text().splitlines()[1:]:
            v=line.split()
            if len(v)!=3: continue
            d,p,r=map(int,v)
            if lo<=p<=hi and all(0<x<2**63-1 for x in (d,p,r)):
                assert p not in rows or rows[p]==(d,p,r)
                rows[p]=(d,p,r)
    assert len(rows)>=int((hi-lo)*30e-9*.87), (dir,len(rows))
    rows=sorted(rows.values(),key=lambda v:v[1])
    intervals=[(b[1]-a[1])/1e6 for a,b in zip(rows,rows[1:])]
    gaps=[]
    for a,b in zip(rows,rows[1:]):
        d,p,r=[(y-x)/1e6 for x,y in zip(a,b)]
        if p<49.5:continue
        # A regular submission/ready cadence followed by a wider presentation
        # interval. Do not call this a proven HAL fault or an exact deadline test.
        kind='after-ready' if 15<=d<=43 and 15<=r<=43 else 'producer-or-gpu' if d>43 or r>43 else 'ambiguous'
        near=any(a[1]-33_333_333<=s<=b[1]+33_333_333 for s in seams)
        gaps.append(dict(at_ms=round((b[1]-lo)/1e6,1),p=round(p,2),q=round(d,2),ready=round(r,2),kind=kind,near_seam=near))
    return dict(path=str(dir),frames=len(rows),gaps=len(gaps),near_seam=sum(x['near_seam'] for x in gaps),
                startup_gaps=sum(x['at_ms']<=500 for x in gaps),max_ms=round(max(intervals),2),
                p99_ms=round(statistics.quantiles(intervals,n=100,method='inclusive')[98],2),detail=gaps)
if __name__=='__main__': print(json.dumps([playback(Path(s)) for s in sys.argv[1:]],indent=2))
