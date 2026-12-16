import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { ticketText, ticketKnopf, setLang } = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
const q = {
  id: 'GTM-TEST01', sprache: 'de',
  quellen: {container:{version:'21'}, website:{host:'demo.invalid', lauf:'2026-12-01T10:00:00Z'}},
  antwort:{
    befunde: [
      {kennung:'b1', was:'Google-Tag fehlt', bereich:'google_ads', wo:{element_art:'tag',element_id:'19'}},
      {kennung:'b2', was:'Loader fehlt', bereich:'sst', wo:{element_art:'container'}},
    ],
    von_hand: [
      {kennung:'h1', befund:'b1', wo:'sonstiges', zustaendig:'wir', was:'Tag anlegen', schritte:['Google-Tag anlegen.', 'Server-URL eintragen.']},
      {kennung:'h2', befund:'b2', wo:'website', zustaendig:'agentur', was:'Loader prüfen', schritte:[]},
    ],
  },
};
test('Einzelkarte und alle Aufgaben nutzen die belegte Version und den Website-Lauf',()=>{
  const text = ticketText(q,'h1');
  for(const s of ['demo.invalid','GTM-TEST01','Google-Tag fehlt','Tag 19','1. Google-Tag anlegen.','2. Server-URL eintragen.','wir','Version 21','01.12.2026']) assert.ok(text.includes(s),s);
  assert.doesNotMatch(text,/Agentur|Loader/);
  assert.match(ticketText(q),/Server-URL[^]*Agentur[^]*Loader prüfen/);
  assert.equal(ticketText(q,'fehlt'),'');
  const mitZiel = structuredClone(q);
  mitZiel.antwort.befunde[0].wo.feld='conversionId';
  mitZiel.antwort.von_hand[0].schritte=['Für Ads-Konto D einen Google-Tag mit Server-URL anlegen.'];
  assert.match(ticketText(mitZiel,'h1'),/Ads-Konto D · conversionId[^]*1\. Für Ads-Konto D einen Google-Tag mit Server-URL anlegen/);
});
test('Keine Werte aus dem Freitext, keine erfundenen Quellen',()=>{
  const x = structuredClone(q);
  x.quellen.website=null;
  x.quellen.container.version=null;
  x.antwort.befunde[0].was='E-Mail ist TESTWERT';
  x.antwort.von_hand[0].schritte=['Wert TESTWERT', 'TESTWERT@demo.invalid','12345678'];
  const text=ticketText(x);
  assert.doesNotMatch(text,/TESTWERT|12345678|demo.invalid|01\.12\.2026/);
  assert.match(text,/Container-Version nicht belegt/);
  assert.match(text,/Website-Lauf nicht belegt/);
  x.antwort.von_hand[0].schritte.push('Server-URL eintragen.');
  assert.match(ticketText(x),/4\. Server-URL eintragen/);
  assert.doesNotMatch(ticketText(x),/TESTWERT/);
  assert.match(ticketText({...q,sprache:'pl'}),/Vergleiche die Conversion-ID/);
});
test('Kopieren nur auf Klick, Erfolg und verweigerten Zugriff anzeigen',async t=>{
  setLang('de');
  const kopien=[];
  const alt=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  t.after(()=>{if(alt)Object.defineProperty(navigator,'clipboard',alt);else delete navigator.clipboard; delete globalThis.document;});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:s=>{kopien.push(s);return Promise.resolve();}}});
  globalThis.document={createTextNode:s=>s,createElement:()=>({
    children:[], append(x){this.children.push(x);},addEventListener(k,f){this[k]=f;},setAttribute(){},
  })};
  assert.equal(ticketKnopf(undefined),null);
  const [button,status]=ticketKnopf(q,'h1').children;
  assert.equal(button.children[0],'Als Ticket kopieren');
  assert.equal(kopien.length,0);
  button.click();
  assert.deepEqual(kopien,[ticketText(q,'h1')]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status.textContent,'Ticket kopiert');
  navigator.clipboard.writeText=()=>Promise.reject(Error());
  button.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status.textContent,'Kopieren fehlgeschlagen');
});
