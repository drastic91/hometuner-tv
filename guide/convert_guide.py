#!/usr/bin/env python3
"""Convert HDHomeRun XMLTV to the app's guide JSON. No external dependencies."""
import argparse, datetime as dt, json, re, shutil, xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

def parse_date(raw):
    m=re.match(r'^(\d{14})(?:\s*([+-]\d{4}))?',raw or '')
    if not m:return None
    d=dt.datetime.strptime(m.group(1),'%Y%m%d%H%M%S')
    if m.group(2):
        z=m.group(2); minutes=(int(z[1:3])*60+int(z[3:]))*(1 if z[0]=='+' else -1)
        d=d.replace(tzinfo=dt.timezone(dt.timedelta(minutes=minutes)))
    else:d=d.replace(tzinfo=dt.timezone.utc)
    return d.astimezone(dt.timezone.utc)

def val(el,tag):
    n=el.find(tag)
    return (n.text or '').strip() if n is not None else ''

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--xml',default='hdhomerun_guide.xml')
    p.add_argument('--lineup',required=True)
    p.add_argument('--output',default='guide_hdhomerun.json')
    p.add_argument('--days',type=int,default=2)
    a=p.parse_args()
    if a.lineup.startswith('http'):
        with urlopen(a.lineup,timeout=20) as r:lineup=json.load(r)
    else:lineup=json.loads(Path(a.lineup).read_text())
    tuner={str(c['GuideNumber']).strip():c for c in lineup if c.get('GuideNumber')}
    ids=defaultdict(list); names={}; programmes=defaultdict(list)
    now=dt.datetime.now(dt.timezone.utc); horizon=now+dt.timedelta(days=a.days)
    # XMLTV display-name values commonly include '10.1 WCAUDT', '10.1', etc.
    with open(a.xml,'rb') as f:
        for _,el in ET.iterparse(f,events=('end',)):
            if el.tag=='channel':
                cid=el.get('id',''); display=[(x.text or '').strip() for x in el.findall('display-name')]
                names[cid]=display
                nums=set()
                for s in display:
                    m=re.match(r'^(\d{1,3}\.\d{1,2})(?:\s|$)',s)
                    if m:nums.add(m.group(1))
                for n in nums:ids[n].append(cid)
            elif el.tag=='programme':
                cid=el.get('channel',''); start=parse_date(el.get('start'));end=parse_date(el.get('stop'))
                if start and end and end>now and start<horizon and end>start:
                    programmes[cid].append({'start':start.isoformat().replace('+00:00','Z'),'end':end.isoformat().replace('+00:00','Z'),'title':val(el,'title') or 'Untitled program','subtitle':val(el,'sub-title'),'description':val(el,'desc'),'category':val(el,'category')})
            # Clear only complete channel/programme nodes. Clearing child nodes
            # early destroys display-name and programme text before parent parsing.
            if el.tag in ('channel', 'programme'):
                el.clear()
    channels=[];missing=[];ambiguous=[];count=0
    for number,row in tuner.items():
        matches=ids.get(number,[])
        c={'number':number,'name':row.get('GuideName',''),'xmltv_id':None,'match_status':'unmatched','programmes':[]}
        if len(matches)==1:
            cid=matches[0];c.update(xmltv_id=cid,match_status='verified',source='HDHomeRun',guide_name=' / '.join(names[cid]),programmes=sorted(programmes[cid],key=lambda x:x['start']))
            count+=1
        elif len(matches)>1:
            c['match_note']='Multiple XMLTV channels claim this number: '+', '.join(matches)
            ambiguous.append(number)
        else:missing.append(number)
        channels.append(c)
    out={'generated_at':now.isoformat().replace('+00:00','Z'),'source':['HDHomeRun official XMLTV'],'channel_count':len(channels),'matched_count':count,'channels':channels,'unmatched':[c['number']+' '+c['name'] for c in channels if c['match_status']=='unmatched']}
    target=Path(a.output)
    if target.exists():shutil.copy2(target,str(target)+'.bak')
    target.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print('Saved:',target)
    print('Tuner channels:',len(tuner),'| Unique guide matches:',count,'| Unmatched:',len(missing),'| Ambiguous:',len(ambiguous))
    print('Programs:',sum(len(c['programmes']) for c in channels))
    print('Unmatched numbers:',', '.join(missing) or 'none')
    if ambiguous:print('Ambiguous numbers:',', '.join(ambiguous))
if __name__=='__main__':main()
