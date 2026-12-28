import {annotationHandlePosition} from './annotation-edit.js';
import {getMapView,resolveMapAnchor,type Bounds,type MapFrame,type XY} from '@neural-maps/core';
import type {NativeMapTarget} from './scene.js';

type Side='top'|'right'|'bottom'|'left';
type Size=Readonly<{width:number;height:number}>;

export interface NativeTooltipPositionContext {
  readonly mode:'pointer'|'point'|'fixed';
  readonly anchor:Readonly<XY>;
  readonly suggested:Readonly<XY>;
  readonly size:Size;
  readonly bounds:Readonly<Bounds>;
  readonly side:Side|undefined;
}

export interface NativeTooltipPosition {
  /** Omit to keep the accessible, in-flow tooltip below the map. */
  position?:NativeTooltipPositionContext['mode'];
  fixedPosition?:'top-left'|'top-right'|'bottom-left'|'bottom-right';
  placement?:Side|'auto';
  /** Distance in device-independent units. */
  offset?:number;
  positioner?:(context:NativeTooltipPositionContext)=>Readonly<XY>|undefined;
}

export function tipAnchor(frame:MapFrame,item:NativeMapTarget & {annotation?:XY|import('./annotations.js').PlannedAnnotation},mode:NativeTooltipPositionContext['mode'],pixel?:XY) {
  if(mode==='pointer'&&pixel&&Number.isFinite(pixel.x)&&Number.isFinite(pixel.y))
    return {x:pixel.x,y:pixel.y};
  if(mode!=='fixed'){
    const {id,viewId}=item;
    if(item.kind==='annotation')return item.annotation && ('source' in item.annotation
      ? annotationHandlePosition(frame,item.annotation,{kind:'annotation'}) : {x:item.annotation.x,y:item.annotation.y});
    if(item.kind==='marker') {
      const marker=getMapView(frame,viewId??'main')?.markers.find(m=>m.id===id);
      if(!marker)return;
      const result=resolveMapAnchor(frame,{type:'pixel',x:marker.x,y:marker.y,viewId});
      return result.status==='ok' && result.value ? {x:result.value.x,y:result.value.y} : undefined;
    }
    const result=resolveMapAnchor(frame,item.kind==='region'?{type:'region',id,viewId}:
      item.kind==='tile'?{type:'tile',layerId:item.layerId,id}:
      {type:item.kind,layerId:item.layerId,id,viewId});
    if(result.status==='ok'&&result.value)return {x:result.value.x,y:result.value.y};
    return;
  }
  return {x:frame.width/2,y:frame.height/2};
}

const opposite:Record<Side,Side>={top:'bottom',bottom:'top',left:'right',right:'left'};
const sides:Side[]=['top','bottom','right','left'];

/** Both Core anchors and native LayoutEvent measurements are in host units. */
export function tipPlacement(frame:Size,anchor:XY,size:Size,options:NativeTooltipPosition,
    onError:(error:unknown)=>void) {
  const mode=options.position;
  if(!mode||![anchor.x,anchor.y,frame.width,frame.height,size.width,size.height].every(Number.isFinite)||
     size.width<=0||size.height<=0||size.width>frame.width-16||size.height>frame.height-16)return;
  const bounds={left:8,top:8,right:frame.width-8,bottom:frame.height-8};
  const maxX=bounds.right-size.width,maxY=bounds.bottom-size.height;
  const clamp=({x,y}:XY)=>({x:Math.min(maxX,Math.max(8,x)),y:Math.min(maxY,Math.max(8,y))});
  const gap=options.offset!==undefined&&Number.isFinite(options.offset)&&options.offset>=0?options.offset:12;
  let side:Side|undefined;
  let point:XY;
  if(mode==='fixed'){
    const corner=options.fixedPosition??'top-right';
    const inset=Math.max(0,gap-8);
    point={x:corner.endsWith('right')?maxX-inset:8+inset,y:corner.startsWith('top')?8+inset:maxY-inset};
  }else{
    const top=anchor.y-gap-size.height,bottom=anchor.y+gap;
    const left=anchor.x-gap-size.width,right=anchor.x+gap;
    const preferred=options.placement??'auto';
    if(preferred==='auto'||!Object.hasOwn(opposite,preferred)){
      side=top>=8?'top':'bottom';
      point={x:right<=maxX?right:left,y:side==='top'?top:bottom};
    }else{
      const {x,y}=clamp({x:anchor.x-size.width/2,y:anchor.y-size.height/2});
      const positions={top:{x,y:top},bottom:{x,y:bottom},left:{x:left,y},right:{x:right,y}};
      side=[preferred,opposite[preferred],...sides].find(key=>{
        const p=positions[key];
        return p.x>=8&&p.x<=maxX&&p.y>=8&&p.y<=maxY;
      })??preferred;
      point=positions[side];
    }
  }
  const suggested=clamp(point);
  if(options.positioner){
    try{
      const custom=options.positioner(Object.freeze({mode,side,anchor:Object.freeze({...anchor}),
        size:Object.freeze({...size}),bounds:Object.freeze(bounds),suggested:Object.freeze(suggested)}));
      if(custom!==undefined){
        if(!custom||!Number.isFinite(custom.x)||!Number.isFinite(custom.y))
          throw Error('Tooltip position must contain finite coordinates.');
        return clamp(custom);
      }
    }catch(error){onError(error);}
  }
  return suggested;
}
