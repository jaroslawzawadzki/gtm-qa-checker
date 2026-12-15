import { tagAnlageFormFehler, triggerAnlageFehler, type NeuesElement } from '../hub/ki-einschaetzung.mjs';
import { enthaeltKennung } from '../shared/kiFeld';
import type { KiAnlegenDeps, AnlageSchritt } from './kiAnlegen';

export interface ElementAuftrag {
  container: string; accountId: string; containerId: string; workspaceId: string;
  kennung: string; schritte: NeuesElement[]; ereignisse: string[];
}
type Deps = Omit<KiAnlegenDeps, 'protokoll'> & { protokoll(args: object): Promise<unknown> };
type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const nummer = (x: unknown): x is string => typeof x === 'string' && /^\d+$/.test(x);

function gueltig(a: ElementAuftrag) {
  if (!a || ![a.accountId,a.containerId,a.workspaceId].every(nummer) || !/^GTM-[A-Z0-9]+$/.test(a.container)
    || !/^v\d{1,3}$/.test(a.kennung) || !Array.isArray(a.schritte) || !a.schritte.length || a.schritte.length > 8 || !Array.isArray(a.ereignisse)) return false;
  const neu = new Map<string,string>();
  const namen = new Set<string>();
  const typen = new Set<string>();
  for (const s of a.schritte) {
    if (!s || namen.has(s.name) || enthaeltKennung(JSON.stringify(s))) return false;
    namen.add(s.name);
    if (s.art === 'trigger_anlegen') {
      if (triggerAnlageFehler(s) || neu.has(s.schluessel)) return false;
      neu.set(s.schluessel,s.ereignis);
    } else {
      if (tagAnlageFormFehler(s) || (s.ereignis !== null && !a.ereignisse.includes(s.ereignis))) return false;
      typen.add(s.typ);
      if (s.ausloeser.art === 'neu') {
        if (neu.get(s.ausloeser.wert) !== s.ereignis) return false;
        neu.delete(s.ausloeser.wert);
      }
    }
  }
  return neu.size === 0 && typen.size === 1 && a.schritte.filter(s => s.art === 'tag_anlegen').length <= 4;
}

function passt(t: Obj, event: string) {
  const f = t.customEventFilter;
  if (t.type !== 'customEvent' || !Array.isArray(f) || f.length !== 1 || f[0]?.type !== 'equals') return false;
  if (![t.filter,t.autoEventFilter].every(v => v === undefined || (Array.isArray(v) && !v.length))) return false;
  const p = f[0].parameter;
  return Array.isArray(p) && p.length === 2 && p.some(x => x?.key === 'arg0' && x.value === '{{_event}}')
    && p.some(x => x?.key === 'arg1' && x.value === event);
}

// Each POST is independently gated and journalled. Never undo earlier steps by deleting an object.
export async function legeElementeAn(a: ElementAuftrag, d: Deps) {
  let fertig = 0;
  const nein = (grund: string) => ({ok:false, grund, fertig});
  if (!gueltig(a)) return nein('anlage_feld');
  if (!d.clientId() || d.clientId().includes('OAUTH_CLIENT_ID_FEHLT')) return nein('oauth_client_fehlt');
  const root = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/'+a.accountId+'/containers/'+a.containerId;
  const ws = root+'/workspaces/'+a.workspaceId+'/';
  const ids = new Map<string,string>();
  for (const [i,s] of a.schritte.entries()) {
    const kennung = d.uuid();
    const log = async (p_schritt: AnlageSchritt, p_neue_id: string|null = null, p_detail = '') => {
      const r = await d.protokoll({p_kennung:kennung,p_schritt,p_container:a.container,p_workspace:a.workspaceId,
        p_element:s,p_neue_id,p_ki_kennung:a.kennung+'/'+(i+1),p_detail});
      if (!obj(r) || r.ok !== true) throw Error('protokoll_fehlgeschlagen');
    };
    let begonnen = false;
    let grund = 'hub_nicht_erreichbar';
    try {
      const rechte = await d.hubLesen(a.container);
      if (rechte.ki_schreiben !== true || rechte.ki_element_anlegen !== true) return nein('schalter_aus');
      grund = 'anmeldung_fehlt';
      const token = await d.token();
      grund = 'protokoll_fehlgeschlagen';
      await log('beabsichtigt');
      begonnen = true;
      const get = async (url: string) => {
        const r = await d.http('GET',url,token);
        if (r.status !== 200 || !obj(r.body)) throw Error(grund);
        return r.body;
      };
      const liste = async (art: string) => {
        const result: Obj[] = [];
        let next = '';
        for (let n=0;n<50;n++) {
          const b = await get(ws+art+'s'+next);
          const rows = b[art] === undefined ? [] : b[art];
          if (!Array.isArray(rows) || !rows.every(x => obj(x) && typeof x.name === 'string')) throw Error(grund);
          result.push(...rows);
          if (b.nextPageToken === undefined || b.nextPageToken === '') return result;
          if (typeof b.nextPageToken !== 'string') throw Error(grund);
          next = '?pageToken='+encodeURIComponent(b.nextPageToken);
        }
        throw Error(grund);
      };
      grund = 'alt_passt_nicht';
      const c = await get(root);
      if (c.publicId !== a.container || !Array.isArray(c.usageContext) || !c.usageContext.includes('web')) throw Error(grund);
      const art = s.art === 'trigger_anlegen' ? 'trigger' : 'tag';
      const url = ws+art+'s';
      let body: Obj;
      if (s.art === 'trigger_anlegen') {
        body = {name:s.name,type:'customEvent',customEventFilter:[{type:'equals',parameter:[
          {type:'template',key:'arg0',value:'{{_event}}'},{type:'template',key:'arg1',value:s.ereignis}]}]};
      } else {
        const id = s.ausloeser.art === 'neu' ? ids.get(s.ausloeser.wert) : s.ausloeser.wert;
        if (!nummer(id)) throw Error(grund);
        if (s.ereignis !== null && !passt(await get(ws+'triggers/'+id),s.ereignis)) throw Error(grund);
        if (s.felder.some(f => f.art === 'variable')) {
          const variablen = await liste('variable');
          for (const f of s.felder) if (f.art === 'variable' && variablen.filter(v => '{{'+v.name+'}}' === f.wert && v.type !== 'jsm').length !== 1) throw Error(grund);
        }
        body = {name:s.name,type:s.typ,paused:true,firingTriggerId:[id],parameter:s.felder.map(f => ({type:'template',key:f.feld,value:f.wert}))};
      }
      if ((await liste(art)).some(x => x.name === s.name)) {
        await log('abgelehnt_name_vergeben');
        return nein('name_vergeben');
      }
      grund = 'schreiben_fehlgeschlagen';
      const post = await d.http('POST',url,token,body);
      const id = obj(post.body) && post.body[art+'Id'];
      if (post.status !== 200 || !nummer(id)) throw Error(grund);
      grund = 'kontrolle_fehlgeschlagen';
      const nach = await get(url+'/'+id);
      if (nach.name !== s.name || nach.type !== s.typ || nach[art+'Id'] !== id) throw Error(grund);
      if (s.art === 'trigger_anlegen') {
        if (!passt(nach,s.ereignis)) throw Error(grund);
        ids.set(s.schluessel,id);
      } else {
        if (nach.paused !== true || JSON.stringify(nach.firingTriggerId) !== JSON.stringify(body.firingTriggerId)) throw Error(grund);
        const p = nach.parameter ?? [];
        if (!Array.isArray(p) || !s.felder.every(f => p.filter(x => x?.key === f.feld && x.value === f.wert && x.type === 'template').length === 1)) throw Error(grund);
      }
      fertig++;
      begonnen = false;
      grund = 'protokoll_fehlgeschlagen';
      await log('geschrieben',id);
    } catch {
      if (begonnen) {
        try { await log('fehler',null,grund); } catch { return nein('protokoll_fehlgeschlagen'); }
      }
      return nein(grund);
    }
  }
  return {ok:true,fertig};
}
