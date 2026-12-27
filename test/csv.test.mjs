import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePointLayer,prepareRouteLayer} from '@neural-maps/core';
import {exportMapCsv,exportPointsCsv,exportTilesCsv,exportAreasCsv,exportRoutesCsv} from '../dist/csv.js';

function ok(result) {
  assert.equal(result.status,'ok',JSON.stringify(result.diagnostic));
  return result.value;
}

test('map CSV preserves null, absent, zero and negative measurements and guards spreadsheet text',()=>{
  const text=exportMapCsv({baseFeatures:[
    {id:'=SUM(A1)',name:'"Bay", North',value:-1,availability:'value'},
    {id:'b',name:'   +2',value:null,availability:'null'},
    {id:'c',name:'@foo',value:null,availability:'absent'},
    {id:'d',name:'South',value:0,availability:'value'},
  ]});
  assert.deepEqual(text.split('\r\n'),[
    '"id","name","value","availability"',
    `"'=SUM(A1)","""Bay"", North","-1","value"`,
    `"b","'   +2","","null"`,
    `"c","'@foo","","absent"`,
    '"d","South","0","value"',
  ]);
});

test('export original members, secondary values and source coordinates independent of display',()=>{
  const cities=ok(preparePointLayer([{id:'a',coordinate:[4,-1],value:0,colorValue:-3},
    {id:'b',coordinate:[4,-1],value:null}],{id:'ports',radius:8}));
  const rows=exportPointsCsv({pointLayers:[cities]}).split('\r\n');
  assert.equal(rows.length,3);
  assert.match(rows[1],/"4","-1","0","value","","-3","value"/);
  assert.match(rows[2],/"null","","","absent"/);
  const links=ok(prepareRouteLayer([{id:'a',coordinates:[[1,0],[7,0]]}],{id:'links',width:4}));
  assert.match(exportRoutesCsv({routeLayers:[links]}),/"\[\[1,0\],\[7,0\]\]","absent"/);
});

test('thematic CSV includes unjoined regions and preserves planar cell positions',()=>{
  const features=[{id:'x',name:'X'},{id:'y',name:'Y'}];
  const text=exportAreasCsv({areaLayers:[{id:'zones',values:[{featureId:'x',value:null}],map:{features}}]});
  assert.match(text,/"X","","null"\r\n"zones","y","Y","","absent"/);
  assert.match(exportTilesCsv({tileLayers:[{id:'t',data:[{id:'a',name:'A',x:-2,y:3,value:0}]}]}),
    /"t","a","A","-2","3","0","value"/);
});
