import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
test('template source stays local and only strong signals classify', () => {
  const customTemplate = ['createQueue fast_conversions PRIVATE','openai PRIVATE','https://bzrcdn.openai.com/PRIVATE']
    .map((templateData,i)=>({templateData,name:'Demo',templateId:String(i+1),containerId:'2'}));
  const {templates} = qa.extractEntities({exportFormatVersion:2,containerVersion:{containerVersionId:'7',tag:[],trigger:[],variable:[],customTemplate}});
  assert.deepEqual(templates.map(t=>t.signal),['fast_conversion','unbekannt','openai_ads']);
  assert.equal(JSON.stringify(templates).includes('PRIVATE'),false);
});
test('checkout fields only, never values, other events or stored extras', async () => {
  for (const event of ['purchase','add_shipping_info','add_payment_info']) {
    const raw = JSON.stringify({event, ecommerce:{transaction_id:'PRIVATE',items:[{price:999}]}, user_data:{email:'PRIVATE'}, PRIVATE:true});
    const row = qa.previewShape(event,raw);
    assert.deepEqual(row.keys,['transaction_id','items','user_data','email','price']);
    assert.equal(JSON.stringify(row).includes('PRIVATE'),false);
    assert.equal(qa.previewShape('unknown',raw),null);
    assert.equal(qa.previewShape(event,'{event: "other"}'),null);
  }
  globalThis.chrome = {storage:{local:{get:async ids=>({[ids[2]]:{event:'purchase',keys:['items','PRIVATE'],time:Date.now(),extra:'PRIVATE'}})}}};
  assert.deepEqual((await qa.previewShapes('demo'))[0].keys,['items']);
});
