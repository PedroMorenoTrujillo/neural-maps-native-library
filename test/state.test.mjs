import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMap} from '@neural-maps/core';
import {layout,renderBase} from '../dist/scene.js';
import {NativeEvents,updateLevels} from '../dist/state.js';
import {annotationsJson,capturePng,legendSvg} from '../dist/exports.js';

const map=prepareMap({type:'FeatureCollection',features:[-50,0,50].map(x=>({
  type:'Feature',id:String(x),properties:{name:'Location '+x,privateToken:'private'},
  geometry:{type:'Polygon',coordinates:[[[x-5,-5],[x+5,-5],[x+5,5],[x-5,5],[x-5,-5]]]},
}))},{source:{title:'Synthetic',url:'https://example.org',version:'1',license:'MIT',attribution:'Test'}}).value;
const data={map,title:'Example',data:[],scale:{domain:[0,1],colors:['#123456','#abcdef']}};

test('reentrant listeners observe stable order, filters, errors and teardown',()=>{
  const stream=new NativeEvents(), received=[],errors=[];
  const emit=type=>stream.emit({type},()=>({map}),e=>errors.push(e.message));
  stream.subscribe(e=>{received.push(e.sequence);if(e.type==='load')emit('render')});
  stream.subscribe(()=>{throw Error('subscriber')},{types:['load']});
  const off=stream.subscribe(e=>received.push(e.type),{types:['load','render']});
  emit('load');off();emit('render');emit('destroy');emit('render');
  assert.deepEqual(received,[1,'load',2,'render',3,4]);
  assert.deepEqual(errors,['subscriber']);
});

test('data refresh preserves the geographic view only on opt-in',()=>{
  const levels=updateLevels(data),size={width:400,height:280};
  levels[0].view.camera={panX:0,panY:0,zoom:3};
  const next=updateLevels({...data,projection:'mercator',preserveViewOnUpdate:true},levels,size);
  assert.equal(next[0].view.camera.zoom,3);
  assert.equal(updateLevels({...data},levels,size)[0].view.camera.zoom,1);
  assert.equal(levels[0].view.camera.zoom,3);
});

test('globe batching preserves complete Core paths in source order',()=>{
  const frame=layout({...data,projection:'orthographic'},500,500,0).value;
  const svg=renderBase(frame);
  assert.equal(frame.baseFeatures.length,3);
  let p=-1;
  for (const f of frame.baseFeatures) {
    const at=svg.indexOf(f.path);
    assert.ok(at>p);p=at;
  }
  assert.equal(svg.match(/fill-rule="evenodd"/g)?.length,1);
});

test('annotation export is explicit and omits unrelated properties',()=>{
  const model={...data,captions:[{id:'a',text:'Approved',target:{kind:'region',id:'0'}},
    {id:'b',text:'Not shared',target:{kind:'region',id:'50'}}]};
  assert.deepEqual(JSON.parse(annotationsJson(model)).layers,[]);
  const raw=annotationsJson({...model,annotationSources:{captions:['a']}});
  assert.doesNotMatch(raw,/private|Not shared/);
  assert.equal(JSON.parse(raw).layers[0].annotations[0].text,'Approved');
});

test('color and bubble legend escape text, preserve radii and reject injected paint',()=>{
  const svg=legendSvg([{name:'<North>',rows:[{text:'A&B',color:'url(unsafe)',hidden:true},
    {text:'10',color:'#abcdef',radius:13}]}]);
  assert.match(svg,/&lt;North&gt;/);
  assert.match(svg,/A&amp;B/);
  assert.doesNotMatch(svg,/unsafe/);
  assert.match(svg,/r="13"/);
  assert.equal(legendSvg([]),'');
});

test('native PNG adapter requires a committed tag and raw base64 PNG',async()=>{
  let called=false;
  await assert.rejects(capturePng(async()=>{called=true},null),/committed/);
  assert.equal(called,false);
  await assert.rejects(capturePng(async()=>'file:///tmp/image.png',9),/base64/);
  const bytes='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  assert.equal(await capturePng(async tag=>{assert.equal(tag,9);return bytes+'\n'},9),'data:image/png;base64,'+bytes);
});
