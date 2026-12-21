# python3 scripts/check/record_live.py: records 10 minutes of the live feed to traffic.jsonl, for scripts/check/motion.mjs
import json,time,urllib.request
out=open('traffic.jsonl','w'); t0=time.time()
while time.time()-t0<600:
    t=time.time()
    try:
        d=json.load(urllib.request.urlopen(urllib.request.Request('https://www.jfkdiorama.com/api/live',headers={'User-Agent':'Mozilla/5.0 jfk-diorama check'}),timeout=8))
        out.write(json.dumps({'t':time.time(),'cap':d['captured'],'ac':[a for a in d['aircraft'] if not a.get('remembered')]})+'\n'); out.flush()
    except Exception as e: print(e,flush=True)
    time.sleep(max(0,3-(time.time()-t)))
