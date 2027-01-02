import {clusterPositions, imageBoxes, lineLabels, overviewBox} from '../dist/decorations.js';
import {preparePointImage} from '@neural-maps/core';
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGeoHeatmapLayer, prepareRouteLayer, prepareFlowLayer, preparePointSymbol, preparePointLayer, getMapFeature, lonLatToPixel, prepareMap} from '@neural-maps/core';
import {layout, viewport, regionAt, renderMapSvg, zoom, targetAt, renderBase, renderOverlay, legend, clusterCamera, describe} from '../dist/scene.js';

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

test('line stroke and hollow marker preserve foreground order and apertures',()=>{
  const symbol=ok(preparePointSymbol({path:'M-10 -10H10V10H-10Z M-5 -5H5V5H-5Z'}));
  const ports=ok(preparePointLayer([{id:'east',coordinate:[4,0],symbol}],{id:'ports',radius:14}));
  const lines=ok(prepareRouteLayer([{id:'east',coordinates:[[1,0],[7,0]]}],{id:'coast',width:4}));
  const scene=ok(layout({...data,pointLayers:[ports],routeLayers:[lines]},360,240,0));
  const {x,y}=point(scene,4,0);
  assert.deepEqual(targetAt(scene,{x,y}),{kind:'route',id:'east',layerId:'coast'});
  assert.equal(targetAt(scene,{x:x+7,y}).kind,'point');
  assert.equal(targetAt(scene,{x,y:y+3}).kind,'region');
  const svg=renderOverlay(scene);
  assert.ok(svg.indexOf(scene.routeLayers[0].routes[0].path)<svg.indexOf('translate'));
  assert.ok(svg.includes('fill-rule="evenodd"'));
});

test('Core curve, endpoints, ribbon and picking agree under zoom and roll',()=>{
  for (const shape of ['stroke','ribbon']) {
    const flows=ok(prepareFlowLayer([{id:'arc',from:[-6,1],to:[4,-1],weight:7}],
      {id:'trade',arrow:true,curvature:0.25,body:{shape}}));
    const base=ok(layout({...data,routeLayers:[flows]},480,300,18));
    const scene=ok(viewport({status:'ok',value:base},zoom(base,1.15)));
    const route=scene.routeLayers[0].routes[0];
    const c=route.curves[0],mid=k=>(c.start[k]+2*c.control[k]+c.end[k])/4;
    const target=targetAt(scene,{x:mid('x'),y:mid('y')});
    assert.deepEqual(target,{kind:'route',id:'arc',layerId:'trade'});
    assert.equal(describe(scene,target,[]).value,7);
    const svg=renderMapSvg(scene,target);
    assert.ok(svg.includes(route.endMarker.path));
    assert.ok(svg.includes(shape==='stroke'?route.path:route.body.parts[0].fillPath));
    assert.ok(svg.includes('#d97706'));
  }
});

test('cluster camera retains coincident originals and respects the maximum',()=>{
  const layer=ok(preparePointLayer(['a','b'].map(id=>({id,coordinate:[4,0]})),
    {id:'sites',cluster:{enabled:true,algorithm:'grid',minPoints:2}}));
  const scene=ok(layout({...data,pointLayers:[layer],maxZoom:5},380,240,0));
  const group=scene.pointLayers[0].points[0];
  assert.deepEqual(describe(scene,targetAt(scene,group),[]).memberIds,['a','b']);
  const camera=clusterCamera(scene,'sites',group.id);
  assert.equal(camera.zoom,5);
  assert.equal(clusterCamera(scene,'sites','absent'),undefined);
  const expanded=ok(viewport({status:'ok',value:scene},camera));
  assert.deepEqual(expanded.pointLayers[0].points[0].memberIds,['a','b']);
});

test('shared axes and cell contours follow the camera before polygon picking',()=>{
  const area=ok(prepareGeoHeatmapLayer([{id:'cell',coordinate:[4,0],value:68}],{
    id:'cells',source:map.source,colSize:1,rowSize:1,
  }));
  const model={...data,areaLayers:[area],sharedScale:{domain:[0,100],colors:['#124455','#33aabb']}};
  const base=ok(layout(model,360,240,0));
  const frame=ok(viewport({status:'ok',value:base},{zoom:1.2,panX:15,panY:5}));
  const target=targetAt(frame,point(frame,4,0));
  assert.deepEqual(target,{kind:'area',layerId:'cells',id:'cell'});
  assert.equal(describe(frame,target,[]).value,68);
  assert.equal(targetAt(frame,point(frame,5,0)).kind,'region');
  assert.deepEqual(legend(model).domain,[0,100]);
  assert.ok(renderOverlay(frame,target).includes(frame.areaLayers[0].features[0].color));
});

test('returning to normal zoom also recenters the map for page scrolling',()=>{
  const moved=ok(viewport({status:'ok',value:frame},{zoom:2,panX:45,panY:-52}));
  assert.deepEqual(zoom(moved,0.2,{x:10,y:15}),{zoom:1,panX:0,panY:0});
});

test('a rotated bottom anchor respects the Core image footprint and ignores foreign URIs',()=>{
  const pin=ok(preparePointImage({width:12,height:16,anchor:[.5,1]}));
  const pins=ok(preparePointLayer([{id:'one',coordinate:[4,0],symbol:pin,rotation:90}],{radius:20,id:'pins'}));
  const scene=ok(layout({...data,pointLayers:[pins]},320,240,0));
  const uri='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const images=new Map([[pin,uri]]);
  const [box]=imageBoxes(scene,images);
  const marker=scene.pointLayers[0].points[0];
  assert.ok(Math.abs(box.x-marker.x-box.height/2)<1e-6);
  assert.equal(targetAt(scene,box).id,'one');
  assert.ok(renderMapSvg(scene,undefined,{images}).includes(uri));
  for(const bad of ['https://example.org/bad.png',uri+'" onload="bad']) {
    images.set(pin,bad);
    assert.deepEqual(imageBoxes(scene,images),[]);
    assert.doesNotMatch(renderMapSvg(scene,undefined,{images}),/<image/);
  }
});

test('line labels use the projected tangent, escape XML and hide duplicates',()=>{
  const routes=ok(prepareRouteLayer(['a','b'].map(id=>({id,name:'<Pass> & East',coordinates:[[7,2],[1,-1],[-6,-2]]})),{id:'lines'}));
  const scene=ok(layout({...data,routeLayers:[routes]},480,320,0));
  const labels=lineLabels(scene);
  assert.equal(labels.length,1);
  assert.ok(Math.abs(labels[0].rotation)<90);
  assert.equal(targetAt(scene,labels[0].sourceAnchor).kind,'route');
  assert.ok(Math.hypot(labels[0].x-labels[0].sourceAnchor.x,labels[0].y-labels[0].sourceAnchor.y)>8);
  assert.match(renderMapSvg(scene,undefined,{lineLabels:true}),/&lt;Pass&gt; &amp; East/);
  assert.doesNotMatch(renderMapSvg(scene),/<text/);
});

test('short-route captions clear the complete visible stroke at mobile, tablet and desktop zooms',()=>{
  const routes=ok(prepareRouteLayer([
    {id:'short',name:'Long Atlantic route',coordinates:[[-2,0],[-.5,.15],[1,0]]},
    {id:'near',name:'Nearby route',coordinates:[[-2,.8],[-.5,1],[1,.8]]},
  ],{id:'paths',width:3,color:'#13497b'}));
  for(const [width,height] of [[180,140],[320,240],[768,360]])for(const zoom of [1,2,4]){
    const initial=ok(layout({...data,projection:'equirectangular',routeLayers:[routes]},width,height,0));
    const scene=ok(viewport({status:'ok',value:initial},{zoom,panX:0,panY:0}));
    const labels=lineLabels(scene);
    assert.ok(labels.length>=1,`${width} × ${height} zoom ${zoom}`);
    assert.equal(new Set(labels.map(label=>label.id)).size,labels.length);
    for(const label of labels){
      const [,id]=JSON.parse(label.id),route=scene.routeLayers[0].routes.find(route=>route.id===id);
      assert.ok(route);
      const angle=label.rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
      const w=label.width/2,h=label.lineHeight/2,extentX=Math.abs(cos)*w+Math.abs(sin)*h,extentY=Math.abs(sin)*w+Math.abs(cos)*h;
      assert.ok(label.x-extentX>=-1e-8&&label.x+extentX<=width+1e-8&&label.y-extentY>=-1e-8&&label.y+extentY<=height+1e-8);
      assert.ok(Math.hypot(label.x-label.sourceAnchor.x,label.y-label.sourceAnchor.y)>8);
      // Sample all visible route segments densely in the rotated caption's
      // coordinates. The background and stroke radius must be disjoint.
      for(const line of route.lines)for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)));
        for(let j=0;j<=steps;j++){
          const x=a.x+(b.x-a.x)*j/steps,y=a.y+(b.y-a.y)*j/steps;
          if(x<0||x>width||y<0||y>height)continue;
          const dx=x-label.x,dy=y-label.y;
          assert.ok(Math.abs(dx*cos+dy*sin)>w+route.width/2||Math.abs(-dx*sin+dy*cos)>h+route.width/2,
            `Caption overlaps route ${id} at ${width} × ${height} zoom ${zoom}`);
        }
      }
    }
  }
});

test('split interpolation tracks original members, not recycled grid IDs',()=>{
  const make=(points,scale)=>({pointLayers:[{id:'stations',points}],viewTransform:{scale,offsetX:-10,offsetY:0}});
  const origin=make([{id:'cell',count:2,memberIds:['a','b'],x:30,y:40}],1);
  const frame=make([{id:'cell',count:1,memberIds:['c'],x:100,y:160},
                    {id:'a',count:1,memberIds:['a'],x:90,y:100}],2);
  const positions=clusterPositions(origin,frame,.5);
  assert.equal(positions.size,1);
  assert.deepEqual(positions.get('["stations","a"]'),{x:80,y:90});
});

test('locator follows a displaced zoom and remains within the base',()=>{
  const scene=ok(viewport({status:'ok',value:frame},{zoom:2,panX:36,panY:0}));
  assert.deepEqual(overviewBox(scene,120),{left:24,top:20,width:60,height:40});
  assert.deepEqual(overviewBox(frame,120),{left:0,top:0,width:120,height:80});
});

test('fitting independent geometry preserves the base and rejects coordinate space mismatches',()=>{
  const input={type:'FeatureCollection',features:[
    {id:'focus',type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring(3,-1,5,1)]}},
  ]};
  const focus=ok(prepareMap(input,{source:map.source}));
  const small=ok(layout({...data,viewGeometry:focus},360,240,0));
  const center=point(small,4,0);
  assert.ok(Math.abs(center.x-180)<1 && Math.abs(center.y-120)<1);
  assert.equal(regionAt(small,center),'east');
  assert.equal(small.baseFeatures.length,frame.baseFeatures.length);
  assert.ok(Math.abs(point(small,5,0).x-center.x)>Math.abs(point(frame,5,0).x-point(frame,4,0).x));
  const planar=ok(prepareMap(input,{source:map.source,coordinateSpace:'planar'}));
  assert.equal(layout({...data,viewGeometry:planar},360,240,0).diagnostic.code,'COORDINATE_SPACE_MISMATCH');
});

test('formatters cannot inject native tooltip markup into exported geometry',()=>{
  const formatted=ok(layout({...data,formatRegion:()=>'<not-a-region/>',formatTooltip:()=>'<not-a-tooltip/>'},360,240,0));
  assert.equal(renderMapSvg(formatted),renderMapSvg(frame));
});

test('Lambert standard parallels and central meridian survive geographic roll and zoom',()=>{
  const model={...data,projection:'lambertConformalConic',centralMeridian:14,parallels:[46,50],latitudeLimit:85};
  for(const roll of [0,20]) {
    const base=ok(layout(model,380,270,roll));
    assert.equal(base.projection,'lambertConformalConic');
    const anchor=point(base,4,0);
    const moved=ok(viewport({status:'ok',value:base},zoom(base,2,anchor)));
    assert.equal(regionAt(moved,anchor),'east');
    assert.notDeepEqual(point(ok(layout({...model,centralMeridian:-10},380,270,roll)),4,0),anchor);
  }
  assert.equal(layout({...model,parallels:[90,-90]},380,270,0).status,'invalid');
});

test('orthographic sector hit testing follows measured limb and filters unsafe paint',()=>{
  const model={...data,projection:'orthographic',globeCenter:[4,0],sectors:[
    {id:'east',weight:50,radius:1.6,color:'#118899'},
    {id:'west',weight:50,radius:1.3,color:'#cc4455'},
    {id:'invalid',weight:10,radius:1.3,color:'url(bad)'},
  ]};
  for(const [w,h] of [[360,240],[250,390]]) {
    const f=ok(layout(model,w,h,0));
    const {scale,offsetX:x,offsetY:y}=f.transform;
    const at=k=>targetAt(f,{x:x+k*scale,y},undefined,model)?.id;
    assert.equal(at(1.5),'east');
    assert.equal(at(-1.2),'west');
    assert.equal(at(-1.5),undefined);
    assert.equal(at(1.7),undefined);
    const svg=renderMapSvg(f,undefined,model);
    assert.match(svg,/<circle/);
    assert.match(svg,/#118899/);
    assert.doesNotMatch(svg,/url\(bad/);
    assert.equal(targetAt(f,{x,y},undefined,{trackRegions:false}),undefined);
  }
});

import {chartAt,chartSvg,dragCoordinate,highlightSvg,mapCaptions} from '../dist/studio.js';

test('chart arcs and hit testing follow the region under resize and camera moves',()=>{
  const charts=[{id:'east',radius:18,hole:.5,offset:{x:.04,y:-.04},parts:[
    {id:'left',value:1,color:'#812084'},{id:'right',value:3,color:'#118899'},
    {id:'bad',value:3,color:'url(bad)'},
  ]}];
  for(const [w,h] of [[250,360],[480,225]]){
    const base=layout(data,w,h,0);
    for(const f of [ok(base),ok(viewport(base,zoom(ok(base),1.25)))]){
      const a=getMapFeature(f,'east').anchor;
      const x=a.x+.04*w,y=a.y-.04*h;
      assert.deepEqual(chartAt(f,{x:x+10,y:y-10},charts),{regionId:'east',partId:'left',value:1});
      assert.equal(chartAt(f,{x:x-14,y},charts)?.partId,'right');
      assert.equal(chartAt(f,{x,y},charts),undefined);
      assert.equal(chartAt(f,{x:x+19,y},charts),undefined);
      const svg=chartSvg(f,charts);
      assert.ok(renderMapSvg(f,undefined,{charts}).includes(svg));
      assert.doesNotMatch(svg,/bad|NaN/);
    }
  }
});

test('inverse drag uses the Core camera and ignores positions outside the host',()=>{
  for(const projection of ['equalEarth','mercator','miller','equirectangular']){
    const base=layout({...data,projection},430,295,18);
    const f=ok(viewport(base,zoom(ok(base),1.2)));
    const back=dragCoordinate(f,point(f,3,1));
    assert.ok(Math.hypot(back[0]-3,back[1]-1)<1e-5);
    assert.equal(dragCoordinate(f,{x:-1,y:145}),undefined);
    assert.equal(dragCoordinate(f,{x:NaN,y:145}),undefined);
  }
});

test('controlled highlights distinguish equal IDs, captions escape XML and hide collisions',()=>{
  const layer=ok(preparePointLayer([{id:'east',coordinate:[4,0]}],{id:'cities',radius:6}));
  const f=ok(layout({...data,pointLayers:[layer]},360,250,0));
  const region={kind:'region',id:'east'},city={kind:'point',layerId:'cities',id:'east'};
  const svg=highlightSvg(f,[region,city]);
  assert.match(svg,/circle/);
  assert.match(svg,/#a1410c/);
  assert.equal(highlightSvg(f,[{...city,layerId:'missing'}]),'');
  assert.equal(highlightSvg(f,[]),'');
  const captions=[{id:'p',text:'<city>',target:city,priority:5},{id:'q',text:'X',target:city}];
  assert.deepEqual(mapCaptions(f,captions).map(c=>c.id),['p']);
  assert.match(renderMapSvg(f,undefined,{captions}),/&lt;city&gt;/);
});

import {prepareRasterLayer} from '@neural-maps/core';
import {worldTile,rasterTiles,insetView} from '../dist/presentation.js';

test('z order controls both vector output and hit priority at overlapping entities',()=>{
  const points=ok(preparePointLayer([{id:'pin',coordinate:[4,0]}],{id:'p',color:'#a5581c',radius:8}));
  for(const zIndex of [-1,3]){
    const model={...data,pointLayers:[points],layerOrder:[{target:{kind:'point',layerId:'p'},zIndex}]};
    const f=ok(layout(model,380,245,0));
    const at=point(f,4,0);
    assert.equal(targetAt(f,at,undefined,model).kind,zIndex>0?'point':'region');
    const svg=renderMapSvg(f,undefined,model);
    assert.ok(svg.includes('#a5581c'));
    assert.equal(svg.indexOf('#a5581c')>svg.indexOf('#abcdef'),zIndex>0);
  }
});

test('raster resolves PNGs only and camera changes Core XYZ tile coverage',()=>{
  const layer=ok(prepareRasterLayer({id:'local',urlTemplate:'/tiles/{z}/{x}/{y}.png',source:map.source,maxZoom:4}));
  const raster={layer,grid:true,resolve:tile=>worldTile(frame,tile,true)};
  const model={...data,raster,projection:'mercator'};
  const base=layout(model,360,260,0), f=ok(base);
  const tiles=rasterTiles(f,raster);
  assert.ok(tiles.length);
  assert.equal(tiles.length,f.rasterLayers[0].tiles.length);
  assert.deepEqual(rasterTiles(f,{layer,resolve:()=>'<unsafe>'}),[]);
  assert.match(renderMapSvg(f,undefined,model),/data:image\/png;base64,iVBOR/);
  const close=ok(viewport(base,zoom(f,2)));
  assert.ok(close.rasterLayers[0].zoom>=f.rasterLayers[0].zoom);
});

test('inset camera remains independent and screen-space hits follow Core',()=>{
  const model={...data,insets:[{id:'small',featureIds:['east'],viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]};
  const base=layout(model,380,260,0),f=ok(base);
  const main=viewport(base,zoom(f,1.6));
  const result=ok(insetView(main,{id:'small',zoom:1.75}));
  assert.equal(result.camera.zoom,1.6);
  assert.equal(result.insets[0].frame.camera.zoom,1.75);
  assert.equal(f.insets[0].frame.camera.zoom,1);
  assert.match(renderMapSvg(result),/overflow="hidden"/);
  assert.equal(regionAt(result,getMapFeature(result,'east').anchor),'east');
});

test('theme and texture preserve source geometry and reject untrusted paint',()=>{
  const options={paint:{background:'#112233',border:'url(bad)',texture:'hatch'}};
  const svg=renderMapSvg(frame,undefined,options);
  assert.match(svg,/#112233/);
  assert.match(svg,/l3 -3/);
  assert.doesNotMatch(svg,/url\(bad/);
  assert.equal(regionAt(frame,point(frame,4,0)),'east');
});

import {orderedLayers} from '../dist/scene.js';

test('native planes and SVG export share the Core stack for text, images and source',()=>{
  const pin=ok(preparePointImage({width:12,height:16,anchor:[.5,.5]}));
  const points=ok(preparePointLayer([{id:'one',coordinate:[4,0],symbol:pin}],{radius:20,id:'pins'}));
  const images=new Map([[pin,'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=']]);
  const captions=[{id:'p',text:'<city>',target:{kind:'point',id:'one',layerId:'pins'},rotation:30},
    {id:'m',text:'West',marker:true,target:{kind:'region',id:'west'}}];
  for(const zIndex of [-4,4]){
    const model={...data,images,captions,pointLayers:[points],layerOrder:[
      {target:{kind:'labels'},zIndex},{target:{kind:'point',layerId:'pins'},zIndex:-2},
      {target:{kind:'markers'},zIndex:2}]};
    const f=ok(layout(model,360,240,0));
    const planes=orderedLayers(f,undefined,model);
    const keys=planes.map(p=>p.key);
    assert.deepEqual(keys,zIndex>0?['point-pins','source','markers','labels']:['labels','point-pins','source','markers']);
    assert.equal(planes.find(p=>p.key==='point-pins').images.length,1);
    const svg=renderMapSvg(f,undefined,model);
    assert.equal(svg.split('<image ').length,2);
    assert.equal(svg.split('&lt;city&gt;').length,2);
    assert.ok(svg.indexOf('<image ')<svg.indexOf('#abcdef'));
    assert.equal(svg.indexOf('&lt;city&gt;')>svg.indexOf('#abcdef'),zIndex>0);
    assert.equal(targetAt(f,point(f,4,0),undefined,model).kind,zIndex>0?'point':'region');
  }
});

test('child sectors partition the parent angle, with a safe fallback for bad subtotals',()=>{
  const {x,y}=getMapFeature(frame,'east').anchor;
  const chart={id:'east',radius:30,hole:0,offset:{x:0,y:0},parts:[
    {id:'wind',value:60,color:'#112233',children:[
      {id:'a',value:36,color:'#445566'},{id:'b',value:24,color:'#778899'}]},
    {id:'hydro',value:40,color:'#334455'},
  ]};
  const hit=(dx,dy)=>chartAt(frame,{x:x+dx,y:y+dy},[chart])?.partId;
  assert.equal(hit(10,0),'wind');
  assert.equal(hit(25,0),'a');
  assert.equal(hit(0,25),'b');
  assert.equal(hit(-25,0),'hydro');
  assert.match(chartSvg(frame,[chart]),/#778899/);
  chart.parts[0].children[1].value=20;
  assert.equal(hit(25,0),'wind');
  assert.doesNotMatch(chartSvg(frame,[chart]),/#778899/);
});

test('inset pan and focal zoom survive simultaneous main camera changes',()=>{
  for(const [w,h] of [[320,240],[550,280]]){
    const base=layout({...data,insets:[{id:'small',featureIds:['east'],
      viewport:{x:3,y:61,width:35,height:35,units:'percent'},padding:4,zoomLimits:[1,5]}]},w,h,0);
    const f=ok(base),inner=f.insets[0].frame;
    const camera=zoom(inner,2,{x:inner.width*.45,y:inner.height*.55});
    const settings={id:'small',...camera,panX:camera.panX+6};
    const main=ok(insetView(viewport(base,zoom(f,1.3)),settings));
    const actual=main.insets[0].frame.camera;
    assert.equal(actual.zoom,2);
    assert.ok(Math.abs(actual.panX-settings.panX)<1e-6);
    assert.ok(Math.abs(actual.panY-settings.panY)<1e-6);
    assert.equal(main.camera.zoom,1.3);
    assert.equal(f.insets[0].frame.camera.zoom,1);
  }
});

import {inflateSync} from 'node:zlib';
import {textureImage,tilePng} from '../dist/presentation.js';

test('RGBA tiles clip to chosen islands and preserve transparent holes through zoom',()=>{
  const texture={width:1,height:1,rgba:Uint8Array.of(10,15,20,255),regionIds:['west']};
  const paint={texture};
  assert.throws(()=>tilePng(257,texture.rgba),RangeError);
  assert.equal(textureImage(frame,{texture:{...texture,width:20}}),undefined);
  for(const f of [frame,ok(viewport({status:'ok',value:frame},zoom(frame,1.15)))]){
    const image=textureImage(f,paint);
    const png=Buffer.from(image.uri.split(',')[1],'base64');
    const w=png.readUInt32BE(16),h=png.readUInt32BE(20);
    const scan=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
    const alpha=(lon,lat)=>{
      const p=point(f,lon,lat);
      return scan[Math.floor(p.y*h/f.height)*(4*w+1)+4*Math.floor(p.x*w/f.width)+4];
    };
    assert.equal(alpha(-8,0),255);
    assert.equal(alpha(-5,0),0);
    assert.equal(alpha(4,0),0);
    assert.ok(renderMapSvg(f,undefined,{paint}).includes(image.uri));
  }
});

test('Core rich runs retain styles, bounds and escaped text on ordered export',()=>{
  const richText={lines:[{runs:[{text:'X & <Y>',fontWeight:'bold',color:'#114455'}]},
    {runs:[{text:'12',fontStyle:'italic',fontSize:12}]}]};
  const model={...data,captions:[{id:'east',target:{kind:'region',id:'east'},text:'fallback',richText,
    offset:{x:-40,y:0}}],layerOrder:[{target:{kind:'labels'},zIndex:3}]};
  const f=ok(layout(model,360,240,0));
  const [label]=mapCaptions(f,model.captions);
  assert.equal(label.rich.runs.length,2);
  assert.ok(label.rich.height>=32);
  assert.equal(targetAt(f,{x:label.x,y:label.y+11},undefined,model).id,'east');
  const svg=renderMapSvg(f,undefined,model);
  assert.match(svg,/X &amp; &lt;Y&gt;/);
  assert.match(svg,/font-style="italic"/);
  assert.match(svg,/font-weight="bold"/);
  assert.doesNotMatch(svg,/<Y>/);
});

test('caption placement follows the Core priority list when two anchors coincide',()=>{
  const f=ok(layout(data,360,240,0));
  const a={id:'a',text:'A',target:{kind:'region',id:'east'},offset:{x:-40,y:0}};
  const labels=mapCaptions(f,[a,{...a,id:'b',text:'B',distance:16,positions:['center','above','below']}]);
  assert.equal(labels.length,2);
  assert.notEqual(labels[0].y,labels[1].y);
});

test('native layout keeps zoom, visibility, color and class masks consistent with selection and export',()=>{
  const options={...data,colors:{east:'#aa1133'},zoomLimits:[.5,8],padding:6,
    regionVisibility:{visibleIds:['east']}};
  const f=ok(layout(options,360,240,0));
  assert.equal(getMapFeature(f,'east').color,'#aa1133');
  assert.equal(describe(f,{kind:'region',id:'west'},[]),undefined);
  assert.equal(regionAt(f,point(f,-9,0)),undefined);
  assert.equal(regionAt(f,point(f,4,0)),'east');
  assert.match(renderMapSvg(f),/#aa1133/);
  assert.equal(zoom(f,.02).zoom,.5);
  assert.equal(zoom(f,20).zoom,8);
  assert.equal(layout({...data,zoomLimits:[12,1]},360,240,0).status,'invalid');
  assert.equal(layout({...data,regionVisibility:{hiddenIds:['unknown']}},360,240,0).status,'invalid');
  const fit=ok(layout({...data,viewBounds:{left:-.3,top:-.3,right:.3,bottom:.3}},360,240,0));
  assert.notEqual(fit.transform.scale,frame.transform.scale);
  const masked=ok(layout({...data,scale:{classes:[{to:5,color:'#334455'},{from:6,color:'#668899'}]},
    hiddenColorClasses:{regions:[1]}},360,240,0));
  assert.equal(regionAt(masked,point(masked,4,0)),undefined);
  assert.equal(describe(masked,{kind:'region',id:'east'},[]),undefined);
});

test('interaction rules fall through visible layers independently for hover and taps',()=>{
  const ports=ok(preparePointLayer([{id:'pin',coordinate:[4,0]}],{id:'ports',radius:8}));
  const lines=ok(prepareRouteLayer([{id:'axis',coordinates:[[1,0],[7,0]]}],{id:'axis',width:5}));
  const options={...data,pointLayers:[ports],routeLayers:[lines]};
  const f=ok(layout(options,360,240,0)), xy=point(f,4,0);
  const hit=(interaction,cap)=>targetAt(f,xy,undefined,{interaction},cap)?.kind;
  const rules={layers:{ports:{selection:false},axis:{hover:false}}};
  assert.equal(hit(rules,'hover'),'point');
  assert.equal(hit(rules,'selection'),'route');
  assert.equal(hit({tracking:false,layers:{ports:{tracking:true}}}),undefined);
  assert.equal(hit({layers:{ports:{tracking:false},axis:{tracking:false}}}),'region');
  const hidden=ok(layout({...options,hiddenLayers:['ports','axis']},360,240,0));
  assert.equal(targetAt(hidden,point(hidden,4,0))?.kind,'region');
  assert.equal(hidden.pointLayers.length+hidden.routeLayers.length,0);
  assert.equal(targetAt(hidden,point(hidden,4,0),undefined,{interaction:{regions:{selection:false}}}),undefined);
});

test('native SVG combines identical boundaries without introducing artificial seams or filling holes',()=>{
  const svg=renderBase(frame);
  assert.equal(svg.match(/<path /g)?.length,2);
  assert.match(svg,/fill-rule="evenodd"[^>]+stroke-width=/);
  assert.equal(regionAt(frame,point(frame,-5,0)),undefined);
  const polar = ok(prepareMap({type:'FeatureCollection',features:[
    {type:'Feature',id:'cap',properties:{},geometry:{type:'Polygon',coordinates:[
      [[-180,-87],[90,-87],[0,-87],[-90,-87],[-180,-87]],
      [[-180,-72],[-90,-73],[0,-68],[90,-76],[-180,-72]],
    ]}},
  ]},{source:map.source}));
  const clipped=ok(layout({map:polar,title:'Polar',data:[]},360,240,0));
  const split = clipped.baseFeatures.filter(f=>f.path && f.boundaryPath!==undefined && f.boundaryPath!==f.path);
  assert.ok(split.length);
  for (const f of split) {
    assert.ok(!renderBase(clipped).includes('d="'+f.path+'" fill="none"'));
  }
});

import {doubleTapView,constrainPan,zoomFactor,limitClusterZoom} from '../dist/navigation.js';
import {insetPoint,insetSize} from '../dist/insets.js';
import {mapInsetAt} from '@neural-maps/core';
import {tooltipContent,tooltipStyle} from '../dist/tooltip.js';

test('double taps fit only selectable features and zoom through holes',()=>{
  for(const [w,h] of [[360,240],[280,500],[640,310]]) {
    const f=ok(layout(data,w,h,0));
    const at=point(f,4,0);
    const fit=doubleTapView(f,at);
    assert.equal(fit.region,w===640?undefined:'east');
    assert.ok(fit.camera.zoom>1);
    const enlarged=ok(viewport({status:'ok',value:f},fit.camera));
    const repeat=doubleTapView(enlarged,point(enlarged,4,0));
    assert.equal(repeat.region,undefined);
    assert.ok(repeat.camera.zoom>fit.camera.zoom);
    for(const a of [point(f,-5,0),{x:1,y:1}]){
      assert.equal(doubleTapView(f,a).region,undefined);
      assert.equal(doubleTapView(f,a).camera.zoom,2);
    }
    assert.equal(doubleTapView(f,at,{doubleClick:false}),undefined);
    assert.equal(doubleTapView(f,at,{},false).region,undefined);
    assert.equal(doubleTapView(f,{x:NaN,y:0}),undefined);
    const requested=doubleTapView(f,at,{doubleClick:'zoom',zoomFactor:1.75,panBounds:'none'});
    assert.equal(requested.region,undefined);
    assert.deepEqual(requested.camera,zoom(f,1.75,at));
  }
  assert.equal(zoomFactor({zoomFactor:Infinity}),2);
});

test('panning bounds use the projected layout, include a gutter and exempt free pan and globes',()=>{
  const delta={panX:1e6,panY:-1e6,zoom:2};
  for(const rotation of [0,47]){
    const f=ok(layout(data,480,250,rotation));
    const limited=constrainPan(f,delta);
    assert.ok(limited.panX<480 && limited.panY>-480);
    assert.deepEqual(constrainPan(f,limited),limited);
    assert.equal(constrainPan(f,delta,{panBounds:'none'}),delta);
    const reverse=constrainPan(f,{panX:-1e6,panY:1e6,zoom:2});
    assert.ok(reverse.panX<limited.panX && reverse.panY>limited.panY);
  }
  assert.equal(constrainPan(ok(layout({...data,projection:'orthographic'},360,240,0)),delta),delta);
  const target={zoom:6,panX:90,panY:-120};
  assert.deepEqual(limitClusterZoom(frame,target,2),{zoom:2,panX:30,panY:-40});
  assert.equal(limitClusterZoom(frame,target),target);
});

test('ellipse and polygon use the Core viewport and local canvas even below 64 pixels',()=>{
  for(const shape of [{shape:'ellipse'},{fieldUnits:'percent',field:[{x:50,y:0},{x:100,y:100},{x:0,y:100}]}]){
    const f=ok(layout({...data,insets:[{id:'east-view',featureIds:['east'],...shape,
      background:'#abc123',borderColor:'#345678',borderWidth:2,padding:2,
      viewport:{x:10,y:15,width:48,height:36,units:'pixels'}}]},360,240,0));
    const i=f.insets[0],size=insetSize(i);
    assert.equal(size.width,48);
    assert.equal(size.height,36);
    assert.ok(i.frame.height>=64);
    assert.deepEqual(insetPoint(i,{x:24,y:18}),{x:i.frame.width/2,y:i.frame.height/2});
    assert.equal(mapInsetAt(f,11,16),undefined);
    assert.equal(mapInsetAt(f,34,33)?.id,i.id);
    const svg=renderMapSvg(f);
    assert.match(svg,/width="48" height="36" viewBox="0 0 [^"]+"/);
    assert.match(svg,/clip-path="url\(#native-inset-0\)"/);
    assert.match(svg,/fill="#abc123"/);
    assert.match(svg,/stroke="#345678"/);
    assert.match(svg,shape.shape?/<clipPath [^>]+><path d="M0 [^"]+A/:/<clipPath [^>]+><path d="M[^"]+L/);
  }
});

test('tooltip precedence, null content, errors, safe styles and suppression',()=>{
  const item={kind:'point',id:'pin',layerId:'cities',value:null,name:'A',path:[]};
  const rule={formatter:()=>'global',kinds:{point:{formatter:()=>'point'}},
    layers:{cities:{nullFormatter:()=>({title:'No value',lines:['A','B']})}}};
  const errors=[];
  const tip=(o,x=item)=>tooltipContent(x,o,()=>'default',e=>errors.push(e.message));
  assert.equal(tip(rule),'No value\nA\nB');
  assert.equal(tip(rule,{...item,value:1}),'point');
  assert.equal(tip({formatter:()=>false}),undefined);
  assert.equal(tip({formatter:()=>{throw Error('format')}}),'A');
  assert.deepEqual(errors,['format']);
  assert.equal(tip(undefined),'default');
  assert.deepEqual(tooltipStyle({maxWidth:Infinity,color:'url(x)',background:'#123abc'}),{color:'#ffffff',backgroundColor:'#123abc'});
});

test('caption style changes the measured Core layout and the exported native runs',()=>{
  const captions=[{id:'a',text:'Hi',target:{kind:'region',id:'east'}}];
  const labels={fontSize:18,lineHeight:24,fontWeight:'bold',fontStyle:'italic',color:'#003366',rotation:10};
  const [a]=mapCaptions(frame,captions,labels);
  assert.ok(a.width>mapCaptions(frame,captions)[0].width);
  assert.equal(a.rich.height,24);
  assert.equal(a.rich.runs[0].fontSize,18);
  assert.match(renderMapSvg(frame,undefined,{captions,labels}),/fill="#003366" font-size="18" font-weight="bold" font-style="italic"/);
  assert.deepEqual(mapCaptions(frame,captions,{enabled:false}),[]);
});

import {resolveReference} from '../dist/scene.js';
test('reference activation routes to the owning view and rejects wrong views or point kinds',()=>{
  const inner=ok(layout({...data,insets:[{id:'east-view',featureIds:['east'],
    viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]},360,240,0));
  const ref={kind:'region',id:'east'};
  assert.equal(resolveReference(inner,ref,[]).viewId,'east-view');
  assert.equal(resolveReference(inner,{...ref,viewId:'main'},[]),undefined);
  assert.equal(resolveReference(inner,{...ref,viewId:'missing'},[]),undefined);
  assert.equal(resolveReference(inner,null,[]),undefined);
  const position=getMapFeature(inner,'east').anchor;
  assert.equal(targetAt(inner,position).viewId,'east-view');
  const sites=ok(preparePointLayer(['a','b'].map(id=>({id,coordinate:[4,0]})),
    {id:'sites',cluster:{enabled:true,algorithm:'grid',minPoints:2}}));
  const f=ok(layout({...data,pointLayers:[sites]},380,240,0));
  const group=f.pointLayers[0].points[0];
  const target={layerId:'sites',id:group.id};
  assert.deepEqual(resolveReference(f,{...target,kind:'cluster'},[]).memberIds,['a','b']);
  assert.equal(resolveReference(f,{...target,kind:'point'},[]),undefined);
  assert.equal(resolveReference(f,{...target,kind:'bubble'},[]),undefined);
});

import {gestureView,gestureViewAt,linkedCameras} from '../dist/insets.js';
import {tipAnchor,tipPlacement} from '../dist/tooltip-placement.js';

const insetSpec={id:'small',featureIds:['east'],shape:'ellipse',padding:3,
  zoomLimits:[1,3],viewport:{x:3,y:61,width:33,height:31,units:'percent'}};

test('syncInsetZoom mirrors the absolute scale, keeps centers and skips controlled cameras',()=>{
  const base=ok(layout({...data,insets:[insetSpec]},380,260,0));
  const root=ok(insetView({status:'ok',value:base},{id:'small',zoom:1.5,panX:7,panY:-5}));
  const open=()=>false;
  assert.deepEqual(linkedCameras(root,'main',6,open).get('small'),{zoom:3,panX:14,panY:-10});
  assert.deepEqual(linkedCameras(root,'small',2,open).get('main'),{zoom:2,panX:0,panY:0});
  assert.equal(linkedCameras(root,'main',1,open).size,0,'panning alone must not rescale an inset');
  for(const id of ['small','main']){
    assert.equal(linkedCameras(root,id,2,v=>v==='main').size,0);
    assert.equal(linkedCameras(root,id,2,v=>v==='small').size,0);
  }
  assert.equal(root.insets[0].frame.camera.zoom,1.5);
  assert.equal(root.camera.zoom,1);
});

test('ellipse and polygon gestures use Core ownership and scale logical deltas only inside',()=>{
  for(const [w,h] of [[310,218],[735,311]]){
    for(const shape of [{shape:'ellipse'},{shape:undefined,fieldUnits:'percent',field:[{x:50,y:0},{x:100,y:100},{x:0,y:100}]}]){
      const root=ok(layout({...data,insets:[{...insetSpec,...shape}]},w,h,0));
      const {bounds:b,frame:f}=root.insets[0];
      const center={x:(b.right-b.left)/2,y:(b.bottom-b.top)/2};
      const edge=gestureView(root,'small',{x:1,y:1});
      const inner=gestureView(root,'small',center);
      assert.equal(gestureViewAt(root,{x:b.left+1,y:b.top+1}).id,'main');
      const origin={x:b.left+center.x,y:b.top+center.y};
      const plotView=gestureViewAt(root,origin);
      assert.equal(plotView.id,inner.id);
      assert.deepEqual(plotView.anchor(origin),inner.anchor(center));
      assert.deepEqual(plotView.delta({x:2,y:-1}),inner.delta({x:2,y:-1}));
      assert.equal(edge.id,'main');
      assert.deepEqual(edge.delta(center),center);
      assert.deepEqual(edge.anchor(center),{x:b.left+center.x,y:b.top+center.y});
      assert.equal(inner.id,'small');
      assert.ok(Math.abs(inner.delta(center).x-f.width/2)<1e-8);
      assert.ok(Math.abs(inner.anchor(center).y-f.height/2)<1e-8);
      assert.equal(gestureView(root,'missing',center),undefined);
    }
  }
});

test('Core resolves tooltip anchors after inset scaling, and pointer coordinates override only pointer mode',()=>{
  for(const [w,h] of [[320,216],[720,300]]){
    const base=ok(layout({...data,insets:[insetSpec]},w,h,0));
    const item={kind:'region',id:'east',viewId:'small'};
    const feature=getMapFeature(base,'east','small');
    assert.deepEqual(tipAnchor(base,item,'point',{x:0,y:0}),feature.anchor);
    assert.deepEqual(tipAnchor(base,item,'pointer',{x:10,y:15}),{x:10,y:15});
    assert.deepEqual(tipAnchor(base,item,'fixed'),{x:w/2,y:h/2});
    assert.equal(tipAnchor(base,{...item,id:'missing'},'point'),undefined);
  }
});

test('floating placement flips at edges, clamps overrides and falls back for oversized blocks',()=>{
  const size={width:100,height:40},anchor={x:170,y:12},errors=[];
  const place=(options,point=anchor,box=size)=>tipPlacement(frame,point,box,{position:'pointer',...options},e=>errors.push(e));
  assert.deepEqual(place({placement:'top'}),{x:120,y:24});
  assert.deepEqual(place({placement:'left',offset:4},{x:10,y:150}),{x:14,y:130});
  assert.deepEqual(place({position:'fixed',fixedPosition:'bottom-right'}),{x:248,y:188});
  assert.deepEqual(place({position:'fixed',fixedPosition:'top-left',offset:0}),{x:8,y:8});
  assert.deepEqual(place({positioner:c=>{
    assert.equal(Object.isFrozen(c.bounds),true);
    return {x:-30,y:1000};
  }}),{x:8,y:192});
  assert.equal(errors.length,0);
  for(const positioner of [()=>({x:NaN,y:4}),()=>{throw Error('custom')}])
    assert.deepEqual(place({positioner}),place({}));
  assert.equal(errors.length,2);
  assert.equal(place({},anchor,{width:45,height:400}),undefined);
});

test('item rules filter a point before selection and shared tooltip limits, independently of hover',async()=>{
  const {sharedTooltip}=await import('../dist/tooltip.js');
  const pin=ok(preparePointLayer([{id:'pin',coordinate:[4,0]}],{id:'ports',radius:8}));
  const options={...data,pointLayers:[pin],interaction:{layers:{ports:{items:{pin:{selection:false,tooltip:false}}}}}};
  const f=ok(layout(options,360,240,0)),xy=point(f,4,0);
  assert.equal(targetAt(f,xy,undefined,options,'hover').id,'pin');
  assert.equal(targetAt(f,xy,undefined,options).kind,'region');
  const tip=sharedTooltip(f,xy,{maxItems:1},options.interaction);
  assert.equal(tip.items.length,1);
  assert.equal(tip.primary.kind,'region');
  assert.equal(targetAt(f,xy,undefined,{...options,interaction:{regions:{items:{[tip.primary.id]:{selection:false}}},layers:options.interaction.layers}}),undefined);
});

test('SVG item states respect class, layer and item priorities without allowing paint injection',()=>{
  const pin=ok(preparePointLayer([{id:'pin',coordinate:[4,0]}],{id:'ports',radius:8}));
  const layer={classNames:{pin:'nm-style-hub'},classes:{hub:{fill:'#337799'}},
    items:{pin:{stroke:'url(https://example.invalid/x)',states:{selected:{fill:'#993366'},hover:{fill:'#553388'}}}}};
  const options={...data,pointLayers:[pin],itemAppearance:{kinds:{point:{fill:'#112233'}},layers:{ports:layer}}};
  const f=ok(layout(options,360,240,0)),at=point(f,4,0),target=targetAt(f,at,undefined,options);
  const initial=renderMapSvg(f,undefined,options);
  assert.ok(initial.includes('#337799'));
  assert.ok(!initial.includes('example.invalid'));
  assert.ok(renderMapSvg(f,target,options).includes('#993366'));
  assert.ok(renderMapSvg(f,target,{...options,hoveredItem:target}).includes('#553388'));
  assert.ok(renderMapSvg(f,target,{...options,layerOrder:[{target:{kind:'point',layerId:'ports'},zIndex:4}]}).includes('#993366'));
});

test('globe painting preserves all vertices, holes and the order of overlapping regions',()=>{
  const geometry=[
    [ring(-55,-12,-29,12),ring(-47,-5,-37,5).reverse()],
    [ring(21,-10,46,10)],
    [ring(-9,-7,4,7)],
    [ring(32,-4,52,4)],
  ];
  const prepared=ok(prepareMap({type:'FeatureCollection',features:geometry.map((coordinates,i)=>({
    type:'Feature',id:String(i),properties:{name:'Shape '+i},geometry:{type:'Polygon',coordinates},
  }))},{source:map.source}));
  const config={...data,map:prepared,projection:'orthographic',globeCenter:[0,0],
    data:geometry.map((_,i)=>({featureId:String(i),value:i===1?9:1}))};
  const f=ok(layout(config,440,350,0));
  const svg=renderBase(f);
  const shapes=f.baseFeatures.map(r=>r.path);
  const runs=[...svg.matchAll(/<path fill-rule="evenodd" d="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(runs.flatMap(d=>d.split(' ')).sort(),shapes.flatMap(d=>d.split(' ')).sort());
  assert.ok(svg.indexOf(shapes[1])<svg.indexOf(shapes[3]));
  assert.equal(regionAt(f,point(f,-42,0)),undefined);
  assert.equal(regionAt(f,point(f,-50,0)),'0');
  assert.equal(regionAt(f,point(f,-1,0)),'2');
  assert.equal(regionAt(f,point(f,49,0)),'3');
  assert.equal(regionAt(f,point(f,37,0)),'3');
  const exported=renderMapSvg(f,undefined,config);
  assert.ok(exported.indexOf(shapes[1])<exported.indexOf(shapes[3]));
  for(const path of shapes)assert.ok(exported.includes(path));
});

test('globe runs retain all visible vertices and never stroke the synthetic horizon',()=>{
  for(const longitude of [-98.2,-90.5,-84.4,0,85.6,90.5,94.2]){
    const f=ok(layout({...data,projection:'orthographic',globeCenter:[longitude,0]},420,360,0));
    const svg=renderBase(f);
    const fills=[...svg.matchAll(/<path fill-rule="evenodd" d="([^"]+)"/g)].flatMap(m=>m[1].split(' '));
    const visible=f.baseFeatures.filter(r=>r.path);
    assert.deepEqual(fills.sort(),visible.flatMap(r=>r.path.split(' ')).sort());
    for(const region of visible){
      if(region.boundaryPath!==undefined&&region.boundaryPath!==region.path){
        assert.ok(svg.includes('d="'+region.path+'" fill="'+region.color+'"/>'));
        if(region.boundaryPath)assert.ok(svg.includes('d="'+region.boundaryPath+'" fill="none"'));
      }
    }
  }
});

import {annotations} from '../dist/scene.js';
import {sharedTooltip} from '../dist/tooltip.js';


test('Core markers retain their kind, stack and anchor across resize, zoom and rotation',()=>{
  const target={kind:'marker',id:'east'};
  const points=ok(preparePointLayer([{id:'east',coordinate:[4,0]}],{id:'ports',radius:8}));
  const d={...data,layerOrder:[{target:{kind:'markers'},zIndex:1}],pointLayers:[points],markers:[{id:'east',name:'Buoy',coordinate:[4,0],value:0}]};
  for(const [w,h,roll] of [[360,240,0],[280,430,23]]){
    const base=ok(layout(d,w,h,roll));
    const f=ok(viewport({status:'ok',value:base},zoom(base,1.3,point(base,4,0))));
    const anchor=point(f,4,0);
    assert.deepEqual(targetAt(f,anchor,undefined,d),target);
    assert.equal(describe(f,target,[]).value,0);
    assert.equal(resolveReference(f,target,[]).name,'Buoy');
    const tip=tipAnchor(f,target,'point');
    assert.ok(Math.hypot(tip.x-anchor.x,tip.y-anchor.y)<1e-8);
    assert.match(renderMapSvg(f,target,d),/fill="#164567" stroke="#f59e0b"/);
    assert.notEqual(targetAt(f,{x:anchor.x+7.1,y:anchor.y},undefined,d)?.kind,'marker');
    const interaction={markers:{items:{east:{selection:false,tooltip:false}}}};
    assert.equal(targetAt(f,anchor,undefined,{...d,interaction}).kind,'point');
    assert.equal(targetAt(f,anchor,undefined,{...d,interaction},'hover').kind,'marker');
    assert.ok(!sharedTooltip(f,anchor,{},interaction).items.some(i=>i.kind==='marker'));
    assert.equal(sharedTooltip(f,anchor,{maxItems:1},interaction).items[0].kind,'point');
    assert.equal(targetAt(f,point(f,-5,0),undefined,d),undefined);
  }
  const behind={...d,layerOrder:undefined};
  assert.equal(targetAt(ok(layout(behind,360,240,0)),point(frame,4,0),undefined,behind).kind,'point');
});

test('only visible, interactive labels activate, with rotated bounds and stable identity',()=>{
  const target={kind:'annotation',id:'east'};
  const caption={id:'east',interactive:true,text:'East port',target:{kind:'region',id:'east'},rotation:90};
  const d={...data,captions:[caption]};
  const [a]=annotations(frame,d);
  assert.deepEqual(targetAt(frame,{x:a.x,y:a.y+15},undefined,d),target);
  assert.notEqual(targetAt(frame,{x:a.x+15,y:a.y},undefined,d)?.kind,'annotation');
  const selected=resolveReference(frame,target,[],d);
  assert.deepEqual(selected.annotation.target,caption.target);
  assert.ok(Object.isFrozen(selected.annotation));
  assert.deepEqual(tipAnchor(frame,selected,'point'),{x:a.x,y:a.y});
  assert.equal(resolveReference(frame,target,[],{...d,showLabels:false}),undefined);
  assert.notEqual(targetAt(frame,a,undefined,{...d,interaction:{annotations:{selection:false}}})?.kind,'annotation');
  assert.equal(describe(frame,target,[],{captions:[{...caption,interactive:false}]}),undefined);
  assert.equal(describe(frame,target,[],{captions:[{...caption,text:'Updated'}]}).name,'Updated');
});

import {clusterLabels as visibleCounts,clusterSvg as countSvg} from '../dist/decorations.js';
test('edge clusters keep their hit geometry but never render a truncated count',()=>{
  const points=[{id:'a',count:102,x:0,y:50},{id:'b',count:31,x:85,y:50},
    {id:'c',count:201,x:34,y:94},{id:'d',count:65,x:26,y:9}];
  const frame={width:100,height:100,pointLayers:[{id:'p',points}]};
  assert.deepEqual(visibleCounts(frame).map(p=>p.count),[31,65]);
  assert.deepEqual(visibleCounts(frame,new Map([[JSON.stringify(['p','a']),{x:50,y:35}]])).map(p=>p.count),[102,31,65]);
  assert.doesNotMatch(countSvg(frame),/>102<|>201</);
  assert.equal(points.length,4);
});

test('caption planning reserves the native background before choosing a fallback',()=>{
  const f=ok(layout(data,360,240,0));
  const row={id:'a',text:'Spain · 0',target:{kind:'region',id:'east'},offset:{x:-40,y:0}};
  const [a]=mapCaptions(f,[row]);
  const b={...row,id:'b',offset:{x:row.offset.x+a.width-1,y:0}};
  assert.equal(mapCaptions(f,[row,b]).length,1);
  const placed=mapCaptions(f,[row,{...b,positions:['center','below'],distance:20}]);
  assert.equal(placed.length,2);
  assert.ok(Math.abs(placed[0].y-placed[1].y)>16);
});

import {prepareAnnotationLayer as prepareInsetNotes,getMapAnnotations as insetNotes} from '../dist/annotations.js';
import {annotationHandlePosition,proposeAnnotationEdit} from '../dist/annotation-edit.js';
import {shapeDrawing as insetDrawing} from '../dist/annotation-drawing.js';
test('inset drag uses plot pixels for anchor offsets and local pixels for shape offsets and handles',()=>{
  for(const [w,h] of [[160,140],[700,320]]){
    const frame=ok(layout({...data,insets:[insetSpec]},w,h,0)),view=frame.insets[0],b=view.bounds;
    const k=(b.right-b.left)/view.frame.width;
    const anchor=(x,y)=>({type:'pixel',viewId:'small',x:view.frame.width/2+x,y:view.frame.height/2+y});
    const layer=ok(prepareInsetNotes([
      {kind:'circle',id:'pin',anchor:anchor(0,0),radius:8,style:{fill:'#164567'}},
      {kind:'polyline',id:'line',anchors:[anchor(-9,0),anchor(9,0)],style:{stroke:'#164567'}},
    ],{id:'survey'}));
    const board={getData:()=>data.map,getFrame:()=>frame,getAnnotationLayers:()=>[layer]};
    const [pin,line]=ok(insetNotes(frame,{annotationLayers:[layer]})).items;
    const full={kind:'annotation'},vertex={kind:'anchor',index:0};
    for(const [item,target] of [[pin,full],[line,vertex]]){
      const start=annotationHandlePosition(frame,item,target);
      const moved=ok(proposeAnnotationEdit(board,item,target,{x:4,y:3}));
      const end=annotationHandlePosition(frame,moved.preview,target);
      assert.equal(moved.proposal.viewId,'small');
      assert.ok(Math.abs(end.x-start.x-4)<1e-7&&Math.abs(end.y-start.y-3)<1e-7);
      if(item===pin)assert.ok(Math.abs(moved.proposal.annotation.offset.x-4/k)<1e-7);
      else assert.ok(Math.abs(moved.proposal.annotation.anchors[0].offset.x-4)<1e-7);
      assert.match(insetDrawing(frame,moved.preview,true,true).body,/stroke="#164567" stroke-width="2"/);
      assert.equal(proposeAnnotationEdit(board,item,target,{x:-500,y:-500}).diagnostic.code,'ANNOTATION_EDIT_OUTSIDE_VIEW');
    }
  }
});

test('sector and chart proportions stay finite at both limits of numeric weights',()=>{
  const globe=ok(layout({...data,projection:'orthographic',globeCenter:[4,0]},360,240,0));
  const {offsetX:x,offsetY:y,scale}=globe.transform;
  const anchor=getMapFeature(frame,'east').anchor;
  for(const weight of [Number.MAX_VALUE, Number.MIN_VALUE, 1]){
    const sectors=[weight,weight,NaN,Infinity,-1,0].map((w,i)=>({id:String(i),weight:w,radius:1.6,color:'#118899'}));
    assert.doesNotMatch(renderMapSvg(globe,undefined,{sectors}),/NaN|Infinity/);
    const charts=[{id:'east',radius:18,hole:0,offset:{x:0,y:0},
      parts:sectors.map(({weight:value,id,color})=>({value,id,color}))}];
    assert.match(chartSvg(frame,charts),/<path/);
    for(const dir of [1,-1]){
      const id=dir===1?'0':'1';
      assert.equal(targetAt(globe,{x:x+dir*1.25*scale,y},undefined,{sectors})?.id,id);
      assert.equal(chartAt(frame,{x:anchor.x+dir*10,y:anchor.y},charts)?.partId,id);
    }
  }
});

test('the same mainland and island keep their hit areas around a hole, after resize, zoom and roll',()=>{
  for(const [w,h,roll] of [[320,240,0],[650,268,22],[268,520,-26]]){
    const base=layout({...data,projection:'equirectangular'},w,h,roll);
    for(const f of [ok(base),ok(viewport(base,zoom(ok(base),1.04)))]){
      for(const [lon,id] of [[-9,'west'],[-7.01,'west'],[-6.99,undefined],[-5,undefined],[.5,undefined],[4,'east'],[9,'east']]){
        assert.equal(targetAt(f,point(f,lon,0))?.id,id,w+' @ '+lon);
      }
    }
  }
});

test('antimeridian neighbors stay independently selectable across equivalent globe longitudes',()=>{
  const islands=ok(prepareMap({type:'FeatureCollection',features:[175,-175].map(lon=>({
    type:'Feature',id:String(lon),properties:{name:String(lon)},
    geometry:{type:'Polygon',coordinates:[ring(lon-2,-4,lon+2,4)]}
  }))},{source:{title:'Synthetic',url:'https://example.org/',version:'1',license:'MIT',attribution:'Test'}}));
  for(const lon of [179,-179,181,-181]){
    const scene=ok(layout({...data,map:islands,data:[],title:'Dateline',projection:'orthographic',globeCenter:[lon,0]},320,260,32));
    assert.doesNotMatch(renderMapSvg(scene),/NaN|Infinity/);
    for(const x of [175,-175])assert.equal(targetAt(scene,point(scene,x,0))?.id,String(x));
    assert.equal(targetAt(scene,point(scene,180,0)),undefined);
  }
});

test('zoomed globe sectors outside the clipped plot do not receive presses or hover',()=>{
  const model={...data,projection:'orthographic',globeCenter:[4,0],
    sectors:[{id:'east',weight:1,radius:1.6,color:'#118899'}]};
  const base=ok(layout(model,320,240,0));
  const f=ok(viewport({status:'ok',value:base},zoom(base,4)));
  const p={x:f.transform.offsetX+1.25*f.transform.scale,y:f.transform.offsetY};
  assert.ok(p.x>f.width);
  for(const capability of ['hover','selection']){
    assert.equal(targetAt(f,p,undefined,model,capability),undefined);
    assert.equal(targetAt(base,{x:base.transform.offsetX+1.25*base.transform.scale,
      y:base.transform.offsetY},undefined,model,capability)?.id,'east');
  }
});

test('chart hits stop at the SVG clip even when a ring crosses the viewport edge',()=>{
  const frame=ok(layout(data,320,240,0));
  const {x,y}=getMapFeature(frame,'east').anchor;
  const charts=[{id:'east',radius:18,hole:.5,offset:{x:(frame.width-x)/frame.width,y:0},
    parts:[{id:'slice',value:1,color:'#118899'}]}];
  assert.equal(chartAt(frame,{x:frame.width-13,y},charts)?.partId,'slice');
  assert.equal(chartAt(frame,{x:frame.width+13,y},charts),undefined);
  assert.equal(chartAt(frame,{x:frame.width,y},charts),undefined);
});
