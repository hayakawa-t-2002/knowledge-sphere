import importlib.util,json,os,tempfile,threading,unittest,urllib.request,urllib.error
from pathlib import Path

class KnowledgeAPI(unittest.TestCase):
 def test_persistence_fallback_and_validation(self):
  with tempfile.TemporaryDirectory() as tmp:
   os.environ['KNOWLEDGE_DATA_DIR']=tmp
   spec=importlib.util.spec_from_file_location('knowledge',Path(__file__).resolve().parents[1]/'backend/server.py')
   m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);m.initialize_database()
   # Deterministic offline test: do not use the tester's Ollama or embeddings.
   m.json_request=lambda *a,**k: (_ for _ in ()).throw(OSError('offline test'))
   server=m.ThreadingHTTPServer(('127.0.0.1',0),m.KnowledgeRequestHandler)
   thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
   base=f'http://127.0.0.1:{server.server_port}'
   def post(path,data):
    return json.load(urllib.request.urlopen(urllib.request.Request(base+path,data=json.dumps(data).encode(),headers={'Content-Type':'application/json'})))
   try:
    items=[{'id':'cs','name':'コンピュータサイエンス','currentRank':2,'targetRank':4,'category':'その他','subcategory':'その他'}, {'id':'cv','name':'コンピュータビジョン','currentRank':1,'targetRank':3,'category':'その他','subcategory':'その他'}]
    saved=post('/api/nodes/sync',{'items':items});self.assertEqual(len(saved['items']),2)
    proposal=post('/api/world/reanalyze',{})
    self.assertIn('local-rule-fallback',json.dumps(proposal))
    self.assertIn('情報科学',json.dumps(proposal,ensure_ascii=False))
    unchanged=json.load(urllib.request.urlopen(base+'/api/nodes'))
    self.assertTrue(all(item['category']=='その他' for item in unchanged['items']))
    with self.assertRaises(urllib.error.HTTPError) as cm:post('/api/nodes/sync',{'items':[{'name':'bad','currentRank':9}]})
    self.assertEqual(cm.exception.code,400)
    self.assertEqual(len(json.load(urllib.request.urlopen(base+'/api/nodes'))['items']),2)
   finally:server.shutdown();server.server_close();thread.join()

if __name__=='__main__':unittest.main()
