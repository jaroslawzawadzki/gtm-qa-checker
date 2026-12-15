import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { antwort } from './ki-fixture.mjs';
const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
const trigger = {art:'trigger_anlegen',typ:'customEvent',name:'ce - view_item',ereignis:'view_item',schluessel:'t1'};
const tag = {art:'tag_anlegen',typ:'gaawe',name:'GA4 - view_item',ereignis:'view_item',pausiert:true,
  ausloeser:{art:'neu',wert:'t1'},beleg:'view_item gesehen.',felder:[
    {feld:'eventName',art:'text',wert:'view_item'},{feld:'measurementIdOverride',art:'variable',wert:'{{Ziel}}'}]};
const auftrag = {container:'GTM-TEST',accountId:'1',containerId:'2',workspaceId:'3',kennung:'v1',schritte:[trigger,tag],ereignisse:['view_item']};
const aufbau = {art:'web',trigger:[],tags:[],variablen:[{name:'Ziel'}]};

function fake(opt={}) {
  const posts=[], logs=[], objects=new Map();
  let gate=0;
  const deps={
    clientId:()=> 'demo', token:async()=> 'demo', uuid:()=>String(logs.length),
    hubLesen:async()=>({ki_schreiben:true,ki_element_anlegen:++gate !== opt.block}),
    protokoll:async a=>{ logs.push(a);return {ok:!opt.logFails}; },
    http:async(method,url,_,body)=>{
      const path = new URL(url).pathname.split('/containers/2')[1];
      if (path==='') return {status:200,body:{usageContext:['web'],publicId:auftrag.container}};
      assert.match(path,/^\/workspaces\/3\/(tags|triggers|variables)(\/\d+)?$/);
      if(method==='POST'){
        posts.push(body);
        const key=path.endsWith('tags')?'tagId':'triggerId';
        const result={...structuredClone(body),[key]:String(posts.length)};
        objects.set(path+'/'+posts.length,result);
        return {status:200,body:result};
      }
      assert.equal(method,'GET');
      if (path.endsWith('variables')) return {status:200,body:{variable:[{name:'Ziel',type:'c'}]}};
      if (opt.taken && path.endsWith('triggers')) return {status:200,body:{trigger:[{name:trigger.name}]}};
      if (opt.changed && path.endsWith('triggers/1') && logs.length===3) return {status:200,body:{type:'pageview'}};
      return {status:200,body:objects.get(path)??{}};
    }
  };
  return {posts,logs,run:(a=auftrag)=>qa.legeElementeAn(a,deps)};
}
test('full definition and ordered steps survive the Hub reply and are locked by default',()=>{
  const r=antwort();
  r.quellen.ereignisse_in_datenschicht=auftrag.ereignisse;
  r.einschaetzung.vorschlaege[0].schritte=auftrag.schritte;
  const g=qa.leseKiAntwort(r,aufbau);
  assert.equal(g.ok,true,g.grund);
  const v=g.antwort.einschaetzung.vorschlaege[0];
  assert.deepEqual(v.schritte,auftrag.schritte);
  const k={aufbau,arbeitsbereich:true,schreibenAn:true,ereignisse:auftrag.ereignisse};
  assert.equal(qa.pruefeKiVorschlag(v,k).haken,false);
  assert.equal(qa.pruefeKiVorschlag(v,{...k,elementAnlegen:true}).haken,true);
  const lines=qa.bestaetigenZeilen({quelle:'claude',aktion:{art:'vorschlag',v}},{});
  assert.equal(lines.length,2);
  assert.match(lines[0],/customEvent.*t1.*view_item/);
  assert.match(lines[1],/gaawe.*t1.*eventName.*measurementIdOverride.*Ziel/);
});
test('create and verify trigger before paused tag with actual trigger id',async()=>{
  const f=fake();
  assert.deepEqual(await f.run(),{ok:true,fertig:2});
  assert.equal(f.posts[1].paused,true);
  assert.deepEqual(f.posts[1].firingTriggerId,['1']);
  assert.deepEqual(f.logs.map(x=>[x.p_ki_kennung,x.p_schritt]),[['v1/1','beabsichtigt'],['v1/1','geschrieben'],['v1/2','beabsichtigt'],['v1/2','geschrieben']]);
});
test('reject unsafe or unpaired steps before first creation',async()=>{
  for(const a of [{ereignisse:[]},{schritte:[trigger]},{schritte:[trigger,{...tag,pausiert:false}]},{schritte:[trigger,{...tag,typ:'html'}]},{schritte:[{...trigger,typ:'pageview'},tag]},{workspaceId:'../x'}]){
    const f=fake();
    assert.equal((await f.run({...auftrag,...a})).ok,false);
    assert.equal(f.posts.length,0);
  }
});
test('fresh gate, complete name check, journal and changed trigger stop the next write',async()=>{
  for(const [opt,count] of [[{block:1},0],[{taken:true},0],[{logFails:true},0],[{block:2},1],[{changed:true},1]]){
    const f=fake(opt);
    assert.equal((await f.run()).ok,false,JSON.stringify(opt));
    assert.equal(f.posts.length,count);
  }
});
