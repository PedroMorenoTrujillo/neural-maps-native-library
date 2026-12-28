// Native gesture adapter for @neural-maps/web's MIT proposal and editor contracts.
import {signal} from '@angular/core';
import {gestureViewAt} from './insets.js';
import type {MapFrame,MapResult,XY} from '@neural-maps/core';
import type {NativeMap} from './native-map.js';
import type {PlannedAnnotation} from './annotations.js';
import {shapes,containsShape} from './annotation-drawing.js';
import {annotationEditError,annotationHandlePosition,proposeAnnotationEdit,
  type AnnotationEditReference,type AnnotationEditTarget,type AnnotationEditProposal} from './annotation-edit.js';

export interface AnnotationEditorOptions {
  readonly layers?:readonly string[];
  readonly touch?:boolean;
  readonly onPreview?:(proposal:AnnotationEditProposal)=>void;
  readonly onCommit:(proposal:AnnotationEditProposal)=>void;
  readonly onCancel?:(reason:'cancelled'|'frame-changed'|'multitouch'|'destroyed')=>void;
}

export interface MapAnnotationEditor {
  select(reference:AnnotationEditReference|null):MapResult<true>;
  nudge(target:AnnotationEditTarget,delta:XY):MapResult<AnnotationEditProposal>;
  /** Start on a selected shape or edit handle in plot coordinates. */
  begin(start:XY):void;
  /** Preview a drag, or submit its final position when commit is true. */
  move(point:XY,commit?:boolean):void;
  isDragging():boolean;
  cancel():void;
  destroy():void;
}


type Cancel=Parameters<NonNullable<AnnotationEditorOptions['onCancel']>>[0];
interface Drag {frame:MapFrame;item:PlannedAnnotation;start:XY;target:AnnotationEditTarget}
export class EditorSession implements MapAnnotationEditor {
  private disposed=false;
  readonly selected=signal<AnnotationEditReference|null>(null);
  readonly preview=signal<PlannedAnnotation|undefined>(undefined);
  private drag?:Drag;
  constructor(private map:NativeMap,private options:AnnotationEditorOptions){}
  private find(ref:AnnotationEditReference|null) {
    if(!ref||this.disposed||this.map.isDestroyed()||this.options.layers&&!this.options.layers.includes(ref.layerId))return;
    const frame=this.map.getFrame();
    return frame&&shapes(frame,this.map.getAnnotationLayers()).find(i=>i.source.interactive&&
      i.layerId===ref.layerId&&i.id===ref.id&&this.map.annotationSelectable(i));
  }
  select(ref:AnnotationEditReference|null):MapResult<true> {
    if(this.disposed||ref!==null&&!this.find(ref))return annotationEditError('Select a visible interactive annotation.');
    this.cancel();
    this.selected.set(ref?{id:ref.id,layerId:ref.layerId}:null);
    return {status:'ok',value:true};
  }
  nudge(target:AnnotationEditTarget,delta:XY):MapResult<AnnotationEditProposal>{
    const item=this.find(this.selected());
    if(!item||this.drag||!target||!['annotation','anchor'].includes(target.kind))
      return annotationEditError('Select an available annotation before moving it.');
    const result=proposeAnnotationEdit(this.map,item,target,delta);
    if(result.status==='invalid')return result;
    this.options.onCommit(result.value.proposal);
    return {status:'ok',value:result.value.proposal};
  }
  touchEnabled(){return this.options.touch!==false;}
  isDragging(){return !!this.drag;}
  begin(start:XY) {
    this.cancel();
    if(!Number.isFinite(start.x)||!Number.isFinite(start.y))return;
    const item=this.find(this.selected()),frame=this.map.getFrame();
    if(!frame||!item||!this.touchEnabled())return;
    const view=gestureViewAt(frame,start);
    if(view.id!==item.viewId)return;
    let target:AnnotationEditTarget={kind:'annotation'};
    const center=annotationHandlePosition(frame,item,target)!;
    let closest=Math.hypot(center.x-start.x,center.y-start.y);
    if(item.anchors.length>1)item.anchors.forEach((_,index)=>{
      const candidate={kind:'anchor' as const,index};
      const v=annotationHandlePosition(frame,item,candidate)!;
      const distance=Math.hypot(start.x-v.x,start.y-v.y);
      if(distance<closest){target=candidate;closest=distance;}
    });
    if(closest>14){
      if(!containsShape(frame,item,view.anchor(start)))return;
      target={kind:'annotation'};
    }
    this.drag={frame,item,target,start:{x:start.x,y:start.y}};
  }
  move(p:XY,commit=false) {
    const drag=this.drag;
    if(!drag)return;
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return this.cancel();
    if(drag.frame!==this.map.getFrame()||this.find(this.selected())?.source!==drag.item.source)
      return this.cancel('frame-changed');
    const result=proposeAnnotationEdit(this.map,drag.item,drag.target,{x:p.x-drag.start.x,y:p.y-drag.start.y});
    if(result.status==='invalid'){
      this.preview.set(undefined);
      if(commit)this.cancel();
      return;
    }
    if(commit){
      this.drag=undefined;
      this.preview.set(undefined);
      this.options.onCommit(result.value.proposal);
    }else{
      this.preview.set(result.value.preview);
      this.options.onPreview?.(result.value.proposal);
    }
  }
  cancel(reason:Cancel='cancelled') {
    if(!this.drag)return;
    this.drag=undefined;
    this.preview.set(undefined);
    this.options.onCancel?.(reason);
  }
  destroy(){
    if(this.disposed)return;
    this.disposed=true;
    editorFor(this.map).set(undefined);
    this.cancel('destroyed');
  }
}

const sessions=new WeakMap<NativeMap,ReturnType<typeof signal<EditorSession|undefined>>>();
export function editorFor(map:NativeMap){
  let cell=sessions.get(map);
  if(!cell){cell=signal<EditorSession|undefined>(undefined);sessions.set(map,cell);}
  return cell;
}
export function createAnnotationEditor(map:NativeMap,options:AnnotationEditorOptions):MapResult<MapAnnotationEditor>{
  if(!map||map.isDestroyed()||editorFor(map)()||typeof options?.onCommit!=='function'||
    options.touch!==undefined&&typeof options.touch!=='boolean'||
    options.layers!==undefined&&(!Array.isArray(options.layers)||options.layers.some(id=>!id||typeof id!=='string'))||
    options.onPreview!==undefined&&typeof options.onPreview!=='function'||
    options.onCancel!==undefined&&typeof options.onCancel!=='function')
    return annotationEditError('Expected a live map, no existing editor and valid edit callbacks.');
  const session=new EditorSession(map,options);
  editorFor(map).set(session);
  return {status:'ok',value:session};
}
