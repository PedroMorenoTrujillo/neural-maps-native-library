import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import '@angular/compiler';
import {mount} from '@ng-native/platform';
import {registerPlatformComponents} from '@ng-native/fabric';
import {getMapFeature,prepareMap,prepareGeoHeatmapLayer,preparePointLayer,prepareRouteLayer} from '@neural-maps/core';
import {Accessibility} from '@ng-native/device';

// Node provides no native touch recognizer. Record only the public handler
// registrations. Angular still creates the real map, signals and outputs.
const gestures=new URL('./gestures-web.js',import.meta.resolve('@ng-native/components')).href;
const shim='data:text/javascript,'+encodeURIComponent(`
  export const handlers=new Map();
  function record(kind){
    const events={};
    const builder=new Proxy({}, {get:(_,key)=>arg=>{
      if(key==='withTestId')events.id=arg;
      if(key==='runOnJS')handlers.set(events.id??kind,events);
      events[key]=arg;
      return builder;
    }});
    return builder;
  }
  export const Gesture={Simultaneous:(...args)=>args,Exclusive:(...args)=>args,
    Pan:()=>record('pan'),Pinch:()=>record('pinch'),Rotation:()=>record('rotation'),
    Tap:()=>record('tap'),Hover:()=>record('hover')};
`);
const hooks=registerHooks({resolve(name,context,next){
  if(name==='react-native-gesture-handler')return {url:shim,shortCircuit:true};
  if(name==='@ng-native/components/gestures')return {url:gestures,shortCircuit:true};
  return next(name,context);
}});
const {NativeMap}=await import('@neural-maps/native');
const {handlers}=await import(shim);
hooks.deregister();

function fixture(providers=[]){
  const map=prepareMap({type:'FeatureCollection',features:['a','b'].map((id,i)=>{
    const x=i*6;
    return {type:'Feature',id,properties:{name:id},geometry:{type:'Polygon',
      coordinates:[[[x,0],[x+4,0],[x+4,4],[x,4],[x,0]]]}};
  })},{source:{title:'Synthetic rectangles',version:'1',license:'MIT',attribution:'Test',url:'https://example.org/'}});
  assert.equal(map.status,'ok');
  const data={map:map.value,title:'Fixture',projection:'miller',data:[{featureId:'a',value:1},{featureId:'b',value:2}]};
  const clone=(node,children=node.children,props={})=>({...node,children:[...children],props:{...node.props,...props}});
  let plot;
  const fabric={
    createNode:(tag,name,root,props,handle)=>{
      if(props.testID==='map-plot')plot=handle;
      return {tag,name,props,handle,children:[]};
    },
    cloneNodeWithNewChildren:(node,children=[])=>clone(node,children),
    cloneNodeWithNewProps:(node,props)=>clone(node,node.children,props),
    cloneNodeWithNewChildrenAndProps:clone,
    appendChild:(parent,child)=>{parent.children.push(child);return parent},
    createChildSet:()=>[],appendChildToSet:(set,node)=>set.push(node),completeRoot:()=>{},
  };
  handlers.clear();
  registerPlatformComponents('android');
  const app=mount(1,NativeMap,fabric,{inputs:{data},providers,processColor:()=>0xff000000});
  const tick=()=>{app.applicationRef.tick();app.engine.commit()};
  const resize=(width,height)=>{
    assert.ok(plot);
    app.engine.dispatchEvent(plot,'topLayout',{layout:{width,height,x:0,y:0}});
    tick();
  };
  tick();
  resize(320,240);
  return {data,map:app.componentRef.instance,tick,resize,
    input:(key,value)=>app.componentRef.setInput(key,value),
    destroy:()=>{if(!app.applicationRef.destroyed)app.applicationRef.destroy()}};
}

test('interrupted rotations, pans and pinches only roll back the gesture that still owns the viewport',()=>{
  const {map,data,input,tick,resize,destroy}=fixture();
  const camera=()=>map.getFrame().camera;
  const outputs=[];
  map.cameraChange.subscribe(c=>outputs.push(c));
  try{
    const rotation=handlers.get('rotation'),initial=map.getFrame().transform;
    rotation.onStart();
    rotation.onUpdate({rotation:0.7});
    tick();
    assert.notDeepEqual(map.getFrame().transform,initial);
    rotation.onFinalize({},false);
    tick();
    assert.deepEqual(map.getFrame().transform,initial);
    map.setCamera({zoom:2,panX:1,panY:3});
    tick();
    const pinch=handlers.get('pinch'),event={scale:2,focalX:160,focalY:120};
    pinch.onStart();
    pinch.onUpdate(event);
    tick();
    assert.equal(camera().zoom,4);
    input('data',{...data,projection:'equalEarth'});
    tick();
    const next=camera(),count=outputs.length;
    pinch.onUpdate(event);
    pinch.onFinalize({},false);
    tick();
    assert.deepEqual(camera(),next);
    assert.equal(outputs.length,count);
    for(const action of ['resize','controller','reset','cancel']){
      const start={zoom:2,panX:1,panY:3};
      map.setCamera(start);
      tick();
      const pan=handlers.get('pan');
      pan.onStart();
      pan.onUpdate({translationX:35,translationY:15,numberOfPointers:1});
      tick();
      assert.notDeepEqual(camera(),start);
      if(action==='resize')resize(480,190);
      if(action==='controller')map.setCamera({zoom:3,panX:11,panY:11});
      if(action==='reset')map.reset();
      tick();
      const expected=action==='cancel'?start:camera(),n=outputs.length;
      pan.onUpdate({translationX:65,translationY:20,numberOfPointers:1});
      pan.onFinalize({},false);
      tick();
      assert.deepEqual(camera(),expected,action);
      if(action!=='cancel')assert.equal(outputs.length,n,action);
    }
    const last=handlers.get('pinch'),n=outputs.length;
    last.onStart();
    destroy();
    last.onUpdate(event);
    last.onFinalize({},false);
    assert.equal(outputs.length,n);
  }finally{destroy()}
});

test('selection outputs do not overwrite a reentrant selection or reset',()=>{
  const {map,input,tick,destroy}=fixture();
  try{
    const events=[],outputs=[];
    const off=map.subscribe(e=>{
      events.push(e.item?.id);
      if(e.item?.id==='a')map.select('b');
    },{types:['selection']});
    map.selected.subscribe(item=>outputs.push(item?.id));
    map.select('a');
    tick();
    assert.deepEqual(events,['a','b']);
    assert.equal(map.captureState().selection.id,'b');
    assert.equal(outputs.at(-1),'b');
    off();
    const reset=map.subscribe(()=>map.reset(),{types:['selection']});
    map.select('a');
    tick();
    assert.equal(map.captureState().selection,null);
    assert.equal(outputs.at(-1),undefined);
    reset();
    for(let i=0;i<16;i++){
      input('regionData',[{featureId:'b',value:i}]);
      if(i%4===3)tick();
    }
    let reading;
    map.selected.subscribe(item=>{reading=item?.value;});
    map.select('b');
    tick();
    assert.equal(outputs.at(-1),'b');
    assert.equal(reading,15);
    const before=outputs.length;
    destroy();
    map.select('a');
    assert.equal(outputs.length,before);
  }finally{destroy()}
});

test('cancelling an inset pinch respects a newer controller camera and a resized layout',()=>{
  const {map,data,input,tick,resize,destroy}=fixture();
  try{
    input('data',{...data,insets:[{id:'detail',featureIds:['b'],
      viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]});
    tick();
    const camera=()=>map.getFrame().insets[0].frame.camera;
    const event={focalX:34,focalY:21,scale:2};
    const outputs=[];
    map.insetCameraChange.subscribe(c=>outputs.push(c));
    for(const action of ['cancel','controller','resize']){
      map.resetView('detail');
      tick();
      const pinch=handlers.get('inset-pinch-detail');
      pinch.onStart();
      pinch.onUpdate(event);
      tick();
      assert.equal(camera().zoom,2);
      if(action==='controller')map.setInsetCamera('detail',{zoom:3,panX:1,panY:3});
      if(action==='resize')resize(480,260);
      tick();
      const n=outputs.length,expected=action==='cancel'?1:camera().zoom;
      pinch.onUpdate({...event,scale:2.5});
      pinch.onFinalize({},false);
      tick();
      assert.equal(camera().zoom,expected,action);
      if(action!=='cancel')assert.equal(outputs.length,n,action);
    }
  }finally{destroy()}
});

function legendFixture(){
  const host=fixture(),{data,input,tick}=host;
  const scale={classes:[{to:1,color:'#112233'},{from:2,to:3,color:'#223344'},{from:4,color:'#334455'}]};
  const layer=prepareGeoHeatmapLayer([{id:'c',coordinate:[2,2],value:1}],{
    id:'cells',source:data.map.source,colSize:1,rowSize:1,colorScale:scale,
  });
  assert.equal(layer.status,'ok');
  input('data',{...data,scale,areaLayers:[layer.value],colorLegend:{pageSize:1},
    colorAxes:[{id:'common',regions:true,layers:['cells'],scale}],
    hiddenColorClasses:{regions:[0],layers:{cells:[]}}});
  tick();
  return {...host,id:host.map.getColorLegendPages()[0].id};
}

test('repeating a visibility command is silent, including shared color axes with mixed masks',()=>{
  const {map,id,destroy}=legendFixture();
  try{
    let layers=0,classes=0;
    map.layerVisibilityChange.subscribe(()=>{
      if(++layers<4)map.setLayerVisibility('cells',false);
    });
    map.colorClassVisibilityChange.subscribe(()=>{
      if(++classes<4)map.setColorClassVisibility(id,0,true);
    });
    assert.equal(map.setLayerVisibility('cells',false).status,'ok');
    assert.equal(map.setLayerVisibility('cells',false).status,'ok');
    const before=map.getFrame();
    const repeat=map.setLayerVisibility('cells',false);
    map.setColorClassVisibility(id,0,true);
    assert.deepEqual(map.captureState().hiddenClasses,[]);
    assert.deepEqual([layers,classes],[1,1]);
    assert.equal(repeat.value,before);
  }finally{destroy()}
});

test('a change requested by a subscriber never leaves the Angular output on an old legend page or mask',()=>{
  const {map,id,destroy}=legendFixture();
  try{
    const pages=[],visibility=[],classes=[];
    map.colorLegendPageChange.subscribe(c=>pages.push(c.page));
    map.layerVisibilityChange.subscribe(hidden=>visibility.push(hidden.includes('cells')));
    map.colorClassVisibilityChange.subscribe(c=>classes.push(c.visible));
    const off=map.subscribe(e=>{
      if(e.type==='legendPage'&&e.change.page===1)map.setColorLegendPage(id,2);
      if(e.type==='visibility'&&e.hiddenLayers.includes('cells'))map.setLayerVisibility('cells',true);
      if(e.type==='colorClass'&&!e.change.visible)map.setColorClassVisibility(id,1,true);
    });
    map.setColorLegendPage(id,1);
    map.setColorClassVisibility(id,1,false);
    map.setLayerVisibility('cells',false);
    off();
    assert.equal(map.getColorLegendPages()[0].page,2);
    assert.deepEqual(map.captureState().hiddenLayers,[]);
    assert.deepEqual(map.captureState().hiddenClasses,[0]);
    assert.deepEqual([pages.at(-1),visibility.at(-1),classes.at(-1)],[2,false,true]);
  }finally{destroy()}
});

test('inset camera events agree with their frame when an output listener immediately supersedes the camera',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    input('data',{...data,insets:[{id:'detail',featureIds:['b'],
      viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]});
    tick();
    const seen=[];
    map.subscribe(e=>{if(e.type==='camera')seen.push([e.camera.zoom,e.frame.insets[0].frame.camera.zoom])});
    map.insetCameraChange.subscribe(c=>{
      if(c.zoom===2)map.setInsetCamera(c.id,{zoom:3,panX:0,panY:0});
    });
    map.setInsetCamera('detail',{zoom:2,panX:0,panY:0});
    assert.deepEqual(seen,[[2,2],[3,3]]);
  }finally{destroy()}
});

test('invalid host measurements cannot invalidate a usable viewport',()=>{
  const {map,resize,destroy}=fixture();
  try{
    const before=map.getFrame(),sizes=[];
    map.subscribe(e=>{if(e.type==='resize')sizes.push(e.frame.width)});
    for(const [w,h] of [[Infinity,240],[320,Infinity],[NaN,220],[220,-1],[0,0]])resize(w,h);
    assert.equal(map.getFrame()?.width,before.width);
    assert.equal(map.getFrame()?.height,before.height);
    resize(410,240);
    assert.deepEqual(sizes,[410]);
  }finally{destroy()}
});

function insetAnimation(run){
  const {map,data,input,tick,destroy}=fixture();
  const pending=new Map(),oldRequest=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  let serial=0;
  try{
    input('data',{...data,navigation:{transitionDuration:300},insets:[{id:'detail',featureIds:['b'],
      viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]});
    tick();
    globalThis.requestAnimationFrame=fn=>{pending.set(++serial,fn);return serial};
    globalThis.cancelAnimationFrame=id=>{pending.delete(id)};
    assert.equal(map.zoomBy(2,'detail',true).status,'ok');
    assert.equal(pending.size,1);
    run({map,pending,destroy});
  }finally{
    destroy();
    if(oldRequest)globalThis.requestAnimationFrame=oldRequest;else delete globalThis.requestAnimationFrame;
    if(oldCancel)globalThis.cancelAnimationFrame=oldCancel;else delete globalThis.cancelAnimationFrame;
  }
}

test('invalid inset commands keep the current valid transition running',()=>insetAnimation(({map,pending})=>{
  const result=map.setInsetCamera('detail',{zoom:NaN,panX:0,panY:0});
  assert.equal(result.status,'invalid');
  assert.equal(pending.size,1);
  assert.equal(map.resetView('detail').status,'ok');
  assert.equal(pending.size,0);
}));

test('a late inset callback cannot advance, duplicate or cancel its replacement',()=>insetAnimation(({map,pending,destroy})=>{
  const events=[];
  map.insetCameraChange.subscribe(c=>events.push(c.zoom));
  const [late]=pending.values();
  assert.equal(map.zoomBy(3,'detail',true).status,'ok');
  const [current]=pending.values();
  assert.notEqual(current,late);
  late();
  assert.deepEqual(events,[]);
  assert.deepEqual([...pending.values()],[current]);
  destroy();
  current();
  assert.equal(pending.size,0);
  assert.deepEqual(events,[]);
}));

test('selectTarget owns the accepted selection even if its caller reuses the object',()=>{
  const {map,tick,destroy}=fixture();
  try{
    const target={kind:'region',id:'a'},seen=[];
    map.selected.subscribe(item=>seen.push(item?.id));
    map.selectTarget(target);
    const saved=map.captureState();
    target.id='b';
    tick();
    assert.equal(map.captureState().selection.id,'a');
    assert.deepEqual(seen,['a']);
    map.selectTarget(target);
    assert.deepEqual(seen,['a','b']);
    assert.equal(map.restoreState(saved).status,'ok');
    assert.equal(map.captureState().selection.id,'a');
  }finally{destroy()}
});

test('a finite diagonal drag that overflows at 45 degrees preserves the last usable globe',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    input('data',{...data,projection:'orthographic',globeCenter:[4,0],roll:45});
    tick();
    assert.equal(map.captureState().roll,45);
    const drag=map.beginGlobeDrag();
    assert.ok(drag);
    drag.move(9,4);
    tick();
    const before=map.getFrame();
    assert.ok(before);
    drag.move(Number.MAX_VALUE,Number.MAX_VALUE);
    tick();
    assert.ok(map.getFrame(),'overflow must not blank the map');
    assert.ok(map.getFrame()===before,'overflow must not replace the valid frame');
    drag.move(13,5);
    drag.finish();
    tick();
    assert.ok(map.getFrame() && map.getFrame()!==before,'a subsequent valid motion still commits');
  }finally{destroy()}
});

test('global reset restores local inset cameras, preserves controlled inputs and retires queued frames',()=>{
  insetAnimation(({map,pending})=>{
    const [stale]=pending.values(),events=[];
    map.insetCameraChange.subscribe(c=>events.push(c));
    map.reset();
    assert.equal(pending.size,0);
    stale();
    assert.deepEqual(events,[]);
    map.zoomBy(2,'detail');
    assert.equal(map.getFrame().insets[0].frame.camera.zoom,2);
    map.reset();
    assert.equal(map.getFrame().insets[0].frame.camera.zoom,1);
    assert.deepEqual(map.captureState().insets,[]);
  });
  const {map,data,input,tick,destroy}=fixture();
  try{
    const inset={id:'detail',featureIds:['b'],viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4};
    const camera=Object.freeze({zoom:2,panX:0,panY:0});
    input('data',{...data,insets:[{...inset,camera}]});tick();
    map.reset();tick();
    assert.equal(map.getFrame().insets[0].frame.camera.zoom,2);
    input('data',{...data,insets:[inset],navigation:{syncInsetZoom:true}});
    input('insetZoom',Object.freeze({id:'detail',...camera}));tick();
    map.reset();tick();
    assert.equal(map.getFrame().insets[0].frame.camera.zoom,2);
  }finally{destroy()}
});

test('reset does not emit a stale selection if a camera listener selects or destroys the host',()=>{
  for(const action of ['select','destroy']){
    const {map,destroy}=fixture(),events=[],warnings=[];
    const warn=console.warn;
    try{
      map.select('a');
      map.zoomBy(2);
      map.selected.subscribe(item=>events.push(item?.id));
      map.cameraChange.subscribe(()=>action==='select'?map.select('b'):destroy());
      console.warn=(...args)=>warnings.push(args.join(' '));
      map.reset();
      if(action==='select'){
        assert.equal(map.captureState().selection.id,'b');
        assert.deepEqual(events,['b']);
      }else{
        assert.ok(map.isDestroyed());
        assert.deepEqual(warnings,[]);
      }
    }finally{console.warn=warn;destroy()}
  }
});

test('selection receivers cannot rewrite the target or the live drill path through an event',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    input('data',{...data,children:new Map([['a',data]])});tick();
    map.select('a');map.enter();tick();
    const seen=[],target={kind:'region',id:'b'};
    map.subscribe(e=>{
      if(e.type==='selection'&&e.item){
        Reflect.set(e.item,'id','a');
        Reflect.set(e.item.path,0,'changed');
      }
    });
    map.subscribe(e=>{if(e.type==='selection')seen.push([e.item.id,...e.item.path])});
    map.selected.subscribe(item=>seen.push([item.id,...item.path]));
    map.selectTarget(target);
    assert.deepEqual({seen,path:map.captureState().path},{seen:[['b','a'],['b','a']],path:['a']});
    target.id='a';
    assert.equal(map.captureState().selection.id,'b');
  }finally{destroy()}
});

test('a pointer listener cannot change later tap coordinates or selection outputs',()=>{
  const {map,destroy}=fixture();
  try{
    const {x,y}=getMapFeature(map.getFrame(),'a').anchor;
    const event={x,y,numberOfPointers:1},seen=[];
    map.subscribe(e=>{
      if(e.type!=='pointer'||e.action!=='activate')return;
      Reflect.set(e.item,'id','b');
      Reflect.set(e.item.path,0,'fake');
      for(const value of [e.coordinate,e.sourceCoordinate,e.projected])if(value)Reflect.set(value,0,9999);
    });
    map.subscribe(e=>{
      if(e.type==='pointer'&&e.action==='activate')seen.push([e.item.id,e.item.path.length,e.coordinate[0]!==9999,e.projected[0]!==9999]);
      if(e.type==='selection')seen.push(e.item.id);
    });
    map.selected.subscribe(item=>seen.push(item.id));
    handlers.get('tap').onEnd(event,true);
    assert.deepEqual(seen,[['a',0,true,true],'a','a']);
    assert.deepEqual(map.captureState().path,[]);
    assert.equal(Object.isFrozen(event),false);
  }finally{destroy()}
});

function polarScene(data,projection='equalEarth'){
  // A real pole-touching polygon. Core declines the ambiguous half turn.
  const result=prepareMap({type:'Feature',id:'a',properties:{},geometry:{type:'Polygon',
    coordinates:[[[-10,-90],[10,-90],[10,-70],[-10,-70],[-10,-90]]]}},{source:data.map.source});
  assert.equal(result.status,'ok');
  return {...data,map:result.value,projection,data:[{featureId:'a',value:82.11}]};
}

test('repeated turns skip only a projection rejected by Core and keep the map operable',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    for(const projection of ['equalEarth','mercator','miller','equirectangular']){
      input('data',polarScene(data,projection));tick();
      map.select('a');
      for(const roll of [30,60,90,120,150,210,240,270,300,330,0]){
        map.turn();tick();
        assert.ok(map.getFrame(),projection+' lost its map at '+roll);
        assert.equal(map.captureState().roll,roll);
        assert.equal(map.captureState().selection.id,'a');
      }
      map.reset();tick();
      assert.equal(map.captureState().roll,0);
    }
    input('data',data);tick();
    for(let i=0;i<6;i++)map.turn();
    assert.ok(map.getFrame());
    assert.equal(map.captureState().roll,180,'ordinary polygons allow a half turn');
  }finally{destroy()}
});

test('unsupported programmatic and gesture rolls retain the last valid geometry, camera and selection',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    input('data',polarScene(data));tick();
    map.select('a');map.setCamera({zoom:2,panX:4,panY:6});
    map.rotate(150);tick();
    const before=map.getFrame(),state=map.captureState();
    assert.ok(before);
    for(const angle of [30,-330,Number.NaN,Infinity]){
      map.rotate(angle);tick();
      assert.ok(map.getFrame()===before,'invalid roll should leave the frame intact');
      assert.deepEqual(map.captureState(),state);
    }
    map.reset();tick();
    const rotation=handlers.get('rotation');
    rotation.onStart();rotation.onUpdate({rotation:Math.PI});rotation.onFinalize({rotation:Math.PI},true);tick();
    assert.ok(map.getFrame());assert.equal(map.captureState().roll,0);
    map.rotate(-30);tick();
    assert.equal(map.captureState().roll,-30);
  }finally{destroy()}
});

test('retaining a view does not force an old roll onto incompatible new geometry',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    map.rotate(180);tick();
    assert.equal(map.captureState().roll,180);
    input('data',{...polarScene(data,'miller'),preserveViewOnUpdate:true});tick();
    assert.ok(map.getFrame());
    assert.equal(map.captureState().roll,0);
  }finally{destroy()}
});

test('the turn button can be omitted without reserving space or disabling controller rotation',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    const before=map.controlLayout();
    assert.equal(before.rotate,true);
    input('data',{...data,showRotateControl:false});tick();
    assert.equal(map.controlLayout().rotate,false);
    assert.ok(map.controlLayout().reset>before.reset);
    map.rotate(30);tick();
    assert.equal(map.captureState().roll,30);
  }finally{destroy()}
});

test('custom gesture surface takes over the current camera and ignores obsolete animation frames',()=>{
  insetAnimation(({map,pending,destroy})=>{
    const point={x:120,y:93};
    const inset=()=>map.getFrame().insets[0].frame.camera.zoom;
    const queued=[...pending.values()][0];
    map.stopCameraAnimation('detail');
    assert.equal(pending.size,0);
    map.doubleTap({x:1,y:1},'detail');
    assert.equal(pending.size,1);
    queued();
    assert.equal(inset(),1);
    map.doubleTap(point);
    assert.equal(pending.size,2);
    const stale=[...pending.values()].at(-1);
    map.stopCameraAnimation();
    assert.equal(pending.size,1);
    map.setCamera({zoom:3,panX:4,panY:6});
    stale();
    assert.equal(map.getFrame().camera.zoom,3);
    map.stopCameraAnimation('detail');
    assert.equal(pending.size,0);
    destroy();
    map.doubleTap(point);
    map.stopCameraAnimation();
    assert.equal(pending.size,0);
  });
});

test('double tap respects view policy, local anchor, zero duration and controlled proposals',()=>{
  const {map,input,data,tick,destroy}=fixture(),point={x:100,y:100},events=[];
  const old=globalThis.requestAnimationFrame;
  try{
    globalThis.requestAnimationFrame=()=>{throw Error('unexpected animation')};
    map.cameraChange.subscribe(c=>events.push(c));
    for(const policy of [{touchInteraction:'page'},{navigation:{doubleClick:false}}]){
      input('data',{...data,...policy});tick();
      map.doubleTap(point);
      assert.equal(events.length,0);
    }
    input('data',{...data,navigation:{doubleClick:'zoom',transitionDuration:0}});tick();
    map.doubleTap(point,'missing');
    map.doubleTap({x:NaN,y:12});
    assert.equal(events.length,0);
    map.doubleTap(point);
    assert.deepEqual(map.getFrame().camera,{zoom:2,panX:60,panY:20});
    input('data',{...data,navigation:{doubleClick:'zoom'}});
    input('camera',{zoom:1,panX:0,panY:0});tick();
    events.length=0;
    map.doubleTap(point);
    assert.deepEqual(events,[{zoom:2,panX:60,panY:20}]);
    assert.equal(map.getFrame().camera.zoom,1);
    input('camera',events[0]);tick();
    assert.equal(events.length,1);
    assert.equal(map.getFrame().camera.zoom,2);
  }finally{
    if(old)globalThis.requestAnimationFrame=old;else delete globalThis.requestAnimationFrame;
    destroy();
  }
});

test('step zoom keeps selection and saturates at the frame limit, feature mode fits the tapped region',()=>{
  const {map,input,data,tick,destroy}=fixture();
  try{
    input('data',{...data,navigation:{doubleClick:'zoom',transitionDuration:0}});tick();
    map.select('b');
    for(let i=0;i<8;i++)map.doubleTap({x:160,y:120});
    const frame=map.getFrame();
    assert.equal(frame.camera.zoom,frame.cameraLimits[1]);
    assert.equal(map.captureState().selection.id,'b');
    map.doubleTap({x:200,y:90});
    assert.deepEqual(map.getFrame().camera,frame.camera);
    map.resetView();
    input('data',{...data,navigation:{transitionDuration:0}});tick();
    map.doubleTap({x:70,y:120});
    assert.equal(map.captureState().selection.id,'a');
    assert.ok(map.getFrame().camera.zoom>1);
  }finally{destroy()}
});

test('animated reset returns main and local inset cameras home, clearing overrides and retaining an immediate default',()=>{
  const {map,input,data,tick,destroy}=fixture();
  const oldRequest=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  const clock=Object.getOwnPropertyDescriptor(performance,'now'),pending=new Map();
  let time=0,serial=0;
  try{
    Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
    globalThis.requestAnimationFrame=fn=>{pending.set(++serial,fn);return serial};
    globalThis.cancelAnimationFrame=id=>pending.delete(id);
    const advance=ms=>{time+=ms;const batch=[...pending.values()];pending.clear();for(const cb of batch)cb(time);tick();};
    const model={...data,navigation:{transitionDuration:300,syncInsetZoom:true},insets:[{id:'detail',featureIds:['b'],viewport:{x:1,y:65,width:33,height:33,units:'percent'},padding:4}]};
    input('data',model);tick();
    map.select('a');map.setCamera({zoom:4,panX:12,panY:6});map.rotate(30);tick();
    const camera=()=>map.getFrame().camera;
    const inset=()=>map.getFrame().insets[0].frame.camera.zoom;
    assert.equal(inset(),4);
    map.reset(true);tick();
    assert.equal(camera().zoom,4);assert.equal(inset(),4);
    assert.equal(map.captureState().selection,null);
    assert.equal(map.captureState().roll,0);
    advance(150);
    assert.ok(camera().zoom>1&&camera().zoom<4);
    assert.ok(inset()>1&&inset()<4);
    advance(150);
    assert.deepEqual(camera(),{zoom:1,panX:0,panY:0});
    assert.equal(inset(),1);assert.deepEqual(map.captureState().insets,[]);
    map.zoomBy(4);tick();map.reset(true);advance(70);
    const stale=[...pending.values()];
    map.stopCameraAnimation();map.stopCameraAnimation('detail');
    const stopped=camera();advance(500);for(const cb of stale)cb(time);tick();
    assert.deepEqual(camera(),stopped);
    map.reset();tick();assert.equal(camera().zoom,1);assert.equal(inset(),1);
    input('data',{...model,navigation:{transitionDuration:0}});tick();map.zoomBy(3);map.reset(true);
    assert.equal(camera().zoom,1);assert.equal(pending.size,0);
    input('camera',{zoom:3,panX:0,panY:0});tick();const proposals=[];
    map.cameraChange.subscribe(c=>proposals.push(c));map.reset(true);
    assert.equal(camera().zoom,3);assert.deepEqual(proposals,[{zoom:1,panX:0,panY:0}]);
  }finally{
    destroy();
    if(oldRequest)globalThis.requestAnimationFrame=oldRequest;else delete globalThis.requestAnimationFrame;
    if(oldCancel)globalThis.cancelAnimationFrame=oldCancel;else delete globalThis.cancelAnimationFrame;
    if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;
  }
});

test('interactive overview preserves zoom and region selection, handles native tap/drag and never applies stale gestures',()=>{
  const {map,data,input,tick,resize,destroy}=fixture();
  const camera=()=>map.getFrame().camera;
  const model={...data,overview:true,overviewInteraction:true,navigation:{transitionDuration:0,panBounds:'none'}};
  try{
    input('data',{...model,overviewInteraction:false});tick();
    map.setCamera({zoom:2,panX:0,panY:0});map.navigateOverview({x:1,y:0},false);
    assert.deepEqual(camera(),{zoom:2,panX:0,panY:0});
    input('data',model);tick();map.reset();map.select('a');tick();
    const before=map.captureState().selection;const emitted=[];map.cameraChange.subscribe(c=>emitted.push(c));
    map.navigateOverview({x:0,y:0});assert.equal(emitted.length,0);
    map.setCamera({zoom:2,panX:0,panY:0});tick();
    const w=map.getFrame().width,h=map.getFrame().height;
    map.navigateOverview({x:1,y:0});tick();
    assert.deepEqual(camera(),{zoom:2,panX:-w/2,panY:h/2});
    assert.deepEqual(map.captureState().selection,before);
    map.overviewAction('center');tick();assert.deepEqual(camera(),{zoom:2,panX:0,panY:0});
    map.overviewAction('right');tick();assert.equal(camera().panX,-w/4);
    map.overviewAction('center');tick();
    const drag=map.beginOverviewDrag({x:.55,y:.55});assert.ok(drag);
    drag.move({x:.55,y:.55});assert.equal(camera().panX,0);
    drag.move({x:.6,y:.6});tick();assert.ok(Math.abs(camera().panX+w*.1)<1e-8);
    drag.finish(true);tick();assert.equal(camera().panX,0);
    const stale=map.beginOverviewDrag({x:.5,y:.5});stale.move({x:0,y:0});tick();
    map.setCamera({zoom:4,panX:0,panY:0});stale.move({x:1,y:1});stale.finish(true);tick();
    assert.deepEqual(camera(),{zoom:4,panX:0,panY:0});
    const tap=handlers.get('overview-tap'),pan=handlers.get('overview-pan'),mini=Math.min(144,w*.32);
    assert.ok(tap&&pan);
    tap.onTouchesDown({allTouches:[{}]});tap.onEnd({x:mini*.8,y:mini*h/w*.3,numberOfPointers:1},true);tick();
    assert.equal(camera().zoom,4);assert.ok(camera().panX<0);const tapped=camera();
    pan.onTouchesDown({allTouches:[{}]});pan.onBegin({x:mini*.8,y:mini*h/w*.3});pan.onStart();
    pan.onUpdate({x:mini*.6,y:mini*h/w*.3,numberOfPointers:1});tick();assert.notDeepEqual(camera(),tapped);
    pan.onFinalize({},false);tick();assert.deepEqual(camera(),tapped);
    const resized=map.beginOverviewDrag({x:.5,y:.5});resize(420,300);const fresh=camera();resized.move({x:.1,y:.1});resized.finish(true);tick();assert.deepEqual(camera(),fresh);
    assert.deepEqual(map.captureState().selection,before);
    input('camera',{zoom:3,panX:0,panY:0});tick();const last=emitted.length;map.navigateOverview({x:.9,y:.1});tick();
    assert.deepEqual(camera(),{zoom:3,panX:0,panY:0});assert.equal(emitted.length,last+1);assert.equal(emitted.at(-1).zoom,3);
  }finally{destroy();}
});


test('globe turn button animates longitude, queues presses and cancels stale frames without resetting camera or selection',async()=>{
  let preference;const source={current:async()=>({reduceMotion:false,screenReader:false,boldText:false,fontScale:1}),subscribe:fn=>{preference=fn;return()=>{}},announce:()=>{}};
  const {map,input,data,tick,destroy}=fixture([{provide:Accessibility.SOURCE,useValue:source}]);
  const oldRequest=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  const clock=Object.getOwnPropertyDescriptor(performance,'now'),pending=new Map();let now=0,id=0;
  try {
    await Promise.resolve();tick();Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
    globalThis.requestAnimationFrame=fn=>{pending.set(++id,fn);return id};globalThis.cancelAnimationFrame=i=>pending.delete(i);
    const advance=ms=>{now+=ms;const batch=[...pending.values()];pending.clear();for(const cb of batch)cb(now);tick()};
    const model={...data,projection:'orthographic',globeCenter:[0,0],navigation:{transitionDuration:300}};
    input('data',model);tick();map.select('a');map.setCamera({zoom:2,panX:12,panY:6});tick();
    const longitude=()=>{const f=map.getFrame();assert.ok(f);return f.projectionModel.inverse([0,0])[0]};
    const initial=longitude(),camera=map.getFrame().camera;
    map.turn();tick();assert.equal(longitude(),initial);assert.equal(pending.size,1);
    advance(100);assert.ok(longitude()>initial&&longitude()<initial+30);const before=longitude();
    map.turn();tick();assert.equal(longitude(),before);advance(150);assert.ok(longitude()>before&&longitude()<60);
    advance(150);assert.ok(Math.abs(longitude()-60)<1e-8);assert.deepEqual(map.getFrame().camera,camera);assert.equal(map.captureState().selection.id,'a');
    map.turn();advance(70);const stopped=longitude(),stale=[...pending.values()];map.setCamera({zoom:3,panX:10,panY:5});tick();advance(500);for(const cb of stale)cb(now);tick();assert.equal(longitude(),stopped);assert.equal(map.getFrame().camera.zoom,3);
    preference({reduceMotion:true});tick();const prior=longitude();map.turn();tick();assert.ok(Math.abs(longitude()-prior-30)<1e-8);assert.equal(pending.size,0);
    preference({reduceMotion:false});tick();map.turn();advance(40);input('data',{...model,globeCenter:[-40,0]});tick();advance(400);assert.ok(Math.abs(longitude()+40)<1e-8);assert.equal(pending.size,0);
  }finally{destroy();if(oldRequest)globalThis.requestAnimationFrame=oldRequest;else delete globalThis.requestAnimationFrame;if(oldCancel)globalThis.cancelAnimationFrame=oldCancel;else delete globalThis.cancelAnimationFrame;if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;}
});

test('stable route and point bindings keep camera while measurements advance',()=>{
  const {map,data,input,tick,destroy}=fixture();
  try{
    const base={...data,navigation:{transitionDuration:0}};input('data',base);tick();map.setCamera({zoom:3,panX:12,panY:6});tick();
    const camera=map.getFrame().camera;
    for(let i=1;i<=16;i++){
      const route=prepareRouteLayer([{id:'moving',coordinates:[[1,1],[1+i/10,2]]}],{id:'route',affectsMapView:false});
      const points=preparePointLayer([{id:'cursor',coordinate:[1+i/10,2]}],{id:'cursor',affectsMapView:false});
      assert.equal(route.status,'ok');assert.equal(points.status,'ok');input('routeLayers',[route.value]);input('pointLayers',[points.value]);tick();
      assert.ok(map.getFrame());assert.deepEqual(map.getFrame().camera,camera);
    }
  }finally{destroy();}
});

test('activating a cluster expands it by default and individual point zoom is opt-in and clamped',()=>{
  const {map,data,input,tick,destroy}=fixture();
  const layer=preparePointLayer([{id:'a',coordinate:[1,1]},{id:'b',coordinate:[1.01,1.01]},{id:'single',coordinate:[8,2]}],
    {id:'pins',cluster:{enabled:true,algorithm:'grid',minPoints:2,cellSize:48}});
  assert.equal(layer.status,'ok');
  const model={...data,maxZoom:4,pointLayers:[layer.value],navigation:{transitionDuration:0,panBounds:'none'}};
  const frame=()=>map.getFrame();
  const group=()=>{const p=frame().pointLayers[0].points.find(p=>p.count>1);assert.ok(p);return {kind:'point',layerId:'pins',id:p.id}};
  const single={kind:'point',layerId:'pins',id:'single'};
  try{
    input('data',model);tick();
    map.selectTarget(group());tick();assert.equal(frame().camera.zoom,1);
    const hit=frame().pointLayers[0].points.find(p=>p.count>1);
    handlers.get('tap').onEnd({x:hit.x,y:hit.y,numberOfPointers:1},true);tick();assert.ok(frame().camera.zoom>1);
    input('data',{...model,clusterZoom:false});tick();map.reset();tick();
    map.activateTarget(group());tick();assert.equal(frame().camera.zoom,1);assert.ok(map.captureState().selection);
    map.activateTarget(single);tick();assert.equal(frame().camera.zoom,1);assert.equal(map.captureState().selection.id,'single');
    input('data',{...model,pointZoom:true,clusterZoom:false});tick();map.reset();tick();
    map.selectTarget(single);tick();assert.equal(frame().camera.zoom,1);
    map.activateTarget(single);tick();assert.equal(frame().camera.zoom,2);
    assert.equal(map.captureState().selection.id,'single');
    const p=frame().pointLayers[0].points.find(p=>p.id==='single');assert.ok(p);assert.ok(Math.abs(p.x-frame().width/2)<1e-5);assert.ok(Math.abs(p.y-frame().height/2)<1e-5);
    map.activateTarget(single);tick();assert.equal(frame().camera.zoom,4);
    const atLimit=frame().camera;map.activateTarget(single);tick();assert.deepEqual(frame().camera,atLimit);
    const coincident=preparePointLayer([{id:'a',coordinate:[1,1]},{id:'b',coordinate:[1,1]}],{id:'pins',cluster:{enabled:true,minPoints:2}});
    assert.equal(coincident.status,'ok');input('data',{...model,pointLayers:[coincident.value]});tick();map.reset();tick();
    map.activateTarget(group());tick();assert.equal(frame().camera.zoom,1);assert.ok(map.captureState().selection);
  }finally{destroy();}
});

test('tooltip binding retains active drill formatter, selection, camera and activation modality',()=>{
  const {map,data,input,tick,destroy}=fixture();
  const child={...data,title:'Child',tooltip:{formatter:()=> 'child formatter',position:'pointer'}};
  const root={...data,children:new Map([['a',child]]),tooltip:{formatter:()=> 'root formatter',position:'pointer'},navigation:{transitionDuration:0}};
  const target={kind:'region',id:'a'},point={x:30,y:50};
  try{
    input('data',root);tick();map.select('a');tick();assert.equal(map.tipText().text,'root formatter');
    map.enter();tick();map.setCamera({zoom:2,panX:4,panY:3});tick();
    map.activateTarget(target,point,true);tick();const selected=map.captureState(),frame=map.getFrame();
    assert.deepEqual(selected.path,['a']);assert.equal(selected.selection.id,'a');
    assert.equal(map.tipText().text,'child formatter');assert.deepEqual(map.tipPixel(),point);
    input('tooltipOptions',{touch:false});tick();assert.equal(map.tipText(),undefined);
    assert.deepEqual(map.captureState().selection,selected.selection);assert.deepEqual(map.captureState().path,selected.path);
    assert.equal(map.getFrame(),frame);assert.deepEqual(map.getFrame().camera,selected.camera);
    map.activateTarget(target,point,false);tick();assert.equal(map.tipText().text,'child formatter');
    input('tooltipOptions',{enabled:false,touch:false});tick();assert.equal(map.tipText(),undefined);
    input('tooltipOptions',{enabled:true,touch:false,color:'#123456'});tick();
    assert.equal(map.tipText().text,'child formatter');assert.equal(map.tipStyle().color,'#123456');
    map.activateTarget(target,point,true);tick();assert.equal(map.tipText(),undefined);
    map.selectTarget(target);tick();assert.equal(map.tipText().text,'child formatter');assert.equal(map.tipPixel(),undefined);
    input('tooltipOptions',undefined);tick();assert.equal(map.tipText().text,'child formatter');assert.equal(map.getFrame(),frame);
  }finally{destroy();}
});

test('preserve refresh uses live root bindings when hidden dynamic layers are re-enabled',()=>{
  const {map,data,input,tick,destroy}=fixture();
  const bound=(x)=>{
    const routes=prepareRouteLayer([{id:'moving',coordinates:[[1,1],[x,2]]}],{id:'bound-route',affectsMapView:false});
    const points=preparePointLayer([{id:'cursor',coordinate:[x,2]}],{id:'bound-point',affectsMapView:false});
    assert.equal(routes.status,'ok');assert.equal(points.status,'ok');input('routeLayers',[routes.value]);input('pointLayers',[points.value]);
  };
  try{
    const hidden={...data,preserveViewOnUpdate:true,hiddenLayers:['bound-route','bound-point'],navigation:{transitionDuration:0}};
    bound(2);input('data',hidden);tick();assert.ok(map.getFrame());
    map.setCamera({zoom:2,panX:12,panY:6});map.select('a');tick();const camera=map.getFrame().camera;
    bound(3);tick();assert.deepEqual(map.getFrame().camera,camera);
    const visible={...hidden,hiddenLayers:[]};input('data',visible);tick();
    assert.ok(map.getFrame());assert.deepEqual(map.getFrame().camera,camera);assert.equal(map.captureState().selection.id,'a');
    assert.ok(map.getFrame().routeLayers.find(layer=>layer.id==='bound-route')?.routes.length);
    assert.ok(map.getFrame().pointLayers.find(layer=>layer.id==='bound-point')?.points.length);
    map.selectTarget({kind:'point',layerId:'bound-point',id:'cursor'});tick();
    input('data',{...visible,title:'Updated'});tick();assert.equal(map.captureState().selection.id,'cursor');assert.deepEqual(map.getFrame().camera,camera);
    assert.equal(map.setLayerVisibility('bound-route',false).status,'ok');tick();
    input('data',{...visible,title:'Still hidden'});tick();assert.ok(map.captureState().hiddenLayers.includes('bound-route'));assert.deepEqual(map.getFrame().camera,camera);
  }finally{destroy();}
});

test('preserve refresh captures prior bound extent before simultaneous root model and bindings update',async()=>{
  const {pixelToSourceCoordinate}=await import('@neural-maps/core');const {map,data,input,tick,destroy}=fixture();
  const layer=(x,y)=>{const r=prepareRouteLayer([{id:'moving',coordinates:[[-x,-y],[x,y]]}],{id:'extent',affectsMapView:true});assert.equal(r.status,'ok');return r.value};
  const center=()=>{const f=map.getFrame();return pixelToSourceCoordinate(f,f.width/2,f.height/2,'main')};
  const base={...data,preserveViewOnUpdate:true};
  try{
    input('routeLayers',[layer(14,4)]);input('data',base);tick();map.setCamera({zoom:3,panX:21,panY:-9});map.select('a');tick();
    const before=center();assert.ok(before);
    input('routeLayers',[layer(40,12)]);input('data',{...base,title:'New extent'});tick();
    const after=center();assert.ok(after);assert.equal(map.getFrame().camera.zoom,3);
    assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<1e-5,JSON.stringify({before,after}));assert.equal(map.captureState().selection.id,'a');
  }finally{destroy();}
});

test('preserve refresh retains drill levels without applying root area and value bindings to the child',async()=>{
  const {prepareAreaLayer}=await import('@neural-maps/core');const {map,data,input,tick,destroy}=fixture();
  const area=prepareAreaLayer(data.map,{id:'bound-zone',affectsMapView:false});assert.equal(area.status,'ok');
  const child={...data,title:'Child'},root={...data,preserveViewOnUpdate:true,children:new Map([['a',child]]),navigation:{transitionDuration:0}};
  try{
    input('areaLayers',[area.value]);input('regionData',[{featureId:'a',value:99},{featureId:'b',value:88}]);input('data',root);tick();
    map.setCamera({zoom:2,panX:8,panY:3});map.select('a');tick();const rootCamera=map.getFrame().camera;
    assert.equal(getMapFeature(map.getFrame(),'a').value,99);map.enter();tick();
    assert.equal(map.getFrame().areaLayers.length,0);assert.equal(getMapFeature(map.getFrame(),'a').value,1);
    map.setCamera({zoom:3,panX:4,panY:5});map.select('b');tick();const childCamera=map.getFrame().camera;
    const hidden={...root,hiddenLayers:['bound-zone']};input('regionData',[{featureId:'a',value:77},{featureId:'b',value:66}]);input('data',hidden);tick();
    assert.deepEqual(map.captureState().path,['a']);assert.deepEqual(map.getFrame().camera,childCamera);assert.equal(map.captureState().selection.id,'b');
    assert.equal(map.getFrame().areaLayers.length,0);assert.equal(getMapFeature(map.getFrame(),'a').value,1);
    map.back();tick();assert.deepEqual(map.captureState().path,[]);assert.deepEqual(map.getFrame().camera,rootCamera);assert.equal(getMapFeature(map.getFrame(),'a').value,77);
    input('data',{...hidden,hiddenLayers:[]});tick();assert.deepEqual(map.getFrame().camera,rootCamera);assert.ok(map.getFrame().areaLayers.find(layer=>layer.id==='bound-zone'));
  }finally{destroy();}
});
