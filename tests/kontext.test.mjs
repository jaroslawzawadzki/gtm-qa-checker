import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const bundle = pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs'));
let instance = 0;
async function tab(t) {
  const qa = await import(bundle.href + '?tab=' + ++instance);
  qa.setLang('de');
  const element = () => ({
    children: [], style: {}, events: {},
    addEventListener(name, fn) { this.events[name] = fn; },
    setAttribute(k,v) { this[k] = v; },
    attachShadow() { return this; },
    append(...children) { this.children.push(...children); },
  });
  const panel = element();
  let reloads = 0;
  globalThis.window = element();
  globalThis.document = Object.assign(element(), { body:element(), createElement:element, getElementById:()=>panel });
  globalThis.location = { reload:()=>reloads++ };
  globalThis.chrome = { runtime:{ id:'demo' }, storage:{ local:{ get:async()=>({}), set:async()=>{}, remove:async()=>{} } } };
  t.after(()=>{for(const key of ['window','document','location','chrome']) delete globalThis[key];});
  return { qa, panel, reloads:()=>reloads };
}

test('Storage fehlt bereits beim Start, ein Hinweis und Neuladen nur per Knopf', async t=>{
  const {qa,panel,reloads}=await tab(t);
  delete chrome.storage;
  assert.equal(qa.watchContext('panel','de-DE'),false);
  await assert.rejects(qa.loadSettings(),/Verbindung/);
  window.events.focus();
  assert.equal(panel.inert,true);
  assert.equal(document.body.children.length,1);
  const [message,button]=document.body.children[0].children[0].children;
  assert.equal(message.role,'alert');
  assert.match(message.textContent,/Speichere/);
  assert.equal(button.textContent,'Neu laden');
  assert.equal(reloads(),0);
  button.events.click();
  assert.equal(reloads(),1);
});

test('Laufender Tab verliert die Runtime, keine weitere Speicherung und kein Eingriff in die Seite',async t=>{
  const {qa}=await tab(t);
  assert.equal(qa.watchContext('panel','en-US'),true);
  qa.setLang('de');
  await qa.loadSettings();
  let writes=0,stops=0;
  chrome.storage.local.set=async()=>{writes++;};
  delete chrome.runtime.id;
  const click=id=>document.events.click({target:{id},preventDefault(){},stopImmediatePropagation(){stops++;}});
  click('shop');
  assert.equal(stops,0);
  click('panel');
  assert.equal(stops,1);
  await assert.rejects(qa.localStore.set({}),/Verbindung/);
  assert.equal(writes,0);
  assert.equal(document.body.children.length,1);
});

test('Unlesbare Runtime beim Start verwendet die Browsersprache',async t=>{
  const {qa}=await tab(t);
  Object.defineProperty(chrome.runtime,'id',{get(){throw Error('Extension context invalidated.');}});
  assert.equal(qa.watchContext('panel','pl-PL'),false);
  assert.equal(document.body.children[0].children[0].children[1].textContent,'Odśwież');
});

test('Kontextverlust während einer Anfrage wird auch bei noch vorhandenen API-Objekten erkannt',async t=>{
  const {qa}=await tab(t);
  qa.watchContext('panel','de');
  chrome.storage.local.get=async()=>{ throw Error('Extension context invalidated.'); };
  await assert.rejects(qa.loadSettings(),/Verbindung/);
  assert.equal(document.body.children.length,1);
  assert.equal(qa.contextReady(),false);
});

test('Ein später Leseerfolg aus einem alten Tab wird verworfen',async t=>{
  const {qa}=await tab(t);
  qa.watchContext('panel','de');
  chrome.storage.local.get=async()=>{ delete chrome.storage.local; return {}; };
  await assert.rejects(qa.loadSettings(),/Verbindung/);
  assert.equal(document.body.children.length,1);
});

test('Andere Fehler bleiben sichtbar und lösen keinen falschen Hinweis aus',async t=>{
  const {qa}=await tab(t);
  qa.watchContext('panel');
  chrome.storage.local.get=async()=>{throw Error('Quota');};
  await assert.rejects(qa.loadSettings(),/Quota/);
  assert.equal(document.body.children.length,0);
  assert.equal(qa.contextReady(),true);
});
