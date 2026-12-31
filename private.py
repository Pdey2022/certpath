import os, json, sqlite3, uuid, time, subprocess, tempfile, sys
from urllib.request import Request,urlopen
from pathlib import Path
account='ef67137c4d1556f7f51f1cb3f1f420f3'
src='c52e398f-4280-40a6-8244-854186dc6ef2'
dst='e226fc3d-2277-4632-84e7-a7c795ed7131'
def api(db,sql=None):
    if sql: assert sql.startswith(('SELECT','WITH','PRAGMA'))
    req=Request(f'https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{db}'+('/query' if sql else ''),json.dumps(dict(sql=sql)).encode() if sql else None,{'Authorization':'Bearer '+os.environ['CLOUDFLARE_API_TOKEN'],'Content-Type':'application/json'})
    with urlopen(req,timeout=45) as res: data=json.load(res)
    assert data['success']
    r=data['result']
    if not sql:return r
    assert len(r)==1 and r[0]['success']
    return r[0]['results']
def pages(db,q):
    return sum((api(db,q+f' LIMIT 100 OFFSET {i}') for i in range(0,1400,100)),[])
def run():
    for db,name in [(src,'certpath-learner-staging'),(dst,'certpath-pilot')]:
        meta=api(db)
        assert meta['uuid']==db and meta['name']==name
    print('Database identities confirmed')
    [staff]=api(dst,"SELECT user_id FROM staff_roles WHERE role='global_admin' AND active=1")
    actor=staff['user_id']
    assert api(dst,'SELECT count(*) AS n FROM certifications')==[{'n':0}]
    cte=Path('tools/cissp-import-driver/private-rehearsal.sql').read_text().split('WITH eligible')[1].split('SELECT count(*) AS candidates')[0]
    cte='WITH eligible'+cte.replace('SELECT q.question_key','SELECT r.id AS rid,q.question_key')
    query="""SELECT q.question_key,r.id,r.certification_id,r.exam_version_id,r.question_id,r.domain_id,r.topic_id,r.item_type,r.stem,r.difficulty,r.source_reference,r.license_reference,a.option_key,a.option_order,a.option_text,a.is_correct,a.explanation
    FROM eligible e JOIN question_revisions r ON r.id=e.rid JOIN questions q ON q.id=r.question_id JOIN answer_options a ON a.question_revision_id=r.id
    WHERE EXISTS (SELECT 1 FROM content_reviews cr WHERE cr.question_revision_id=r.id AND cr.decision='approved')
    ORDER BY q.question_key,a.option_order"""
    assert api(src,cte+'SELECT count(*) AS n FROM eligible')==[{'n':348}]
    items=pages(src,cte+query)
    assert len(items)==1392 and [len({r[k] for r in items}) for k in ['question_key','id','domain_id','topic_id','exam_version_id']]==[348,348,8,24,1]
    now=int(time.time()*1000)
    uid=lambda:str(uuid.uuid4())
    reason='Private owner rehearsal only. Preserve staging publication and original content IDs.'
    lines=[]
    def value(v):
        if v is None:return 'NULL'
        if type(v)==int:return str(v)
        assert isinstance(v,str) and chr(0) not in v
        return "CAST(X'"+v.encode().hex()+"' AS TEXT)"
    def add(t,**row):
        lines.append('INSERT INTO '+t+' ('+','.join(row)+') VALUES ('+','.join(map(value,row.values()))+');')
    def create(t,**row):
        op=uid()
        if t!='certifications':row['creation_reason']=reason
        add(t,**row,created_by_user_id=actor,created_operation_id=op,created_at=now)
        return op
    checks=[]
    for t,cols,k in [('certifications','id,slug,display_name','certification_id'),('exam_versions','id,certification_id,version_key,title,syllabus_reference,effective_from,effective_until','exam_version_id'),('domains','id,certification_id,exam_version_id,domain_key,title,meaning,display_order','domain_id'),('topics','id,certification_id,exam_version_id,domain_id,topic_key,title,meaning,display_order','topic_id')]:
        ids={r[k] for r in items}
        q='SELECT '+cols+' FROM '+t+' WHERE id IN ('+','.join(map(value,ids))+') ORDER BY id'
        rows=api(src,q)
        assert len(rows)==len(ids)
        checks.append((q,rows))
        for row in rows:create(t,**row)
    for i in range(0,len(items),4):
        group=items[i:i+4]
        r=group[0]
        cid,rid,qid=r['certification_id'],r['id'],r['question_id']
        assert all(a['id']==rid for a in group) and sum(a['is_correct'] for a in group)==1
        op=create('questions',id=qid,certification_id=cid,question_key=r['question_key'],lock_version=0)
        rev=uid()
        keys='option_key option_order option_text is_correct explanation'.split()
        for a in group:add('question_option_construction',operation_id=rev,question_id=qid,question_operation_id=op,requires_provenance=0,**{k:a[k] for k in keys})
        add('question_revisions',**{k:v for k,v in r.items() if k not in keys+['question_key']},revision_number=1,base_lock_version=0,authored_by_user_id=actor,created_operation_id=rev,created_at=now)
        lines.append("DELETE FROM question_option_construction WHERE operation_id="+value(rev)+";")
        add('question_revision_events',id=uid(),certification_id=cid,question_revision_id=rid,sequence_number=2,event_type='submitted',actor_user_id=actor,operation_id=uid(),reason=reason,occurred_at=now)
        add('content_reviews',id=uid(),certification_id=cid,question_revision_id=rid,reviewer_user_id=actor,decision='approved',notes='Carried forward staging approval for private rehearsal only. No new editorial review.',operation_id=uid(),reviewed_at=now)
        add('exam_version_questions',certification_id=cid,exam_version_id=r['exam_version_id'],question_id=qid,question_revision_id=rid,publication_state='published',lock_version=1,changed_by_user_id=actor,changed_operation_id=uid(),reason=reason,changed_at=now)
    print('Source checks passed')
    local=sqlite3.connect(':memory:')
    local.row_factory=sqlite3.Row
    local.execute('PRAGMA foreign_keys=ON')
    files=sorted(Path('db/migrations').glob('*.sql'))
    assert len(files)==34
    for f in files:local.executescript(f.read_text())
    local.execute('INSERT INTO users(id,created_at,updated_at) VALUES(?,?,?)',(actor,now,now))
    sql='\n'.join(lines)+'\n'
    local.executescript(sql)
    assert [dict(x) for x in local.execute(cte+query)]==items and not list(local.execute('PRAGMA foreign_key_check'))
    print('SQLite rehearsal passed')
    with tempfile.TemporaryDirectory() as d:
        p=Path(d)/'private.sql'
        p.write_text(sql)
        config=Path(d)/'wrangler.toml'
        config.write_text(f'name="private-import"\ncompatibility_date="2025-01-01"\n[[d1_databases]]\nbinding="DB"\ndatabase_name="certpath-pilot"\ndatabase_id="{dst}"\n')
        result=subprocess.run(['node','node_modules/wrangler/bin/wrangler.js','d1','execute','certpath-pilot','--config',str(config),'--remote','--yes','--file',str(p)],capture_output=True,stdin=subprocess.DEVNULL)
        assert result.returncode==0
    for q,rows in checks:assert api(dst,q)==rows
    assert pages(dst,cte+query)==items
    assert api(dst,'SELECT count(*) AS n FROM questions')==[{'n':348}]
    assert not api(dst,'PRAGMA foreign_key_check')
    print('Verified 348 sealed items and 1392 options, 8 domains, 24 topics')
try:run()
except Exception as e:
    import traceback
    print(type(e).__name__,getattr(e,'code',''),[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename==__file__])
    sys.exit(1)
