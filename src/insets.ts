import {mapInsetAt,getMapView,zoomCamera,type MapCamera,type MapFrame,type MapInsetFrame,type XY} from '@neural-maps/core';
import {paint} from './presentation.js';

export function insetSize(i:MapInsetFrame) {
  return {width:i.bounds.right-i.bounds.left,height:i.bounds.bottom-i.bounds.top};
}

// Small viewports use a larger logical canvas in Core. A gesture arrives
// in measured device-independent pixels, relative to the actual host.
export function insetPoint(i:MapInsetFrame,point:XY):XY {
  const size=insetSize(i);
  return {x:point.x*i.frame.width/size.width,y:point.y*i.frame.height/size.height};
}

export function clipInset(i:MapInsetFrame,body:string,index:number) {
  const {width:w,height:h}=i.frame;
  const path=i.shape==='ellipse'
    ? 'M0 '+h/2+'A'+w/2+' '+h/2+' 0 1 0 '+w+' '+h/2+'A'+w/2+' '+h/2+' 0 1 0 0 '+h/2+'Z'
    :i.shape==='polygon'?'M'+i.field.map(p=>p.x+' '+p.y).join('L')+'Z':'M0 0H'+w+'V'+h+'H0Z';
  const id='native-inset-'+index;
  const stroke=i.borderWidth*2*w/insetSize(i).width;
  const border=stroke?'<path d="'+path+'" stroke="'+paint(i.borderColor,'#94a3b8')+'" stroke-width="'+stroke+'" fill="none"/>':'';
  return '<defs><clipPath id="'+id+'"><path d="'+path+'"/></clipPath></defs>'+
    '<g clip-path="url(#'+id+')"><path d="'+path+'" fill="'+paint(i.background,'#ffffff')+'"/>'+body+border+'</g>';
}

// Apply one absolute zoom to the other uncontrolled views. Core owns focal
// transforms and each destination's limits. Derived cameras never feed back.
export function linkedCameras(frame:MapFrame,origin:string,zoom:number,
    controlled:(id:string)=>boolean) {
  const changes=new Map<string,MapCamera>();
  const source=getMapView(frame,origin);
  if(!source||controlled(origin)||source.camera.zoom===zoom)return changes;
  for(const id of ['main',...frame.insets.map(i=>i.id)]){
    if(id===origin||controlled(id))continue;
    const target=getMapView(frame,id)!;
    const camera=zoomCamera(target,zoom/target.camera.zoom);
    if(camera.zoom!==target.camera.zoom)changes.set(id,camera);
  }
  return changes;
}

// The gesture handler covers a rectangular native View. Pick the actual
// owner once, before the drag crosses a clipped edge or another viewport.
export function gestureView(root:MapFrame,hostId:string,origin?:XY){
  const host=root.insets.find(i=>i.id===hostId);
  if(!host)return;
  const screen=(p:XY)=>({x:p.x+host.bounds.left,y:p.y+host.bounds.top});
  const start=origin&&screen(origin);
  const target=start?mapInsetAt(root,start.x,start.y):host;
  return projection(root,target,screen);
}

/** Resolve the owner at contact start. Coordinates are relative to the measured plot. */
export function gestureViewAt(root:MapFrame,origin:XY) {
  return projection(root,mapInsetAt(root,origin.x,origin.y),p=>p);
}

function projection(root:MapFrame,target:MapInsetFrame|undefined,screen:(p:XY)=>XY) {
  const local=(p:XY)=>target?insetPoint(target,p):p;
  return {root,id:target?.id??'main',frame:target?.frame??root,delta:local,
    anchor(p:XY){
      const xy=screen(p);
      return target?local({x:xy.x-target.bounds.left,y:xy.y-target.bounds.top}):xy;
    }};
}
