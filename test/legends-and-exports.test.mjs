import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMap,prepareGeoHeatmapLayer,preparePointLayer,prepareRouteLayer} from '@neural-maps/core';
import {layout,renderBase,renderGlobe,renderMapSvg,renderOverlay} from '../dist/scene.js';
import {updateLevels} from '../dist/state.js';
import {bubblePanels,colorPanels,panelById} from '../dist/legends.js';
import {ExportRegistry} from '../dist/export-layers.js';

const map=prepareMap({type:'FeatureCollection',features:[-50,0,50].map(x=>({
  type:'Feature',id:String(x),properties:{name:'Location '+x,privateToken:'private'},
  geometry:{type:'Polygon',coordinates:[[[x-5,-5],[x+5,-5],[x+5,5],[x-5,5],[x-5,-5]]]},
}))},{source:{title:'Synthetic',url:'https://example.org',version:'1',license:'MIT',attribution:'Test'}}).value;
const data={map,title:'Example',data:[],scale:{domain:[0,1],colors:['#123456','#abcdef']}};

const classes={classes:[{to:20,color:'#123456'},{from:21,to:45,color:'#234567'},
  {from:46,to:60,color:'#345678'},{from:61,to:80,color:'#456789'},{from:81,color:'#56789a'}]};
const area=prepareGeoHeatmapLayer([{id:'cell',coordinate:[0,0],value:68}],{
  id:'cells',source:map.source,colSize:1,rowSize:1,colorScale:classes,
}).value;
const model={...data,data:[{featureId:'0',value:15}],scale:classes,areaLayers:[area],
  colorLegend:{pageSize:2,regions:{title:'Regions'},layers:{cells:{pageSize:1,page:3,orientation:'vertical'}}}};
const planned=d=>{
  const result=layout(d,360,240,0);
  assert.equal(result.status,'ok',result.diagnostic?.message);
  return result.value;
};
const panels=(d,pages=new Map())=>colorPanels(planned(d),d,d.hiddenColorClasses?.regions??[],pages,String,'N/A');

test('independent class pages, absolute indices, hidden classes and Web IDs',()=>{
  const d={...model,hiddenColorClasses:{regions:[4],layers:{cells:[3]}}};
  const all=panels(d,new Map([['["map",null]',7]]));
  assert.equal(all.length,2);
  const a=panelById(all,'regions'),b=panelById(all,'["area","cells"]');
  assert.equal(a.title,'Regions');
  assert.equal(a.pageCount,3);
  assert.equal(a.page,2);
  assert.equal(a.rows[0].index,4);
  assert.equal(a.rows[0].hidden,true);
  assert.equal(b.page,3);
  assert.equal(b.rows[0].index,3);
  assert.equal(b.rows[0].hidden,true);
  assert.equal(b.vertical,true);
  assert.deepEqual(panels({...model,colorLegend:false}),[]);
  assert.deepEqual(panels({...model,showLegend:false}),[]);
  assert.equal(panels({...model,colorLegend:{regions:false}}).length,1);
});

test('Core resolves shared class axes once and combines member masks by intersection',()=>{
  const axis={id:'both',title:'Both',regions:true,layers:['cells'],scale:classes};
  const d={...model,colorAxes:[axis],hiddenColorClasses:{regions:[0,2],layers:{cells:[2]}},
    colorLegend:{axes:{both:{page:1,pageSize:2,classToggle:'controlled'}}}};
  const all=panels(d);
  assert.equal(all.length,1);
  assert.equal(all[0].id,'["axis","both"]');
  assert.deepEqual(all[0].hidden,[2]);
  assert.equal(all[0].mode,'controlled');
  assert.equal(all[0].rows[0].index,2);
  assert.equal(all[0].rows[0].hidden,true);
});

test('formatter context, missing label and invalid pagination',()=>{
  const [panel]=panels({...data,colorLegend:{tickValues:[0,.5,1],showMissing:true,missingLabel:'Unavailable',
    formatValue:(value,context)=>context.kind+' '+value}});
  assert.deepEqual(panel.rows.map(r=>r.text),['map 0','map 0.5','map 1','Unavailable']);
  for(const rule of [{page:-1},{page:1.5},{pageSize:0},{pageSize:101},{pageSize:Infinity}])
    assert.throws(()=>panels({...model,colorLegend:rule}),RangeError);
});

const text=value=>({status:'ok',value});
const exportFrame=planned(model);
const render=(registry,frame=exportFrame)=>renderMapSvg(frame,undefined,{},registry.collect(frame,()=>true));
test('extension ordering by original slot and phase, independent owners and removal',()=>{
  const r=new ExportRegistry(),target={kind:'area',layerId:'cells'};
  r.register('stamp',(f,namespace)=>text('<text id="'+namespace+'-tag">Stamp</text>'));
  const remove=r.register('before',()=>text('<g><title>Before</title></g>'),{position:'geometry',target,placement:'before'});
  r.register('after',()=>text('<text>After</text>'),{position:'geometry',target});
  r.register('foreground',()=>text('<text>Last view</text>'),{position:'foreground'});
  r.register('screen',()=>text('<text>Screen</text>'),{position:'screen'});
  r.register('geometry',()=>text('<text>Geometry</text>'),{position:'geometry'});
  const svg=render(r);
  const positions=['Before',exportFrame.areaLayers[0].features[0].path,'After','Geometry','Screen','Last view','Stamp'].map(s=>svg.indexOf(s));
  assert.ok(positions.every((p,i)=>p>=0&&(!i||positions[i-1]<p)),positions.join());
  assert.match(svg,/native-map-\d+-extension-0-tag/);
  assert.throws(()=>r.register('stamp',()=>text('')));
  remove();remove();
  assert.doesNotMatch(render(r),/Before/);
  r.register('before',()=>text('<text>New</text>'));
  remove();
  assert.match(render(r),/New/);
  r.destroy();
  assert.throws(()=>r.register('later',()=>text('')));
});

test('empty replacement keeps the exact area, nonempty replaces only the named slot',()=>{
  const r=new ExportRegistry(),path=exportFrame.areaLayers[0].features[0].path;
  const settings={position:'geometry',replaceAreaLayer:'cells'};
  r.register('missing',()=>{throw Error('wrong view')},{position:'screen',viewId:'missing'});
  r.register('no-layer',()=>{throw Error('wrong layer')},{position:'geometry',replaceAreaLayer:'not-here'});
  let active=false;
  r.register('replacement',()=>text(active?'<rect x="3" y="2" width="12" height="9"/>':''),settings);
  assert.ok(render(r).includes(path));
  active=true;
  const svg=render(r);
  assert.ok(!svg.includes(path));
  assert.ok(svg.includes(exportFrame.baseFeatures[0].path));
  assert.match(svg,/width="12"/);
});

test('inset extensions are clipped inside that viewport only',()=>{
  const r=new ExportRegistry(),f=planned({...data,insets:[{id:'east',featureIds:['50'],
    viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]});
  r.register('inset',()=>text('<text>Inset</text>'),{position:'screen',viewId:'east'});
  assert.match(render(r,f),/overflow="hidden".*<g clip-path="url\(#native-inset-0\)">.*<text>Inset<\/text><path [^>]+\/><\/g><\/svg><\/svg>$/);
  assert.doesNotMatch(render(r),/Inset/);
});

test('invalid owners, active markup, failed callbacks and reentrant exports fail atomically',()=>{
  const registry=new ExportRegistry();
  for(const settings of [{target:{kind:'source'}},{placement:'before'},{position:'bad'},
      {position:'geometry',replaceAreaLayer:'a',target:{kind:'area',layerId:'b'}}])
    assert.throws(()=>registry.register('invalid',()=>text(''),settings));
  for(const raw of ['<script/>','<text onclick="run()">A</text>','<image href="https://example.org"/>',
      '<rect fill="url(https://example.org)"/>','</svg>','<g>','<g id="unscoped"/>']) {
    const off=registry.register('bad',()=>text(raw));
    assert.throws(()=>render(registry));
    off();
  }
  const off=registry.register('error',()=>({status:'invalid',diagnostic:{message:'failure'}}));
  assert.throws(()=>render(registry),/failure/);
  off();
  const recursive=registry.register('loop',()=>text(render(registry)));
  assert.throws(()=>render(registry),/Recursive/);
  recursive();
  const mutate=registry.register('mutate',()=>{mutate();return text('<g/>')});
  assert.throws(()=>render(registry),/changed/);
  assert.equal(render(registry),renderMapSvg(exportFrame));
});

test('refresh discards masks belonging to removed layers and old axis definitions',()=>{
  const levels=updateLevels(model);
  levels[0].view.layerMasks={cells:[1]};
  levels[0].view.hidden=[0];
  const next=updateLevels({...model,areaLayers:[],preserveViewOnUpdate:true},levels);
  assert.deepEqual(next[0].view.layerMasks,{});
  assert.deepEqual(next[0].view.hidden,[0]);
  const axis=updateLevels({...model,colorAxes:[],preserveViewOnUpdate:true},levels);
  assert.deepEqual(axis[0].view.hidden,[]);
  assert.equal(axis[0].view.layerMasks,undefined);
});

test('bubble keys use Core sizes, custom labels, local disabling and visibility masks',()=>{
  const layer=preparePointLayer([{id:'one',coordinate:[-2,0],value:2},{id:'two',coordinate:[4,0],value:10}],
    {id:'ports',type:'bubble',minRadius:3,maxRadius:15}).value;
  const d={...data,pointLayers:[layer],bubbleLegend:{orientation:'vertical',
    layers:{ports:{title:'Volume',tickValues:[2,10],formatValue:(v,c)=>c.layerId+' '+v}}}};
  const size={width:300,height:180};
  const key=bubblePanels(d,size,String).get('ports');
  assert.equal(key.title,'Volume');
  assert.equal(key.vertical,true);
  assert.deepEqual(key.sizes.map(t=>t.text),['ports 2','ports 10']);
  assert.ok(key.sizes[0].radius<key.sizes[1].radius);
  assert.equal(bubblePanels({...d,bubbleLegend:{layers:{ports:false}}},size,String).size,0);
  assert.equal(bubblePanels({...d,hiddenLayers:['ports']},size,String).size,0);
  assert.throws(()=>bubblePanels({...d,bubbleLegend:{tickCount:11}},size,String),RangeError);
});

test('one globe host preserves all geometry and symbols from separate base and overlay',()=>{
  const layer=preparePointLayer([{id:'port',coordinate:[4,0]}],{id:'ports',radius:8}).value;
  const route=prepareRouteLayer([{id:'leg',coordinates:[[-48,1],[4,0],[52,1]]}],{id:'legs',width:4}).value;
  for(const lng of [-90,-25,0,45,95,170]) {
    const d={...data,projection:'orthographic',globeCenter:[lng,12],pointLayers:[layer],routeLayers:[route]};
    const f=planned(d),target={kind:'point',id:'port',layerId:'ports'};
    const body=svg=>svg.replace(/^<svg [^>]+>/,'').replace(/<\/svg>$/,'');
    assert.equal(body(renderGlobe(f,d,target)),body(renderBase(f,d))+body(renderOverlay(f,target)));
  }
});

test('only registered view and layer slots run and registration budget is bounded',()=>{
  const registry=new ExportRegistry();
  for(let i=0;i<128;i++)registry.register('layer-'+i,()=>text('<g/>'));
  assert.throws(()=>registry.register('overflow',()=>text('<g/>')));
  assert.equal((render(registry).match(/<g\/>/g)??[]).length,128);
  const stale=new ExportRegistry();
  stale.register('stale',()=>text('<text>Old</text>'));
  assert.throws(()=>stale.collect(exportFrame,()=>false),/changed/);
});

test('color scales reject non-text labels and preserve zero as a valid page',()=>{
  assert.equal(panels(model,new Map([['["area","cells"]',0]]))[1].page,0);
  assert.throws(()=>panels({...data,colorLegend:{formatValue:()=>({})}}),TypeError);
  const first=panels({...data,formatValue:String,colorLegend:{tickCount:3,formatValue:n=>n+' %'}});
  assert.equal(first[0].rows[0].text,'0 %');
});

test('native value indicator samples the right scale, class page and override',()=>{
  const d={...model,colorLegend:{indicator:true,pageSize:2,formatValue:n=>n+' m',fontSize:18,
    background:'#ffffff',textColor:'#164567',borderColor:'#345678',layers:{cells:{indicator:false}}}};
  const [panel,other]=panels(d);
  const item={kind:'region',id:'0',name:'Center',value:15,path:[]};
  assert.deepEqual(panel.indicator(item),{text:'15 m',color:'#123456',index:0});
  assert.equal(panel.textStyle.fontSize,18);
  assert.equal(panel.boxStyle.borderColor,'#345678');
  assert.equal(other.indicator,undefined);
  for(const change of [{value:null},{value:81},{kind:'marker'},{kind:'annotation'},{kind:'point',layerId:'cells'}])
    assert.equal(panel.indicator({...item,...change}),undefined);
  assert.equal(panels({...d,hiddenColorClasses:{regions:[0]}})[0].indicator(item),undefined);
  const gradient=panels({...data,colorLegend:{indicator:true}})[0].indicator({...item,value:0});
  assert.equal(gradient.text,'0');
  assert.equal(gradient.color,'#123456');
  assert.equal(panels({...model,colorLegend:{maxLegends:1}}).length,1);
  assert.throws(()=>panels({...model,colorLegend:{maxLegends:0}}),RangeError);
});
