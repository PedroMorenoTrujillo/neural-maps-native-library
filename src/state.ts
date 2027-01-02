import {cameraForView, pixelToSourceCoordinate, type MapCamera, type MapFrame,type XY,type Position} from '@neural-maps/core';
import type {NativeMapData, NativeMapSelection, NativeMapTarget, ViewState} from './scene.js';
import {home, layout, viewport, describe} from './scene.js';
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
  readonly legendPages:Readonly<Record<string,number>>;
  readonly hiddenLayerClasses:Readonly<Record<string,readonly number[]>>;
  readonly insets: readonly InsetCamera[];
  readonly roll: number;
}

export interface ClassVisibility {
  readonly legendId:string;
  readonly context:import('./legends.js').ColorLegendContext;
  readonly applied:boolean;
  readonly hiddenClasses:NonNullable<NativeMapData['hiddenColorClasses']>;
  readonly classIndex:number;
  readonly visible:boolean;
  readonly hiddenClassIndices:readonly number[];
}

export function dataChanges(before:NativeMapData,after:NativeMapData){
  const fields={map:'map',measurements:'data',markers:'markers',captions:'captions',annotations:'annotationLayers',points:'pointLayers',routes:'routeLayers',
    areas:'areaLayers',tiles:'tileLayers',raster:'raster'} as const;
  const keys=Object.keys(fields) as (keyof typeof fields)[];
  return Object.freeze(keys.filter(k=>before[fields[k]]!==after[fields[k]]));
}

type Size = {width:number;height:number};
export type NativeMapEventDetail =
  | {type:'load'|'render'|'destroy'|'restore'}
  | {type:'data';sourceChanged:boolean;changed:ReturnType<typeof dataChanges>}
  | {type:'resize';previous:Size;size:Size}
  | {type:'camera';viewId:string;camera:MapCamera;applied:boolean}
  | {type:'selection';item?:NativeMapSelection;applied:boolean}
  | {type:'visibility';hiddenLayers:readonly string[]}
  | {type:'colorClass';change:ClassVisibility;applied:boolean}
  | {type:'rasterTile';event:import('./remote.js').RasterTileEvent}
  | {type:'legendPage';change:import('./legends.js').ColorLegendPage}
  | {type:'pointer';action:'move'|'activate'|'leave';item?:NativeMapSelection;viewId:string;pixel?:XY;pointerType:'touch'|'hover';coordinate?:Position;sourceCoordinate?:Position;projected?:Position};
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

/** Root-only live input overrides. Keep the public raw Level.data model unchanged. */
export interface RootBindings {
  regionData?:NativeMapData['data'];
  routeLayers?:NativeMapData['routeLayers'];
  pointLayers?:NativeMapData['pointLayers'];
  areaLayers?:NativeMapData['areaLayers'];
}
export function bindRootModel(data:NativeMapData,bindings?:RootBindings):NativeMapData {
  if(!bindings || (bindings.regionData===undefined&&bindings.routeLayers===undefined&&
    bindings.pointLayers===undefined&&bindings.areaLayers===undefined))return data;
  return {...data,data:bindings.regionData??data.data,routeLayers:bindings.routeLayers??data.routeLayers,
    pointLayers:bindings.pointLayers??data.pointLayers,areaLayers:bindings.areaLayers??data.areaLayers};
}

// Retain geographic intent when projection or extent changes, not stale pixels.
export function updateLevels(data: NativeMapData, previous?: Level[], size?: Size,
    root?:{before?:RootBindings;after?:RootBindings}): Level[] {
  if(!previous?.length || !data.preserveViewOnUpdate || data.map.coordinateSpace!==previous[0].data.map.coordinateSpace)
    return [{data,path:[],view:home(data)}];
  const next:Level[]=[];
  let current=data;
  for(const old of previous) {
    if(old.path.length) {
      const child=current.children?.get(old.path.at(-1)!);
      if(!child || child.map.coordinateSpace!==old.data.map.coordinateSpace)break;
      current=child;
    }
    // Bound root series may include layer IDs absent from the source model.
    // Reconstruct from the last effective root and the new live bindings; do
    // not write either transient model into the drill stack or child levels.
    const prior=old.path.length?old.data:bindRootModel(old.data,root?.before);
    const effective=old.path.length?current:bindRootModel(current,root?.after);
    next.push({data:current,path:old.path,view:refresh(effective,prior===old.data?old:{...old,data:prior},size)});
  }
  return next;
}

function refresh(data:NativeMapData,old:Level,size?:Size) {
  const view=home(data);
  const target=old.view.selected;
  if (target?.kind!=='point' || old.data.pointLayers===data.pointLayers) view.selected=target;
  if (data.projection===old.data.projection) {
    if(data.roll===old.data.roll)view.roll=old.view.roll;
    if(data.globeCenter?.[0]===old.data.globeCenter?.[0]&&data.globeCenter?.[1]===old.data.globeCenter?.[1])
      view.center=old.view.center;
  }
  if (data.hiddenLayers===old.data.hiddenLayers) {
    const ids=new Set([data.raster?.layer.id,...[data.areaLayers,data.routeLayers,data.tileLayers,data.pointLayers]
      .flatMap(layers=>layers?.map(l=>l.id)??[])]);
    view.hiddenLayers=old.view.hiddenLayers?.filter(id=>ids.has(id));
  }
  if (data.hiddenColorClasses===old.data.hiddenColorClasses &&
      data.colorAxes===old.data.colorAxes && data.sharedScale===old.data.sharedScale) {
    if(data.scale===old.data.scale)view.hidden=old.view.hidden;
    // A data refresh can remove a layer or reuse its ID with a different
    // classifier. Never feed an obsolete visibility mask back into Core.
    if(old.view.layerMasks) {
      const byId=(input:NativeMapData)=>new Map([
        ...input.areaLayers??[],...input.tileLayers??[],...input.routeLayers??[],...input.pointLayers??[],
      ].map(layer=>[layer.id,layer.colorScale] as const));
      const prior=byId(old.data),current=byId(data);
      view.layerMasks=Object.fromEntries(Object.entries(old.view.layerMasks).filter(([id])=>
        current.has(id)&&prior.has(id)&&current.get(id)===prior.get(id)));
    }
  }
  if(data.colorLegend===old.data.colorLegend)view.legendPages=old.view.legendPages;
  if (!size) return view;
  const plan=(d:NativeMapData,v:ViewState)=>layout({...d,hiddenLayers:v.hiddenLayers,hiddenColorClasses:{...d.hiddenColorClasses,layers:v.layerMasks},
    globeCenter:v.center??d.globeCenter},size.width,size.height,v.roll,v.hidden);
  const from=viewport(plan(old.data,old.view),old.data.camera??old.view.camera);
  let to=plan(data,view);
  // A roll supported by the old geometry may put a new polygon on a pole.
  // Discard only the inherited angle, never replace an explicit input.
  if(to.status==='invalid'&&to.diagnostic.code==='UNSUPPORTED_ROTATED_GEOMETRY'&&view.roll!==home(data).roll){
    view.roll=home(data).roll;
    to=plan(data,view);
  }
  if (from.status==='ok' && to.status==='ok' && !data.camera) {
    // Recentring on the old geography would undo a new explicit globe position.
    const reoriented=data.projection==='orthographic'&&old.data.projection===data.projection&&
      (data.globeCenter?.[0]!==old.data.globeCenter?.[0]||data.globeCenter?.[1]!==old.data.globeCenter?.[1]);
    view.camera=reoriented?{...view.camera,zoom:Math.min(to.value.cameraLimits[1],
      Math.max(to.value.cameraLimits[0],from.value.camera.zoom))}:retainCamera(from.value,to.value)??view.camera;
  }
  if(target) {
    const next=viewport(to,data.camera??view.camera);
    const before=from.status==='ok' && describe(from.value,target,old.path,old.data);
    const after=next.status==='ok' && describe(next.value,target,old.path,data);
    // A grid cell may keep its identifier after its membership changes.
    view.selected=before && after && sameMembers(before.memberIds,after.memberIds) ? target : undefined;
  }
  return view;
}

function sameMembers(before?:readonly string[],after?:readonly string[]) {
  if(!before || !after)return before===after;
  if(before.length!==after.length)return false;
  const ids=new Set(before);
  return after.every(id=>ids.has(id));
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
