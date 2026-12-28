import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as core from '@neural-maps/core';
import * as native from '@neural-maps/native/core';

test('component imports resolve to the ESM entry for both loader conditions',()=>{
  const entry='@neural-maps/native/core';
  assert.equal(createRequire(import.meta.url).resolve(entry),fileURLToPath(import.meta.resolve(entry)));
  for(const name of ['prepareMap','importSvgMap','prepareRouteLayer','preparePointLayer','planMap','parseCsv','readMapCsv','readMapTextTable']){
    assert.equal(typeof native[name],'function');
  }
  for(const name of Object.keys(native))assert.equal(native[name],core[name],name);
});

test('CSV preparation through the component entry preserves Core diagnostics, zero and null',()=>{
  const text='importe|clave|nota\n"1,25"|a|"A|B"\n0|b|ok\n|c|';
  const options={idColumn:'clave',valueColumn:'importe',delimiter:'|',decimalPoint:','};
  const table=native.parseCsv(text,options);
  assert.equal(table.status,'ok');
  assert.equal(table.value.rows[0][2],'A|B');
  const prepared=native.prepareMap({type:'FeatureCollection',features:['a','b','c'].map((id,i)=>({
    type:'Feature',id,properties:{name:id},geometry:{type:'Polygon',coordinates:[
      [[i,0],[i+1,0],[i+1,1],[i,1],[i,0]],
    ]},
  }))},{source:{title:'Synthetic',url:'https://example.org/',version:'1',license:'MIT',attribution:'Test'}});
  assert.equal(prepared.status,'ok',JSON.stringify(prepared.diagnostic));
  const result=native.readMapCsv(prepared.value,text,options);
  assert.equal(result.status,'ok',JSON.stringify(result.diagnostic));
  assert.deepEqual(result.value.data.map(row=>row.value),[1.25,0,null]);
  assert.deepEqual(native.readMapTextTable(prepared.value,table.value,options).value.data,result.value.data);
  assert.equal(native.readMapCsv(prepared.value,text,{...options,valueColumn:'missing'}).diagnostic.code,'UNKNOWN_CSV_COLUMN');
  assert.equal(native.parseCsv(text,{delimiter:'||'}).diagnostic.code,'INVALID_CSV_DELIMITER');
});
