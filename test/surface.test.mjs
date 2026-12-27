import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync,crc32} from 'node:zlib';
import {prepareTileLayer,prepareMap,prepareGeoHeatmapLayer,sourceCoordinateToPixel,getTilePoint} from '@neural-maps/core';
import {layout,viewport,renderMapSvg,describe,targetAt,zoom} from '../dist/scene.js';
import {surfaceImage} from '../dist/surface.js';

function ok(r) {assert.equal(r.status,'ok',r.diagnostic?.message);return r.value}
const source={title:'Fixture',url:'local:test',license:'MIT',version:'1',attribution:'Fixture'};
const map=ok(prepareMap({type:'FeatureCollection',features:[]},{source}));

test('native tiles keep identity, null rules and camera-aligned SVG geometry',()=>{
  const layer=ok(prepareTileLayer([{id:'a',x:0,y:0,value:0},{id:'b',x:1,y:0,value:null}],
    {id:'grid',shape:'hexagon',nullInteraction:false,source}));
  const base=layout({map,data:[],tileLayers:[layer]},320,230,0);
  const f=ok(base),a=getTilePoint(f,'grid','a'),b=getTilePoint(f,'grid','b');
  assert.equal(targetAt(f,b),undefined);
  const frame=ok(viewport(base,zoom(f,2,a))),tile=getTilePoint(frame,'grid','a');
  const hit=targetAt(frame,tile);
  assert.deepEqual(hit,{kind:'tile',id:'a',layerId:'grid'});
  assert.equal(describe(frame,hit,[]).value,0);
  assert.ok(renderMapSvg(frame,hit).includes(tile.path));
  assert.notEqual(tile.path,a.path);
  assert.match(renderMapSvg(frame,hit,{tileLabels:true}),/>a<\/text>/);
});

function pixels(uri) {
  const png=Buffer.from(uri.split(',')[1],'base64');
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const parts=[];
  for(let i=8;i<png.length;) {
    const n=png.readUInt32BE(i);
    assert.equal(crc32(png.subarray(i+4,i+8+n)),png.readUInt32BE(i+8+n));
    if(png.toString('ascii',i+4,i+8)==='IDAT') parts.push(png.subarray(i+8,i+8+n));
    i+=12+n;
  }
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20),raw=inflateSync(Buffer.concat(parts));
  assert.equal(raw.length,(4*w+1)*h);
  return {w,h,raw};
}

test('sampled surfaces preserve cell ownership, transparent margins and continuous values',()=>{
  const layer=ok(prepareGeoHeatmapLayer([0,10,20,30].map((value,i)=>({
    id:String(i),coordinate:[2*(i%2)-1,2*Math.floor(i/2)-1],value,
  })),{id:'thermal',colSize:2,rowSize:2,source,colorScale:{domain:[0,30],colors:['#000000','#ffffff']}}));
  const data={map,data:[],areaLayers:[layer],viewGeometry:layer.map,surface:{method:'bilinear',layerId:layer.id}};
  const frame=ok(layout(data,340,340,0)),image=surfaceImage(frame,data);
  const point=sourceCoordinateToPixel(frame,[-.5,-.5]),hit=targetAt(frame,point,image);
  assert.equal(hit.id,'0');
  assert.equal(describe(frame,hit,[]).value,0);
  assert.ok(Math.abs(hit.surfaceValue-7.5)<1e-6);
  const {w,h,raw}=pixels(image.uri);
  assert.equal(w,224);
  assert.equal(raw[4],0);
  const middle=(4*w+1)*(h>>1)+1+4*(w>>1);
  assert.equal(raw[middle+3],255);
  assert.ok(Math.abs(raw[middle]-128)<5);
  assert.ok(renderMapSvg(frame,hit,data).includes(image.uri));
  const nearest=surfaceImage(frame,{...data,surface:{layerId:layer.id,method:'nearest'}});
  assert.equal(nearest.sample([-.5,-.5]),0);
  assert.notEqual(nearest.uri,image.uri);
  assert.equal(surfaceImage(frame,{...data,sharedScale:{}}),undefined);
});

test('wrapped polar grids rotate by meridian without invalidating the scene',()=>{
  const layer=ok(prepareGeoHeatmapLayer(Array.from({length:36},(_,i)=>({
    id:String(i),coordinate:[-175+i*10,85],value:i,
  })),{id:'polar',colSize:10,rowSize:10,source}));
  const data={map,data:[],areaLayers:[layer],surface:{layerId:'polar',wrapLongitude:true,method:'bilinear'}};
  for(const projection of ['equalEarth','mercator','miller','equirectangular']) {
    const f=ok(layout({...data,projection},320,240,30));
    const point=sourceCoordinateToPixel(f,[35,85]);
    assert.equal(targetAt(f,point)?.id,'21');
  }
});
