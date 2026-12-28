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

import {pointSymbolPath,describeBubbleScale} from '@neural-maps/core';
import {legendSvg} from '../dist/exports.js';
import {draggedCenter} from '../dist/globe.js';

test('size keys and exported glyphs match signed, rotated class samples at measured viewport sizes',()=>{
  const values=[-20,0,60];
  const layer=preparePointLayer(values.map((value,i)=>({id:String(i),coordinate:[i,0],value})),
    {id:'cities',type:'bubble',symbol:'star',rotation:22,opacity:0.65,stroke:'#112233',strokeWidth:2,
      negativePolicy:'absolute',negativeColor:'#ad1234',sizeByAbsoluteValue:true,minRadius:'2%',maxRadius:'8%'}).value;
  const bubbleLegend={position:'top-right',width:210,textColor:'#123456',background:'#ffffff',
    borderColor:'#112233',fontSize:17,orientation:'vertical',tickValues:values};
  const source={...data,pointLayers:[layer],bubbleLegend};
  const radii=[];
  for(const size of [{width:360,height:300},{width:620,height:460}]){
    const ref=bubblePanels(source,size,String).get('cities');
    const scale=describeBubbleScale(layer,{...size,tickValues:values}).value;
    assert.equal(ref.layout.above,true);
    assert.deepEqual(ref.layout.placement,{alignSelf:'flex-end',maxWidth:'100%',width:210});
    assert.equal(ref.layout.boxStyle.borderColor,'#112233');
    assert.equal(ref.layout.textStyle.fontSize,17);
    const exported=legendSvg([{name:'Cities',rows:ref.sizes}]);
    for(const [i,t] of ref.sizes.entries()){
      assert.equal(t.radius,scale.ticks[i].radius);
      const path=pointSymbolPath('star',t.radius,22);
      assert.ok(t.svg.includes(path)&&exported.includes(path));
      assert.ok(t.svg.includes('fill-opacity="0.65"')&&t.svg.includes('stroke-width="2"'));
      if(t.value<0)assert.equal(t.color,'#ad1234');
    }
    radii.push(Math.max(...ref.sizes.map(t=>t.radius)));
  }
  assert.ok(radii[1]>radii[0]);
});

test('both legend families reject invalid placement and apply limits after layer visibility',()=>{
  const layer=id=>preparePointLayer([{id:'1',coordinate:[1,0],value:1}],{id,type:'bubble'}).value;
  const d={...data,pointLayers:['one','two','three'].map(layer),hiddenLayers:['one'],bubbleLegend:{maxLegends:1}};
  const size={width:300,height:180};
  assert.deepEqual([...bubblePanels(d,size,String).keys()],['two']);
  const frame=layout(model,size.width,size.height,0).value;
  const panels=rule=>colorPanels(frame,{...model,colorLegend:rule},[],new Map(),String,'Missing');
  for(const rule of [{width:79},{width:Infinity},{position:'center'},{maxLegends:0},{fontSize:NaN}]){
    assert.throws(()=>bubblePanels({...d,bubbleLegend:rule},size,String),RangeError);
    assert.throws(()=>panels(rule),RangeError);
  }
  assert.equal(panels({position:'top-left'})[0].above,true);
  assert.equal(panels({position:'bottom-right'})[0].placement.alignSelf,'flex-end');
});

test('roll rotates orthographic frame and drag axes, updates retain only unchanged orientation',()=>{
  const d={...data,projection:'orthographic',globeCenter:[0,0],roll:90,preserveViewOnUpdate:true};
  const levels=updateLevels(d);
  assert.equal(levels[0].view.roll,90);
  const frame=layout(d,360,300,levels[0].view.roll).value;
  const [x,y]=frame.projectionModel.forward([20,0]);
  assert.ok(Math.abs(x)<1e-8&&y>0.3);
  const [lon,lat]=draggedCenter([0,0],90,100,10,0);
  assert.ok(Math.abs(lon)<1e-8&&lat< -5);
  assert.equal(draggedCenter([0,78],0,100,0,40)[1],90);
  Object.assign(levels[0].view,{roll:100,center:[10,5],camera:{zoom:2,panX:5,panY:10}});
  const size={width:360,height:300};
  const same=updateLevels({...d,globeCenter:[0,0]},levels,size)[0].view;
  assert.equal(same.roll,100);
  assert.deepEqual(same.center,[10,5]);
  const changed=updateLevels({...d,globeCenter:[15,30],roll:-30},levels,size)[0].view;
  assert.equal(changed.roll,-30);
  assert.equal(changed.center,undefined);
  assert.deepEqual(changed.camera,{zoom:2,panX:0,panY:0});
});

import {gradientBar} from '../dist/legends.js';
import {createColorScaleSampler} from '@neural-maps/core';
test('selected gradient marker uses Core offsets, reversed scales, vertical direction and clipped domains',()=>{
  const base={kind:'region',id:'0',name:'Center',path:[]};
  for(const reversed of [false,true])for(const orientation of ['horizontal','vertical']){
    const scale={domain:[0,100],stops:[{offset:0,color:'#66aabb'},{offset:.35,color:'#123456'},{offset:1,color:'#77ffee'}],reversed};
    const sampler=createColorScaleSampler(scale,scale.domain).value;
    const panel=panels({...data,scale,colorLegend:{indicator:true,orientation,width:180}})[0];
    assert.equal(panel.indicator({...base,value:null}),undefined);
    assert.equal(gradientBar(panel,260,5).position,undefined);
    assert.equal(gradientBar(panel,260,5).svg.includes('<path'),false);
    for(const value of [-5,0,20,50,100,150]){
      const current=panel.indicator({...base,value}),sample=sampler.sample(value).value;
      assert.equal(current.offset,sample.offset);
      assert.equal(current.color,sample.color);
      const bar=gradientBar(panel,260,5,current.offset);
      assert.equal(bar.position,orientation==='vertical'?6+(1-sample.offset)*116:6+sample.offset*168);
      assert.match(bar.svg,/url\(#scale5\)/);
      assert.match(bar.svg,/<path/);
    }
    assert.equal(gradientBar(panel,120,7).width,orientation==='vertical'?24:120);
  }
  assert.equal(gradientBar(panels({...model,colorLegend:{indicator:true}})[0],250,7),undefined);
  assert.equal(gradientBar(panels(data)[0],250,7),undefined);
});
