import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePointLayer, getMapFeature, lonLatToPixel, prepareMap} from '@neural-maps/core';
import {layout, viewport, regionAt, renderMapSvg, zoom, targetAt, renderBase, renderOverlay, legend} from '../dist/scene.js';

function ok(result) {
  assert.equal(result.status, 'ok', JSON.stringify(result.diagnostic));
  return result.value;
}

const ring = (a,b,c,d) => [[a,b],[c,b],[c,d],[a,d],[a,b]];
const map = ok(prepareMap({type:'FeatureCollection', features:[
  {type:'Feature',id:'west',properties:{name:'<unsafe />'},geometry:{type:'Polygon',
    coordinates:[ring(-10,-5,0,5),ring(-7,-2,-3,2).reverse()]}},
  {type:'Feature',id:'east',properties:{name:'East'},geometry:{type:'MultiPolygon',
    coordinates:[[ring(1,-5,7,5)],[ring(8,-1,10,1)]]}},
]}, {source:{title:'Synthetic',url:'https://example.org/',version:'1',license:'MIT',attribution:'Test'}}));
const data = {map,title:'Example',data:[{featureId:'west',value:1},{featureId:'east',value:9}],
  scale:{domain:[1,9],colors:['#123456','#abcdef']}};
const frame = ok(layout(data,360,240,0));
const point = (scene,lon,lat) => lonLatToPixel(scene,[lon,lat]);

test('projected polygons, holes, background and detached islands',()=>{
  assert.equal(regionAt(frame,point(frame,-9,0)),'west');
  assert.equal(regionAt(frame,point(frame,-5,0)),undefined);
  assert.equal(regionAt(frame,point(frame,9,0)),'east');
  assert.equal(regionAt(frame,{x:1,y:1}),undefined);
});

test('camera reuses layout, clamps zoom and keeps the anchor under the finger',()=>{
  const anchor = point(frame,4,0);
  const camera = zoom(frame,20,anchor);
  assert.equal(camera.zoom,12);
  const moved = ok(viewport({status:'ok',value:frame},camera));
  assert.equal(regionAt(moved,anchor),'east');
  assert.equal(zoom(moved,0.01).zoom,1);
  assert.notEqual(renderMapSvg(frame),renderMapSvg(moved));
  assert.ok(renderMapSvg(moved).includes(getMapFeature(moved,'east').path));
});

test('geographic roll changes projection and preserves selection by ID',()=>{
  const rolled = ok(layout(data,360,240,30));
  assert.notDeepEqual(point(frame,4,0),point(rolled,4,0));
  assert.equal(regionAt(rolled,point(rolled,4,0)),'east');
});

test('SVG retains Core colors and holes and excludes untrusted labels',()=>{
  const svg=renderMapSvg(frame,'east');
  assert.match(svg,/fill-rule="evenodd"/);
  assert.match(svg,/#123456/i);
  assert.match(svg,/#abcdef/i);
  assert.match(svg,/#f59e0b/);
  assert.doesNotMatch(svg,/unsafe/);
});

test('invalid layouts propagate their Core diagnostic',()=>{
  const invalid=layout(data,0,120,0);
  assert.equal(invalid.status,'invalid');
  assert.equal(viewport(invalid,frame.camera),invalid);
});

test('one SVG unit per measured point after resize, zoom and geographic roll',()=>{
  let previousPath;
  for(const [width,height,roll,factor] of [[320,276,0,1],[680,220,0,1],[680,220,25,1.3],[290,440,25,1.3]]){
    const base=ok(layout(data,width,height,roll));
    const scene=ok(viewport({status:'ok',value:base},zoom(base,factor)));
    const svg=renderMapSvg(scene);
    assert.ok(svg.includes(`viewBox="0 0 ${width} ${height}"`));
    const path=getMapFeature(scene,'west').path;
    assert.notEqual(path,previousPath);
    previousPath=path;
    assert.ok(svg.includes(`d="${path}"`));
    for (const [lon,id] of [[-2,'west'],[4,'east'],[-5,undefined],[0.5,undefined]]) {
      const xy=point(scene,lon,0);
      assert.ok(xy.x>0 && xy.x<width && xy.y>0 && xy.y<height);
      assert.equal(regionAt(scene,xy),id);
    }
  }
});

test('Core symbols have priority only on their true footprint, including after camera changes',()=>{
  const points=ok(preparePointLayer([
    {id:'east',coordinate:[4,0],symbol:'diamond',value:0},
  ],{id:'ports',radius:8}));
  const marker={kind:'point',id:'east',layerId:'ports'};
  for(const projection of ['equalEarth','mercator','miller','equirectangular']){
    const base=ok(layout({...data,projection,pointLayers:[points]},380,240,15));
    const camera=zoom(base,1.3,point(base,4,0));
    const scene=ok(viewport({status:'ok',value:base},camera));
    const pos=point(scene,4,0);
    assert.deepEqual(targetAt(scene,pos),marker);
    assert.deepEqual(targetAt(scene,{x:pos.x+6,y:pos.y+6}),{kind:'region',id:'east'});
    assert.match(renderOverlay(scene,marker),/translate.*#f59e0b/);
    assert.doesNotMatch(renderBase(base),/translate/);
    assert.match(renderMapSvg(scene,marker),/translate/);
  }
});

test('filtering by Core class removes the same polygon from drawing and picking',()=>{
  const model={...data,scale:{classes:[{to:5,color:'#334455'},{from:6,color:'#668899'}]}};
  assert.equal(legend(model).classes.length,2);
  const filtered=ok(layout(model,360,240,0,[1]));
  assert.equal(targetAt(filtered,point(filtered,4,0)),undefined);
  assert.doesNotMatch(renderBase(filtered),/#668899/);
  assert.equal(targetAt(filtered,point(filtered,-9,0)).id,'west');
});
