import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMap,preparePointLayer,lonLatToPixel} from '@neural-maps/core';
import {motionArc,prepareGlobeMotion,supportsGlobeMotion} from '../dist/globe-motion.js';
import {dataChanges} from '../dist/state.js';
import {layout,regionAt} from '../dist/scene.js';
import {sharedTooltip,formatTooltipBlock,tooltipBlock} from '../dist/tooltip.js';

const source={title:'Generated',url:'https://example.org/',version:'1',license:'MIT',attribution:'Test'};
const line=(x,y)=>Array.from({length:60},()=>[x,y]);
const topology={type:'Topology',objects:{land:{type:'GeometryCollection',geometries:[
  {type:'Polygon',arcs:[[0,1,2,3]],id:'A',properties:{name:'Country'}},
]}},arcs:[[[0,0],...line(1,0)],[[60,0],...line(0,1)],[[60,60],...line(-1,0)],[[0,60],...line(0,-1)]],
transform:{scale:[.2,.2],translate:[-6,-6]}};
const original=prepareMap(topology,{objectName:'land',source}).value;
const options={objectName:'land',maxRadius:160,tolerance:.4};

test('quantized globe preview retains ring identity, endpoints and the exact source for selection',()=>{
  const geometry=prepareGlobeMotion(original,topology,options);
  assert.ok(geometry);
  assert.equal(geometry.original,original);
  assert.ok(geometry.preview.vertexCount<original.vertexCount);
  assert.ok(supportsGlobeMotion(geometry,original,160));
  assert.equal(supportsGlobeMotion(geometry,original,161),false);
  assert.equal(supportsGlobeMotion(geometry,geometry.preview,100),false);
  assert.equal(supportsGlobeMotion({...geometry},original,100),false);
  for(const [lon,lat] of [[0,0],[4,2],[60,0],[-60,-12]]) {
    for(const map of [original,geometry.preview]){
      const f=layout({title:'map',map,data:[],projection:'orthographic',globeCenter:[lon,lat]},320,248,0).value;
      assert.equal(regionAt(f,lonLatToPixel(f,[0,0])),'A');
    }
  }
});

test('motion simplification rejects drifting sources, unsafe deltas and over-budget tolerance',()=>{
  const changed=structuredClone(topology);
  changed.transform.translate[0]+=1;
  for(const variant of [changed,{},null,{...topology,arcs:[[[NaN,0]]]}])
    assert.equal(prepareGlobeMotion(original,variant,options),undefined);
  assert.equal(prepareGlobeMotion(original,topology,{...options,tolerance:.51}),undefined);
  assert.equal(prepareGlobeMotion(original,topology,{...options,maxRadius:1}),undefined);
  const island=[[0,0],[1,1],[1,0],[0,0]];
  assert.deepEqual(motionArc(island),[0,1,2,3]);
  const arc=Array.from({length:131},(_,i)=>[i*.1,Math.sin(i*.22)*.35]);
  const indices=motionArc(arc,160,.4);
  assert.equal(indices[0],0);
  assert.equal(indices.at(-1),130);
  assert.ok(indices.length<arc.length);
  for(let n=1;n<indices.length;n++){
    const a=indices[n-1],b=indices[n];
    for(let i=a+1;i<b;i++){
      const expected=arc[a][1]+(arc[b][1]-arc[a][1])*(i-a)/(b-a);
      assert.ok(Math.abs(arc[i][1]-expected)*Math.PI/180*160<=.4);
    }
  }
});

test('shared hit query honors ordered hits, interaction masks and geographic metadata',()=>{
  const points=['upper','lower'].map(id=>preparePointLayer([{id,coordinate:[0,0],value:9}],{id,radius:8}).value);
  const f=layout({title:'test',data:[],map:original,pointLayers:points},320,240,0).value;
  const pixel=lonLatToPixel(f,[0,0]);
  const result=sharedTooltip(f,pixel);
  assert.deepEqual(result.items.map(item=>item.id),['lower','upper','A']);
  assert.ok(result.coordinate.every(n=>Math.abs(n)<1e-8));
  assert.equal(result.viewId,'main');
  assert.equal(result.primary.id,'lower');
  assert.ok(Object.isFrozen(result.pixel));
  const filtered=sharedTooltip(f,pixel,{maxItems:1},{layers:{lower:{tooltip:false}}});
  assert.equal(filtered.primary.id,'upper');
  assert.equal(filtered.items.length,1);
  assert.equal(sharedTooltip(f,pixel,{}, {tooltip:false}),undefined);
  assert.equal(sharedTooltip(f,pixel,{kinds:['region']},undefined,false),undefined);
  assert.equal(sharedTooltip(f,pixel,{maxItems:0}),undefined);
  assert.equal(sharedTooltip(f,{x:-1,y:-1}),undefined);
  assert.deepEqual(sharedTooltip(f,pixel,{layers:['upper']}).items.map(i=>i.id),['upper']);
  const block=formatTooltipBlock({kind:'region',id:'A'},{
    sharedFormatter:({items})=>({title:'All',lines:items.map(i=>({runs:[{text:i.id,fontWeight:'bold'}]}))}),
  },()=>'',assert.fail,result);
  assert.equal(block.text,'All\nlower\nupper\nA');
  assert.equal(block.lines[1][0].fontWeight,'bold');
});

test('tooltip run budgets, style boundaries and data event changes',()=>{
  const block=tooltipBlock({lines:[{runs:[{text:'A',color:'url(a)',fontSize:999},{text:'B',fontStyle:'italic'}]}]});
  assert.equal(block.text,'AB');
  assert.equal(block.lines[0][0].color,undefined);
  assert.equal(block.lines[0][0].fontSize,undefined);
  assert.equal(block.lines[0][1].fontStyle,'italic');
  assert.equal(tooltipBlock({lines:Array(65).fill('a')}),undefined);
  assert.equal(tooltipBlock({lines:[{runs:[{text:'a'.repeat(4097)}]}]}),undefined);
  assert.equal(tooltipBlock({lines:[{runs:Array(129).fill({text:'a'})}]}),undefined);
  const base={map:original,data:[]};
  assert.deepEqual(dataChanges(base,{...base,globeCenter:[4,2]}),[]);
  assert.deepEqual(dataChanges(base,{...base,data:[],pointLayers:[],tileLayers:[]}),['measurements','points','tiles']);
});

import {mapCaptions} from '../dist/studio.js';

test('label overrides resolve by map, kind and then layer, before collision layout',()=>{
  const points=preparePointLayer([{id:'pin',coordinate:[0,0]}],{id:'ports',radius:8}).value;
  const f=layout({title:'map',map:original,data:[],pointLayers:[points]},320,248,0).value;
  const rows=[{id:'pin',target:{kind:'point',layerId:'ports',id:'pin'},text:'Port'}];
  const options={fontSize:12,kinds:{point:{fontSize:14,color:'#113344'}},layers:{ports:{fontSize:17}}};
  const label=mapCaptions(f,rows,options)[0];
  assert.equal(label.rich.runs[0].fontSize,17);
  assert.equal(label.rich.runs[0].color,'#113344');
  assert.equal(mapCaptions(f,rows,{...options,layers:{ports:false}}).length,0);
  assert.equal(mapCaptions(f,rows,{kinds:{point:false},layers:{ports:true}}).length,1);
});
