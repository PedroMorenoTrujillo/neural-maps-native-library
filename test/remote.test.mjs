import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMap,prepareRasterLayer} from '@neural-maps/core';
import {TileSession,remoteRaster} from '../dist/remote.js';
import {layout,renderMapSvg,viewport,zoom} from '../dist/scene.js';
import {worldTile} from '../dist/presentation.js';

function ok(r){assert.equal(r.status,'ok',r.diagnostic?.message);return r.value;}
const source={title:'Generated grid',license:'MIT',url:'https://example.org/',version:'1',attribution:'Example & <Grid>'};
const map=ok(prepareMap({type:'Feature',id:'box',properties:{},geometry:{
  type:'Polygon',coordinates:[[[-10,-10],[10,-10],[10,10],[-10,10],[-10,-10]]],
}},{source}));
const origin='https://tiles.example.org';
const layer=ok(prepareRasterLayer({source,id:'xyz',urlTemplate:origin+'/{z}/{x}/{y}.png',maxZoom:5}));
const base=layout({map,title:'Example',data:[],projection:'mercator',raster:{layer}},360,260,0);
const frame=ok(base),tiles=frame.rasterLayers[0].tiles;
const bytes=Buffer.from(worldTile(frame,tiles[0],true).split(',')[1],'base64');
const image=(cache='max-age=300')=>new Response(bytes,{headers:{'content-type':'image/png','cache-control':cache}});
const spec=(transport,options={})=>remoteRaster(layer,{origins:[origin],transport,...options});
const session=(transport,options)=>new TileSession(spec(transport,options),()=>{});
async function settled(s){
  const limit=Date.now()+2000;
  while(s.status.pending && Date.now()<limit)await new Promise(r=>setTimeout(r,5));
  assert.equal(s.status.pending,0);
}

test('rejects credentials, non-HTTPS, query tokens, origin changes and uncredited data',()=>{
  for(const urlTemplate of ['http://tiles.example.org/{z}/{x}/{y}.png',
    'https://name:password@tiles.example.org/{z}/{x}/{y}.png',
    origin+'/{z}/{x}/{y}.png?token=hidden',origin+'/../{z}/{x}/{y}.png',
    'https://tiles.example.org.fake.invalid/{z}/{x}/{y}.png']){
    assert.throws(()=>remoteRaster({...layer,urlTemplate},{origins:[origin]}),/approved/);
  }
  assert.throws(()=>remoteRaster({...layer,source:{...source,attribution:''}},{origins:[origin]}));
  assert.throws(()=>remoteRaster(layer,{origins:['http://127.0.0.1']}));
});

test('visible tile requests are anonymous, deduplicated and cached, export requires opt-in',async()=>{
  let calls=0;
  const s=session(async(url,config)=>{
    assert.equal(config.credentials,'omit');
    assert.equal(config.redirect,'error');
    assert.equal(config.referrerPolicy,'no-referrer');
    assert.ok(url.startsWith(origin+'/'));
    calls++;
    return image();
  });
  s.update(frame);s.update(frame);
  await settled(s);
  assert.equal(s.status.loaded,tiles.length);
  assert.equal(calls,tiles.length);
  s.update();s.update(frame);
  await settled(s);
  assert.equal(calls,tiles.length);
  assert.equal(renderMapSvg(frame,undefined,{raster:s.raster}),'');
  s.dispose();
  const allowed=session(async()=>image(),{allowExport:true});
  allowed.update(frame);
  assert.equal(renderMapSvg(frame,undefined,{raster:allowed.raster}),'');
  await settled(allowed);
  const svg=renderMapSvg(frame,undefined,{raster:allowed.raster});
  assert.match(svg,/data:image\/png/);
  assert.match(svg,/Example &amp; &lt;Grid&gt;/);
  assert.doesNotMatch(svg,/tiles\.example/);
  allowed.dispose();
});

test('failed PNGs remain explicit until retry and no-store tiles leave memory off screen',async()=>{
  let calls=0;
  const failures=[()=>new Response('busy',{status:503}),()=>new Response('<svg/>'),
    ()=>new Response('bad',{headers:{'content-type':'image/png'}}),
    ()=>new Response(bytes,{headers:{'content-type':'image/png','content-length':'8388608'}})];
  for(const fail of failures){
    let error=true;
    const s=session(async()=>{calls++;return error?fail():image('no-store')});
    s.update(frame);await settled(s);
    assert.equal(s.status.failed,tiles.length);
    const attempt=calls;
    s.update(frame);assert.equal(calls,attempt);
    error=false;s.retry();await settled(s);
    assert.equal(s.status.failed,0);
    assert.equal(s.status.loaded,tiles.length);
    s.update();
    assert.equal(s.raster.resolve(tiles[0]),undefined);
    s.dispose();
  }
});

test('zoom cancels stale work, late results cannot overwrite a new view and requests are bounded',async()=>{
  const requests=[];
  const s=session((url,{signal})=>new Promise(resolve=>requests.push({url,signal,resolve})));
  s.update(frame);
  const old=requests.slice();
  assert.ok(old.length<=4&&old.length>0);
  const next=ok(viewport(base,zoom(frame,4)));
  s.update(next);
  assert.ok(old.every(r=>r.signal.aborted));
  for(const request of old)request.resolve(image());
  await new Promise(r=>setImmediate(r));
  assert.equal(s.status.loaded,0);
  assert.ok(requests.filter(r=>!r.signal.aborted).length<=4);
  s.dispose();
  assert.ok(requests.every(r=>r.signal.aborted));
  assert.deepEqual(s.status,{pending:0,loaded:0,failed:0});
});

test('timeouts abort the transport and permit explicit retry',async()=>{
  const pending=[];
  const s=session((_,{signal})=>{pending.push(signal);return new Promise(()=>{});},{timeoutMs:100});
  s.update(frame);await settled(s);
  assert.equal(s.status.failed,tiles.length);
  assert.ok(pending.every(signal=>signal.aborted));
  s.dispose();
});

test('transport errors report one visible URL per attempt and never report cancellation',async()=>{
  const failed=[];
  let invalid=true;
  const provider=new TileSession(spec(async()=>invalid?new Response(null,{status:404}):image()),()=>{},url=>failed.push(url));
  const links=[...new Set(tiles.map(t=>t.url))].sort();
  try{
    provider.update(frame);
    await settled(provider);
    assert.deepEqual([...failed].sort(),links);
    provider.update(frame);
    assert.equal(failed.length,links.length);
    provider.retry();
    await settled(provider);
    assert.deepEqual(failed.slice(links.length).sort(),links);
    invalid=false;
    provider.retry();
    await settled(provider);
    assert.equal(failed.length,2*links.length);
    assert.equal(provider.status.failed,0);
  }finally{provider.dispose();}
  const late=new TileSession(spec(async()=>{throw Error('offline');}),()=>{},url=>failed.push(url));
  late.update(frame);
  late.update();
  late.dispose();
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(failed.length,2*links.length);
});
