import {cameraForView, pixelToSourceCoordinate, type MapCamera, type MapFrame} from '@neural-maps/core';
import type {NativeMapData, NativeMapSelection, NativeMapTarget, ViewState} from './scene.js';
import {home, layout, viewport} from './scene.js';
import type {InsetCamera} from './presentation.js';

export interface Level {
  data: NativeMapData;
  path: readonly string[];
  view: ViewState;
}

export interface NativeMapSnapshot {
  readonly path: readonly string[];
  readonly camera: MapCamera;
  readonly selection: NativeMapTarget | null;
  readonly hiddenLayers: readonly string[];
  readonly hiddenClasses: readonly number[];
  readonly insets: readonly InsetCamera[];
  readonly roll: number;
}

export interface ClassVisibility {
  readonly legendId:'regions';
  readonly classIndex:number;
  readonly visible:boolean;
  readonly hiddenClassIndices:readonly number[];
}

type Size = {width:number;height:number};
export type NativeMapEventDetail =
  | {type:'load'|'render'|'destroy'|'restore'}
  | {type:'data';sourceChanged:boolean}
  | {type:'resize';previous:Size;size:Size}
  | {type:'camera';viewId:string;camera:MapCamera;applied:boolean}
  | {type:'selection';item?:NativeMapSelection;applied:boolean}
  | {type:'visibility';hiddenLayers:readonly string[]}
  | {type:'colorClass';change:ClassVisibility}
  | {type:'pointer';action:'move'|'leave';item?:NativeMapSelection};
export type NativeMapEvent = Readonly<NativeMapEventDetail & {sequence:number;frame:MapFrame}>;

export function retainCamera(before: MapFrame, next: MapFrame) {
  if (before.coordinateSpace !== next.coordinateSpace) return;
  const zoom = Math.min(next.cameraLimits[1], Math.max(next.cameraLimits[0],before.camera.zoom));
  if (before.layout===next.layout && zoom===before.camera.zoom) return before.camera;
  const center=pixelToSourceCoordinate(before,before.width/2,before.height/2,'main');
  if (!center || !next.projectionModel.visible(center)) return;
  const restored=next.projectionModel.inverse(next.projectionModel.forward(center));
  if (!restored) return;
  const dx=restored[0]-center[0];
  if (Math.abs(next.coordinateSpace==='geographic'?((dx+540)%360)-180:dx)>1e-5 ||
      Math.abs(restored[1]-center[1])>1e-5) return;
  const planned=cameraForView(next,center,zoom);
  return planned.status==='ok' ? planned.value : undefined;
}

// Retain geographic intent when projection or extent changes, not stale pixels.
export function updateLevels(data: NativeMapData, previous?: Level[], size?: Size): Level[] {
  const view=home(data), root={data,path:[],view};
  const old=previous?.[0];
  if (!old || !data.preserveViewOnUpdate || data.map.coordinateSpace!==old.data.map.coordinateSpace) return [root];
  const target=old.view.selected;
  if (target?.kind!=='point' || old.data.pointLayers===data.pointLayers) view.selected=target;
  if (data.projection===old.data.projection) {
    view.roll=old.view.roll;
    view.center=old.view.center;
  }
  if (data.hiddenLayers===old.data.hiddenLayers) {
    const ids=new Set([data.raster?.layer.id,...[data.areaLayers,data.routeLayers,data.tileLayers,data.pointLayers]
      .flatMap(layers=>layers?.map(l=>l.id)??[])]);
    view.hiddenLayers=old.view.hiddenLayers?.filter(id=>ids.has(id));
  }
  if (data.scale===old.data.scale && data.hiddenColorClasses===old.data.hiddenColorClasses) view.hidden=old.view.hidden;
  if (!size || data.camera) return [root];
  const plan=(d:NativeMapData,v:ViewState)=>layout({...d,hiddenLayers:v.hiddenLayers,
    globeCenter:v.center??d.globeCenter},size.width,size.height,v.roll,v.hidden);
  const from=viewport(plan(old.data,old.view),old.data.camera??old.view.camera);
  const to=plan(data,view);
  if (from.status==='ok' && to.status==='ok') view.camera=retainCamera(from.value,to.value)??view.camera;
  return [root];
}

// Snapshot listeners for each dispatch. Nested changes run after the current
// event so subscribers observe the same sequence even when a listener mutates.
export class NativeEvents {
  private sequence = 0;
  private running = false;
  private readonly queue: NativeMapEvent[] = [];
  private readonly listeners = new Set<(event:NativeMapEvent)=>void>();
  private destroyed = false;

  subscribe(listener:(event:NativeMapEvent)=>void, options?:{types?:readonly NativeMapEvent['type'][]}) {
    const types = options?.types && new Set(options.types);
    const deliver=(event:NativeMapEvent)=>{if (!types || types.has(event.type)) listener(event);};
    if (!this.destroyed) this.listeners.add(deliver);
    return () => {this.listeners.delete(deliver);};
  }

  emit(detail:NativeMapEventDetail, getFrame:()=>MapFrame|undefined, onError:(error:unknown)=>void) {
    if (this.destroyed) return;
    if (detail.type==='destroy') this.destroyed=true;
    if (!this.listeners.size) return;
    const frame=getFrame();
    if (!frame) {
      if (this.destroyed) this.listeners.clear();
      return;
    }
    this.queue.push(Object.freeze({...detail,frame,sequence:++this.sequence}));
    if (this.running) return;
    this.running=true;
    try {
      while (this.queue.length) {
        const event=this.queue.shift()!;
        for (const listener of [...this.listeners]) {
          try { listener(event); } catch (error) { onError(error); }
        }
      }
    } finally {
      this.running=false;
      if (this.destroyed) this.listeners.clear();
    }
  }
}
