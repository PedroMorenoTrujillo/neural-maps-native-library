import type {PlannedAnnotation,PreparedAnnotationLayer} from './annotations.js';
import {shapes,containsShape,shapeSvg} from './annotation-drawing.js';
import {itemPaint,type NativeItemAppearance,type NativeItemPaintStyle,type PaintContext} from './item-appearance.js';
import {clipInset,insetSize,insetPoint} from './insets.js';
import type {ExportFragments,ViewFragments} from './export-layers.js';
import {paint,textureImage,rasterSvg,type LocalRaster,type MapPaint} from './presentation.js';
import type {MapPlanOptions,MapLayerOrderEntry,MapInsetOptions,MapDrawTarget} from '@neural-maps/core';
import {chartSvg,highlightSvg,insideViewport} from './studio.js';
import {globeSvg,sectorAt,type GlobeSector} from './globe.js';
import {surfaceImage,type NativeSurface} from './surface.js';
import {isPreparedPointImage} from '@neural-maps/core';
import {clusterSvg,isLocalPng, decorationSvg, decorationMarkup, imageBoxes, labelsFor, type MapDecorations} from './decorations.js';
import {
  getTilePoint, hitTestTile, pixelToSourceCoordinate, type PreparedTileLayer, type Position,
  hitTestArea, getAreaFeature, type PreparedAreaLayer,
  fitMapBounds, getClusterBounds, getMapRoute, hitTestRoute, type PreparedRouteLayer,
  queryMapItems, describeColorScale, getMapFeature, getMapPoint, hitTestMap, hitTestPoint, planMap, pointSymbolPath,
  type PreparedPointLayer, type PlannedPoint, visibleMapFeatures, withMapCamera, zoomCamera,
  type ColorScale, type MapCamera, type MapDatum, type MapFrame,
  type MapResult, type PreparedMap, type XY, getMapView, mapInsetAt,
} from '@neural-maps/core';
import {routeSvg} from './routes.js';

export type NativeProjection = 'equalEarth' | 'equirectangular' | 'mercator' | 'miller' | 'lambertConformalConic' | 'orthographic';
export type NativeMapTarget = {viewId?:string} & ({kind: 'region'; id: string} | {kind:'annotation';id:string;layerId?:string} | {kind: 'marker'; id:string} | {kind: 'point'; layerId: string; id: string}
  | {kind: 'area'; layerId: string; id: string; surfaceValue?:number}
  | {kind: 'tile'; layerId: string; id: string}
  | {kind: 'route'; layerId: string; id: string});

export type NativeItemReference=NativeMapTarget | {kind:'bubble'|'cluster';id:string;layerId:string;viewId?:string};

/** False at the map level cannot be re-enabled by a layer. */
export interface MapInteractionRule {
  tracking?: boolean;
  tooltip?: boolean;
  hover?: boolean;
  selection?: boolean;
}

export interface MapInteractionGroup extends MapInteractionRule {
  /** Indexed by original entity ID. An item cannot re-enable a disabled parent. */
  items?:Readonly<Record<string,MapInteractionRule>>;
}

export interface MapInteractionOptions extends MapInteractionRule {
  regions?: MapInteractionGroup;
  markers?: MapInteractionGroup;
  annotations?: MapInteractionGroup;
  layers?: Readonly<Record<string, MapInteractionGroup>>;
}

export interface NativeMapData extends MapDecorations, Pick<MapPlanOptions,
  'markers' | 'colorAxes' | 'viewBounds' | 'regionVisibility' | 'colors' | 'hiddenLayers' | 'hiddenColorClasses' | 'zoomLimits' | 'padding'> {
  description?: string;
  /** Fired once on activation, including proposals for a controlled selection. */
  annotationLayers?:readonly PreparedAnnotationLayer[];
  onAnnotationSelect?:(label:NativeLabelAnnotation|PlannedAnnotation)=>void;
  onMarkerSelect?:(id:string)=>void;
  onRasterTileEvent?:(event:import('./remote.js').RasterTileEvent)=>void;
  onEvent?:(event:import('./state.js').NativeMapEvent)=>void;
  onEventError?:(error:unknown)=>void;
  showControls?: boolean;
  /** Hide only the turn button. Controller and touch rotation stay available. */
  showRotateControl?: boolean;
  annotationSources?: import('./exports.js').AnnotationSources;
  showLabels?: boolean;
  showLegend?: boolean;
  /** Separate paged region keys per inset, using the map’s existing Core scale. */
  showInsetLegend?: boolean;
  colorLegend?: import('./legends.js').ColorLegendOptions | false;
  bubbleLegend?: import('./legends.js').BubbleLegendOptions | false;
  formatValue?:(value:number)=>string;
  legendPosition?: 'top-right' | 'bottom-left';
  layerLabels?: Readonly<Record<string,string>>;
  camera?: MapCamera;
  selectedId?: string | null;
  selectedArea?: {layerId:string;featureId:string} | null;
  preserveViewOnUpdate?: boolean;
  tooltip?:import('./tooltip.js').NativeTooltipOptions;
  navigation?: import('./navigation.js').NativeNavigation;
  /** Expand a cluster when the user activates it (default true). */
  clusterZoom?: boolean;
  /** Center and zoom one step on an activated individual point (default false). */
  pointZoom?: boolean;
  interaction?: MapInteractionOptions;
  itemAppearance?:NativeItemAppearance;
  /** Default auto gives one-finger scrolling to the page at 1×. */
  touchInteraction?: 'map' | 'page' | 'auto';
  raster?:LocalRaster;
  insets?:readonly MapInsetOptions[];
  layerOrder?:readonly MapLayerOrderEntry[];
  paint?:MapPaint;
  /** Optional first-layer surface. Other layers and original feature hits stay vector. */
  surface?: NativeSurface;
  projection?: NativeProjection;
  globeCenter?: Position;
  /** Initial clockwise geographic roll in degrees. Reset restores this angle. */
  roll?: number;
  globeMotion?: import('./globe-motion.js').GlobeMotion;
  sectors?: readonly GlobeSector[];
  activeSector?: string;
  trackRegions?: boolean;
  /** Geographic orientation is independent of gesture roll. */
  centralMeridian?: number;
  parallels?: readonly [number, number];
  latitudeLimit?: number;
  /** Project this independent extent with the map, e.g. an overlay's source. */
  viewGeometry?: PreparedMap;
  /** Use plain native text for tooltip and accessible key text. */
  formatRegion?: (id:string, name:string, value:number|null) => string;
  formatTooltip?: (item:NativeMapSelection) => string;
  /** Fly to the selected geometry before opening the child. */
  animateDrilldown?: boolean;
  /** Compact overview linked to the projected viewport. */
  overview?: boolean;
  /** Opt in to navigating the main camera from the overview. Defaults to informational only. */
  overviewInteraction?: boolean;
  pointLayers?: readonly PreparedPointLayer[];
  routeLayers?: readonly PreparedRouteLayer[];
  tileLayers?: readonly PreparedTileLayer[];
  areaLayers?: readonly PreparedAreaLayer[];
  /** A single Core axis covering the base and all area layers. */
  sharedScale?: ColorScale;
  maxZoom?: number;
  title: string;
  map: PreparedMap;
  data: readonly MapDatum[];
  names?: Readonly<Record<string, string>>;
  scale?: ColorScale;
  children?: ReadonlyMap<string, NativeMapData>;
}

export type NativeMapSelection = NativeMapTarget & {
  annotation?:NativeLabelAnnotation|PlannedAnnotation;
  colorValue?: number | null;
  memberIds?: readonly string[];
  name: string;
  value: number | null;
  path: readonly string[];
}

export interface ViewState {
  camera: MapCamera;
  roll: number;
  center?: Position;
  selected?: NativeMapTarget;
  hidden: readonly number[];
  layerMasks?:Readonly<Record<string,readonly number[]>>;
  legendPages:ReadonlyMap<string,number>;
  hiddenLayers?: readonly string[];
}

export function home(data?: NativeMapData): ViewState {
  const limits = data?.zoomLimits;
  const zoom = limits ? Math.max(limits[0], Math.min(1, limits[1])) : 1;
  return {legendPages:new Map(),layerMasks:data?.hiddenColorClasses?.layers,hiddenLayers:data?.hiddenLayers,hidden: data?.hiddenColorClasses?.regions ?? [], camera: {zoom, panX: 0, panY: 0}, roll: data?.map.coordinateSpace==='geographic'&&!data.raster ? data.roll??0 : 0};
}

export function layout(data: NativeMapData, width: number, height: number, roll: number, hidden: readonly number[] = data.hiddenColorClasses?.regions ?? []) {
  const result = planMap(data.map, {
    viewBounds: data.viewBounds, regionVisibility: data.regionVisibility, colors: data.colors,
    hiddenLayers: data.hiddenLayers,
    rasterLayers:data.raster?[data.raster.layer]:undefined,insets:data.insets,layerOrder:data.layerOrder,
    tileLayers: data.tileLayers, viewGeometry: data.viewGeometry, areaLayers: data.areaLayers,
    colorAxes: data.colorAxes ?? (data.sharedScale ? [{
      id: 'shared', regions: true, layers: data.areaLayers?.map(l => l.id) ?? [], scale: data.sharedScale,
    }] : undefined),
    markers:data.markers, routeLayers: data.routeLayers, pointLayers: data.pointLayers, hiddenColorClasses: {...data.hiddenColorClasses, regions: hidden},
    width, height, padding: data.padding ?? (data.projection==='orthographic' && data.sectors?.length
      ? Math.min(width,height)*0.28 : 14), zoomLimits: data.zoomLimits ?? [1, data.maxZoom ?? 12],
    projection: data.map.coordinateSpace === 'planar' ? 'planar'
      : data.projection==='orthographic'
        ? {name:'orthographic',rotation:[...(data.globeCenter ?? [0,0] as const),roll] as [number,number,number]}
      // Pole-touching periodic cells cannot be tilted in Core's cylindrical projections.
      : data.surface && 'wrapLongitude' in data.surface && data.surface.wrapLongitude
        ? {name:data.projection ?? 'equirectangular',centralMeridian:((roll+540)%360+360)%360-180}
        : {name: data.projection ?? 'equirectangular', rotation: [0, 0, roll],
           centralMeridian: data.centralMeridian, parallels: data.parallels, latitudeLimit: data.latitudeLimit},
    regionNames: data.names, data: [...data.data],
    colorScale: data.scale ?? (data.data.length ? undefined : {missingColor:'#94b6c4'}),
  });
  return result;
}

export function viewport(base: MapResult<MapFrame>, camera: MapCamera) {
  return base.status === 'ok' ? withMapCamera(base.value, camera) : base;
}

export function zoom(frame: MapFrame, factor: number, anchor?: XY) {
  const camera = zoomCamera(frame, factor, anchor);
  // At the home scale a one-finger drag belongs to the page. Never strand a panned map there.
  return camera.zoom <= 1 ? {...camera, panX: 0, panY: 0} : camera;
}

export function regionAt(frame: MapFrame, point: XY) {
  if(!insideViewport(frame,point))return;
  return hitTestMap(frame, point.x, point.y)?.id;
}

export function allows(options: MapInteractionOptions | undefined, target: Pick<NativeMapTarget,'kind'> & {layerId?: string;id?:string}, capability: keyof MapInteractionRule) {
  const local = target.kind === 'region' ? options?.regions : target.kind==='marker' ? options?.markers :
    target.kind==='annotation' ? options?.annotations :
    options?.layers && target.layerId !== undefined && Object.hasOwn(options.layers, target.layerId)
      ? options.layers[target.layerId] : undefined;
  const item=target.id!==undefined&&local?.items&&Object.hasOwn(local.items,target.id)
    ?local.items[target.id]:undefined;
  return item?.tracking!==false&&item?.[capability]!==false&&
    options?.tracking !== false && local?.tracking !== false &&
    options?.[capability] !== false && local?.[capability] !== false;
}

export interface NativeLabelAnnotation extends XY {
  readonly kind:'label';
  readonly id:string;
  readonly text:string;
  readonly target:Readonly<import('./studio.js').MapCaption['target']>;
  readonly width:number;
  readonly height:number;
  readonly rotation:number;
}

type CaptionOptions=Pick<NativeMapData,'annotationLayers'|'layerOrder'|'captions'|'labels'|'showLabels'>;

/** Only Core placements which survived collision resolution can be activated. */
export function annotations(frame:MapFrame,options?:CaptionOptions):NativeLabelAnnotation[] {
  if(options?.showLabels===false||!options?.captions?.some(c=>c.interactive))return [];
  const sources=new Map(options.captions.map(c=>[c.id,c]));
  const labels=options.layerOrder
    ? frame.stack.flatMap(({target:t})=>t.kind==='labels'||t.kind==='markers'?labelsFor(frame,options,t.kind):[])
    : labelsFor(frame,options);
  return labels.flatMap(({id,x,y,width,rich,rotation})=>{
    const row=sources.get(id);
    return row?.interactive?[Object.freeze({kind:'label' as const,id,text:row.text,x,y,width,height:rich?.height??16,
      rotation:rotation??0,target:Object.freeze({...row.target})})]:[];
  });
}

function containsLabel(point:XY,label:XY & {rotation?:number;width:number},height:number) {
  const dx=point.x-label.x,dy=point.y-label.y,angle=(label.rotation??0)*Math.PI/180;
  return Math.abs(dx*Math.cos(angle)+dy*Math.sin(angle))<=label.width/2 &&
    Math.abs(dy*Math.cos(angle)-dx*Math.sin(angle))<=height/2;
}

export function targetAt(frame: MapFrame, point: XY, surface?:{id:string;sample:(pos:Position)=>number|undefined},
    options?:CaptionOptions & Pick<NativeMapData,'sectors'|'trackRegions'|'interaction'>,
    capability:'hover'|'selection'='selection'): NativeMapTarget | undefined {
  if(!insideViewport(frame,point))return;
  const inset=mapInsetAt(frame,point.x,point.y);
  if(options?.annotationLayers?.length) {
    const local=inset?insetPoint(inset,{x:point.x-inset.bounds.left,y:point.y-inset.bounds.top}):point;
    const items=shapes(frame,options.annotationLayers);
    for(let i=items.length-1;i>=0;i--){
      const item=items[i];
      if(item.viewId!==(inset?.id??'main'))continue;
      const target={kind:'annotation' as const,id:item.id,layerId:item.layerId,viewId:item.viewId};
      if(allows(options.interaction,target,capability)&&containsShape(frame,item,local))return target;
    }
  }
  if(inset) {
    const target=targetAt(inset.frame,insetPoint(inset,{x:point.x-inset.bounds.left,y:point.y-inset.bounds.top}),
      undefined,{interaction:options?.interaction,trackRegions:options?.trackRegions},capability);
    return target && {...target,viewId:inset.id};
  }
  const interaction = options?.interaction;
  const regions = options?.trackRegions !== false && allows(interaction, {kind:'region'}, capability);
  if (interaction?.tracking === false || interaction?.[capability] === false) return;
  const sector=options?.sectors && sectorAt(frame,point,options.sectors);
  const enabled=(id:string)=>allows(interaction,{kind:'region',id},capability);
  if(regions && sector!==undefined && enabled(sector)) return {kind:'region',id:sector};
  if(!options?.layerOrder) {
    for(const label of annotations(frame,options).reverse()){
      const target={kind:'annotation' as const,id:label.id};
      if(containsLabel(point,label,label.height)&&allows(interaction,target,capability))return target;
    }
  }
  if(frame.markers.length || options?.layerOrder || interaction?.layers) {
    for(const entry of [...frame.stack].reverse()){
      const t=entry.target;
      if ('layerId' in t && t.kind!=='raster' && !allows(interaction,{kind:t.kind,layerId:t.layerId},capability)) continue;
      if((t.kind==='labels'||t.kind==='markers') && options?.captions?.length && options.showLabels!==false && (options.layerOrder||interaction?.layers)) {
        for(const label of labelsFor(frame,options,t.kind).reverse()){
          if(!containsLabel(point,label,label.rich?.height??16))continue;
          const row=options.captions.find(c=>c.id===label.id);
          if(row?.interactive){
            const target={kind:'annotation' as const,id:row.id};
            if(options.layerOrder&&allows(interaction,target,capability))return target;
            continue;
          }
          if(row && (row.target.kind!=='region'||regions) && allows(interaction,row.target,capability))return row.target;
        }
      }
      if(t.kind==='markers' && frame.markers.length) {
        const query=queryMapItems(frame,point.x,point.y,{kinds:['marker'],tolerance:0});
        const hit=query.status==='ok' && query.value.items[0];
        if(hit && allows(interaction,{kind:'marker',id:hit.id},capability))return {kind:'marker',id:hit.id};
      }
      if(t.kind==='source' && regions){
        const id=regionAt(frame,point);
        if(id!==undefined&&enabled(id))return {kind:'region',id};
      }
      if(t.kind==='point'||t.kind==='route'){
        const hit=t.kind==='point'?hitTestPoint(frame,point.x,point.y,0,t.layerId):hitTestRoute(frame,point.x,point.y,0,t.layerId);
        if(hit&&allows(interaction,{kind:t.kind,layerId:t.layerId,id:hit.id},capability))return {kind:t.kind,id:hit.id,layerId:t.layerId};
      }
      if(t.kind==='area'){
        const hit=hitTestArea(frame,point.x,point.y,t.layerId,0);
        if(hit&&allows(interaction,{kind:'area',layerId:t.layerId,id:hit.feature.id},capability)){
          const pos = surface?.id===t.layerId && pixelToSourceCoordinate(frame,point.x,point.y);
          const surfaceValue = pos && surface ? surface.sample(pos) : undefined;
          return {kind:'area',id:hit.feature.id,layerId:t.layerId,...(surfaceValue===undefined?{}:{surfaceValue})};
        }
      }
      if(t.kind==='tile'){
        const hit=hitTestTile(frame,point.x,point.y,t.layerId);
        if(hit?.layerId===t.layerId&&allows(interaction,{kind:'tile',layerId:t.layerId,id:hit.id},capability))return {kind:'tile',id:hit.id,layerId:t.layerId};
      }
    }
    return;
  }
  const marker = hitTestPoint(frame, point.x, point.y, 0);
  if (marker) return {kind: 'point', id: marker.id, layerId: marker.layerId};
  const route = hitTestRoute(frame, point.x, point.y, 0);
  if (route) return {kind: 'route', layerId: route.layerId, id: route.id};
  const area = hitTestArea(frame, point.x, point.y, undefined, 0);
  if (area) {
    const pos=surface?.id===area.layerId && pixelToSourceCoordinate(frame,point.x,point.y);
    const surfaceValue=pos && surface ? surface.sample(pos) : undefined;
    return {kind:'area',layerId:area.layerId,id:area.feature.id,...(surfaceValue===undefined?{}:{surfaceValue})};
  }
  const tile=hitTestTile(frame,point.x,point.y);
  if (tile) return {kind:'tile',layerId:tile.layerId,id:tile.id};
  if(!regions) return undefined;
  const id = regionAt(frame, point);
  return id===undefined||!enabled(id)?undefined:{kind:'region',id};
}

export function describe(frame: MapFrame, target: NativeMapTarget, path: readonly string[],options?:CaptionOptions): NativeMapSelection | undefined {
  const item=describeItem(frame,target,path,options);
  if(!item)return;
  // Never freeze caller-owned targets, Core records or the live drill stack.
  // All listeners, including Angular outputs, share this snapshot.
  item.path=Object.freeze([...path]);
  if(item.memberIds)item.memberIds=Object.freeze([...item.memberIds]);
  if(item.annotation)item.annotation=Object.freeze({...item.annotation});
  return Object.freeze(item);
}

function describeItem(frame: MapFrame, target: NativeMapTarget, path: readonly string[],options?:CaptionOptions): NativeMapSelection | undefined {
  if(target.kind==='annotation') {
    if(target.layerId!==undefined) {
      const annotation=shapes(frame,options?.annotationLayers).find(a=>a.source.interactive&&
        a.id===target.id&&a.layerId===target.layerId&&(!target.viewId||target.viewId===a.viewId));
      return annotation && {...target,viewId:annotation.viewId,annotation,name:annotation.name,value:null,path};
    }
    if(target.viewId && target.viewId!=='main')return;
    const annotation=annotations(frame,options).find(a=>a.id===target.id);
    return annotation && {...target,annotation,name:annotation.text,value:null,path};
  }
  if(target.viewId && target.viewId!=='main'){
    const view=getMapView(frame,target.viewId);
    if(!view||target.kind==='tile')return;
    frame=view;
  }
  if (target.kind==='marker') {
    const marker=frame.markers.find(m=>m.id===target.id);
    return marker && {...target,name:marker.name,value:marker.value??null,path};
  }
  if (target.kind==='tile') {
    const tile=getTilePoint(frame,target.layerId,target.id);
    return tile?.interactive ? {...target,name:tile.name,value:tile.value,path} : undefined;
  }
  if (target.kind === 'area') {
    const feature = getAreaFeature(frame, target.layerId, target.id)?.feature;
    return feature && {...target, name: feature.name, value: feature.value, path};
  }
  if (target.kind === 'route') {
    const r = getMapRoute(frame, target.layerId, target.id);
    return r && {...target, name: r.name, value: r.value, colorValue: r.colorValue, path};
  }
  if (target.kind === 'point') {
    const p = getMapPoint(frame, target.layerId, target.id);
    return p && {...target, name: p.name, value: p.value, colorValue: p.colorValue, memberIds: p.count > 1 ? p.memberIds : undefined, path};
  }
  const r = getMapFeature(frame, target.id,target.viewId==='main'?'main':undefined);
  if (!r || r.classHidden || !r.bounds) return undefined;
  return {...target, name: r.name, value: r.value, path};
}

export function resolveReference(frame:MapFrame,reference:NativeItemReference,path:readonly string[],options?:CaptionOptions) {
  if(!reference || typeof reference.id!=='string')return;
  const {id,kind}=reference;
  const views=reference.viewId===undefined?['main',...frame.insets.map(i=>i.id)]:[reference.viewId];
  for(const viewId of views) {
    const view=getMapView(frame,viewId);
    if(!view)continue;
    if(kind==='marker'||kind==='annotation'||kind==='region') {
      if(kind==='marker'&&!view.markers.some(m=>m.id===id&&m.x>=0&&m.x<=view.width&&m.y>=0&&m.y<=view.height))continue;
      const item=describe(frame,reference.kind==='annotation'?{...reference,viewId}:{kind,id,viewId},path,options);
      if(item)return item;
      continue;
    }
    const layerId=reference.layerId;
    if(kind==='point'||kind==='cluster'||kind==='bubble') {
      const point=getMapPoint(view,layerId,id);
      const type=point && point.count>1?'cluster':view.pointLayers.find(l=>l.id===layerId)?.type;
      if(point && point.radius>0 && type===kind)return describe(frame,{kind:'point',id,layerId,viewId},path);
    } else if(kind==='route'){
      const route=getMapRoute(view,layerId,id);
      if(route && (route.lines.length||route.curves.length))return describe(frame,{kind,id,layerId,viewId},path);
    } else if(kind==='area'){
      if(getAreaFeature(view,layerId,id)?.feature.bounds)return describe(frame,{kind,id,layerId,viewId},path);
    } else if(kind==='tile'&&viewId==='main')return describe(frame,{kind,id,layerId,viewId},path);
  }
  return;
}

/** Center an individual rendered point at the next bounded camera step. */
export function pointCamera(frame:MapFrame,layerId:string,id:string,factor:number) {
  const point=getMapPoint(frame,layerId,id);
  const maxZoom=Math.min(frame.cameraLimits[1],frame.camera.zoom*factor);
  if(!point||point.count!==1||point.radius<=0||maxZoom<=frame.camera.zoom+1e-6)return;
  // Planned pixels also cover projected points and region-relative placements.
  const fitted=fitMapBounds(frame,{left:point.x,right:point.x,top:point.y,bottom:point.y},
    {space:'pixels',padding:0,maxZoom});
  return fitted.status==='ok'?fitted.value:undefined;
}

export function clusterCamera(frame: MapFrame, layerId: string, id: string) {
  const bounds = getClusterBounds(frame, layerId, id);
  if (!bounds) return undefined;
  const fitted = fitMapBounds(frame, bounds, {space: 'pixels', padding: 28});
  return fitted.status === 'ok' ? fitted.value : undefined;
}

export function legend(data: NativeMapData) {
  const rows = data.sharedScale ? [...data.data, ...(data.areaLayers ?? []).flatMap(l => l.values)] : data.data;
  const values = rows.flatMap(d => d.value === null ? [] : [d.value]);
  const scale = data.sharedScale ?? data.scale;
  if (!scale && !values.length) return undefined;
  const result = describeColorScale(scale, values, {tickCount: 4});
  return result.status === 'ok' ? result.value : undefined;
}

function svg(frame: MapFrame, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.width} ${frame.height}">${content}</svg>`;
}

function markerPath(point: PlannedPoint, active: boolean, images?: MapDecorations['images'],style?:NativeItemPaintStyle) {
  const image = isPreparedPointImage(point.symbol) && isLocalPng(images?.get(point.symbol));
  if (image && !active) return '';
  const d = pointSymbolPath(point.symbol, point.radius, point.rotation);
  const stroke = style?.stroke??(active ? '#f59e0b' : point.stroke);
  const width = style?.strokeWidth??(active ? 3 : point.strokeWidth);
  return `<path transform="translate(${point.x},${point.y})" d="${d}" fill="${image ? 'none' : style?.fill??point.color}" fill-opacity="${style?.fillOpacity??point.opacity}"${style?.opacity===undefined?'':' opacity="'+style.opacity+'"'} stroke="${stroke}" stroke-width="${width}" fill-rule="evenodd"/>`;
}

function foreground(frame: MapFrame, target?: NativeMapTarget, positions?: ReadonlyMap<string,XY>, images?: MapDecorations['images'], surfaceId?:string, only?:MapDrawTarget, showBorders=false,context:PaintContext={}) {
  const parts: string[] = [];
  if (!only && target?.kind === 'region') {
    const region = getMapFeature(frame, target.id);
    const edge = region?.boundaryPath ?? region?.path;
    if (edge) parts.push(`<path d="${edge}" fill="none" stroke="#f59e0b" stroke-width="3"/>`);
  }
  for (const layer of frame.tileLayers) {
    if(only && (only.kind!=='tile'||only.layerId!==layer.id))continue;
    for (const base of layer.points) {
      const tile=getTilePoint(frame,layer.id,base.id);
      if (!tile) continue;
      const active=target?.kind==='tile' && target.layerId===layer.id && target.id===tile.id;
      const style=itemPaint(context,'tile',layer.id,tile.id,target);
      const opacity=style?.opacity===undefined?'':' opacity="'+style.opacity+'"';
      parts.push(`<path d="${tile.path}" fill="${style?.fill??tile.color}" fill-opacity="${style?.fillOpacity??layer.style.opacity}" stroke="${style?.stroke??(active?'#e27a13':layer.style.stroke)}" stroke-width="${style?.strokeWidth??(active?3:layer.style.strokeWidth)}"${opacity}/>`);
    }
  }
  for (const layer of frame.areaLayers) {
    if(only && (only.kind!=='area'||only.layerId!==layer.id))continue;
    const style = layer.style;
    const dash = style.dash.length ? ` stroke-dasharray="${style.dash.join(' ')}"` : '';
    for (const base of layer.features) {
      // Core's collection is in layout space. Its accessor applies the current camera.
      if (layer.id===surfaceId && !showBorders && (target?.kind!=='area' || target.layerId!==layer.id || target.id!==base.id)) continue;
      const area = getAreaFeature(frame, layer.id, base.id)?.feature;
      if (!area?.path || area.classHidden) continue;
      const active = target?.kind === 'area' && target.layerId === layer.id && target.id === area.id;
      if (layer.id!==surfaceId) parts.push(`<path d="${area.path}" fill="${area.color}" fill-rule="evenodd" fill-opacity="${style.opacity}"/>`);
      const edge = area.boundaryPath ?? area.path;
      if (edge) parts.push(`<path d="${edge}" fill="none" stroke="${active ? '#091d38' : style.stroke}" stroke-width="${active ? 2 : style.strokeWidth}"${dash}/>`);
    }
  }
  for (const layer of frame.routeLayers) {
    if(only && (only.kind!=='route'||only.layerId!==layer.id))continue;
    for (const route of layer.routes) {
      parts.push(routeSvg(route, target?.kind === 'route' && target.layerId === layer.id && target.id === route.id,
        itemPaint(context,'route',layer.id,route.id,target)));
    }
  }
  if(frame.markers.length && (!only || only.kind==='markers')) {
    const d=pointSymbolPath('circle',7,0);
    for(const marker of frame.markers) {
      const active=target?.kind==='marker' && target.id===marker.id;
      parts.push(`<path transform="translate(${marker.x},${marker.y})" d="${d}" fill="#164567" stroke="${active?'#f59e0b':'#ffffff'}" stroke-width="${active?3:1.5}"/>`);
    }
  }
  for (const layer of frame.pointLayers) {
    if(only && (only.kind!=='point'||only.layerId!==layer.id))continue;
    for (const point of layer.points) {
      const anchor = point.clusterAnchor;
      if (anchor && (point.clusterOffset?.x || point.clusterOffset?.y)) {
        parts.push(`<path d="M${anchor.x},${anchor.y}L${point.x},${point.y}" fill="none" stroke="#516878" stroke-width="1"/>`);
      }
    }
    for (const point of layer.points) {
      const xy=positions?.get(JSON.stringify([layer.id,point.id]));
      parts.push(markerPath(xy?{...point,...xy}:point, target?.kind === 'point' && target.layerId === layer.id && target.id === point.id, images,
        itemPaint(context,point.count>1?'cluster':layer.type,layer.id,point.id,target)));
    }
  }
  return parts.join('');
}

type Presentation=MapDecorations & PaintContext & Pick<NativeMapData,'annotationLayers'|'paint'|'layerOrder'|'raster'|'surface'|'areaLayers'|'sharedScale'>;
// Native Text and Image cannot be children of the native SVG parser. Keep each
// at its Core stack position, sharing these exact placements with SVG export.
function stackParts(frame:MapFrame,target:NativeMapTarget|undefined,options:Presentation,surfaceId?:string,keepSlots=false) {
  const boxes=imageBoxes(frame,options.images);
  const parts=frame.stack.map(({target:t})=>{
    const images=t.kind==='point'?boxes.filter(b=>b.layerId===t.layerId):[];
    const labels=t.kind==='labels'||t.kind==='markers'?labelsFor(frame,options,t.kind):[];
    const content=t.kind==='source'?polygons(frame,false,options)
      :foreground(frame,target,undefined,options.images,surfaceId,t,options.surface?.showSourceBorders,options);
    const key='layerId' in t?t.kind+'-'+t.layerId:t.kind;
    return {key,content,images,labels};
  });
  if(target?.kind==='region'){
    const r=getMapFeature(frame,target.id);
    if(r?.path)parts.push({key:'active-region',images:[],labels:[],
      content:`<path d="${r.path}" fill="none" stroke="#f59e0b" stroke-width="3"/>`});
  }
  return parts.filter(p=>keepSlots||p.key===`area-${surfaceId}`||p.content||p.images.length||p.labels.length);
}
export function orderedLayers(frame:MapFrame,target:NativeMapTarget|undefined,options:Presentation){
  const raster=surfaceImage(frame,options);
  const parts=stackParts(frame,options.highlights?undefined:target,options,raster?.id);
  const top=highlightSvg(frame,options.highlights)+chartSvg(frame,options.charts);
  if(top)parts.push({key:'emphasis',images:[],labels:[],content:top});
  return parts.map(({key,content,images,labels})=>({key,images,labels,surface:raster&&key===`area-${raster.id}`?raster:undefined,texture:key==='source'?textureImage(frame,options.paint):undefined,svg:content?svg(frame,content):''}));
}
function ordered(frame:MapFrame,target:NativeMapTarget|undefined,options:Presentation,includeText=false,textureMarkup='',surfaceId?:string,image='',extensions?:ViewFragments) {
  return stackParts(frame,options.highlights?undefined:target,options,surfaceId,extensions?.targeted).map(p=>{
    if(p.key.startsWith('raster-'))return ''; // The raster is painted under the stack.
    const content=(surfaceId && p.key==='area-'+surfaceId?image:'')+p.content+(p.key==='source'?textureMarkup:'')+
      (includeText?decorationMarkup(p.images,p.labels):'');
    return extensions?extensions.wrap(p.key,content):content;
  }).join('');
}

export function renderOverlay(frame: MapFrame, target?: NativeMapTarget, positions?: ReadonlyMap<string,XY>, images?: MapDecorations['images'], surfaceId?:string, options:Presentation={}) {
  const content = (options.layerOrder?ordered(frame,target,options,false,'',surfaceId):foreground(frame, options.highlights?undefined:target, positions, images, surfaceId,undefined,options.surface?.showSourceBorders,options))+highlightSvg(frame,options.highlights)+chartSvg(frame,options.charts);
  return content ? svg(frame, content) : '';
}

// Only Core-generated geometry and hex paints enter SVG. Labels stay in native Text.
function polygons(frame: MapFrame, baseOnly = false,options?:Presentation) {
  const paths: string[] = [];
  // A full-resolution globe can have hundreds of native path views. Adjacent
  // disjoint polygons with identical paint share one path. Flush at any overlap
  // (including the stroke and miter margin) so even-odd holes and draw order
  // cannot change. Keep the original Core paths, including every vertex.
  const strokeWidth=frame.baseFeatures.length>40 ? 0.4 : 1.5;
  const stroke='stroke="'+paint(options?.paint?.border,'#ffffff')+'" stroke-width="'+strokeWidth+'"';
  const batch=baseOnly && frame.projection==='orthographic';
  const pending:string[]=[], boxes:NonNullable<MapFrame['baseFeatures'][number]['bounds']>[]=[];
  const gap=strokeWidth*4+2;
  let color='';
  const flush=()=>{
    if (!pending.length) return;
    paths.push(`<path fill-rule="evenodd" d="${pending.join(' ')}" fill="${color}" ${stroke}/>`);
    pending.length=boxes.length=0;
  };
  for (const base of visibleMapFeatures(frame)) {
    const region = baseOnly ? base : getMapFeature(frame, base.id);
    if (!region || !region.path || region.classHidden) continue;
    const fill = /^#[0-9a-f]{6}$/i.test(region.color) ? region.color : '#b4c5d2';

    const outline = region.boundaryPath ?? region.path;
    // A single SVG path can paint fill and stroke unless Core clipped a
    // virtual edge (horizon or date line). Never stroke a synthetic seam.
    if (batch && !options?.raster && outline===region.path && region.bounds) {
      const b=region.bounds;
      if (color!==fill || boxes.length>=32 || boxes.some(a=>
        b.left<=a.right+gap && b.right>=a.left-gap && b.top<=a.bottom+gap && b.bottom>=a.top-gap)) flush();
      color=fill;
      pending.push(region.path);
      boxes.push(b);
      continue;
    }
    flush();
    if (!options?.raster && outline === region.path) {
      paths.push(`<path fill-rule="evenodd" d="${region.path}" fill="${fill}" ${stroke}/>`);
    } else {
      if (!options?.raster) paths.push(`<path fill-rule="evenodd" d="${region.path}" fill="${fill}"/>`);
      if (outline) paths.push(`<path d="${outline}" fill="none" ${stroke}/>`);
    }
  }
  flush();
  if(typeof options?.paint?.texture==='string'){
    const step=Math.max(9,Math.ceil(Math.max(frame.width,frame.height)/85));
    const marks:string[]=[];
    for(let y=step/2;y<frame.height;y+=step)for(let x=step/2;x<frame.width;x+=step){
      if(hitTestMap(frame,x,y))marks.push('M'+x+' '+y+(options.paint.texture==='dots'?'h.2':'l3 -3'));
    }
    if(marks.length)paths.push(`<path d="${marks.join('')}" stroke="${paint(options.paint.border,'#ffffff')}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`);
  }
  return paths.join('');
}

// At the globe's home scale every change of center already redraws the entire
// base. These layers share pixel coordinates and can use one native bitmap.
export function renderGlobe(frame:MapFrame,options:Presentation & Pick<NativeMapData,'sectors'|'activeSector'>,
    target?:NativeMapTarget,positions?:ReadonlyMap<string,XY>) {
  return svg(frame,globeSvg(frame,options.sectors,options.activeSector)+polygons(frame,true,options)+
    foreground(frame,options.highlights?undefined:target,positions,options.images,undefined,undefined,false,options)+
    highlightSvg(frame,options.highlights)+chartSvg(frame,options.charts));
}

// Draw the base once. The native host applies Core's viewTransform without reparsing every polygon.
export function renderBase(frame: MapFrame, options?:Presentation & Pick<NativeMapData,'sectors'|'activeSector'>) {
  if(options?.layerOrder)return svg(frame,'');
  return svg(frame, globeSvg(frame,options?.sectors,options?.activeSector)+polygons(frame, true,options));
}

export function renderMapSvg(frame: MapFrame, selected?: string | NativeMapTarget, options: Presentation & Pick<NativeMapData,'surface'|'areaLayers'|'sharedScale'|'sectors'|'activeSector'> = {}, extensions?:ExportFragments): string {
  const target = typeof selected === 'string' ? {kind: 'region' as const, id: selected} : selected;
  const tiles=rasterSvg(frame,options.raster);
  if(options.raster?.remote&&!tiles)return '';
  const texture=textureImage(frame,options.paint);
  const textureMarkup=texture?`<image href="${texture.uri}" x="0" y="0" width="${frame.width}" height="${frame.height}" opacity="${texture.opacity}" preserveAspectRatio="none"/>`:'';
  const credit=options.raster?.layer.source.attribution;
  const metadata=credit?'<desc>'+credit.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</desc>':'';
  const raster=surfaceImage(frame,options);
  const image=raster ? `<image href="${raster.uri}" width="${frame.width}" height="${frame.height}" opacity="${raster.opacity}" preserveAspectRatio="none"/>` : '';
  const background=options.paint?`<path d="M0 0H${frame.width}V${frame.height}H0Z" fill="${paint(options.paint.background,'#e6f4f7')}"/>`:'';
  const main=extensions?.byView.get('main');
  const backdrop=main && options.raster?main.wrap('raster-'+options.raster.layer.id,tiles):tiles;
  const stack=!!options.layerOrder || main?.targeted;
  const content=stack?ordered(frame,target,options,true,textureMarkup,raster?.id,image,main):polygons(frame,false,options)+textureMarkup+image+
    foreground(frame,options.highlights?undefined:target,undefined,options.images,raster?.id,undefined,options.surface?.showSourceBorders,options);
  const notes=shapes(frame,options.annotationLayers);
  const markup=(id:string)=>notes.filter(item=>item.viewId===id).map(item=>shapeSvg(item,true)).join('');
  const insets=frame.insets.map((i,index)=>{
    const view=extensions?.byView.get(i.id);
    const style={itemAppearance:options.itemAppearance,paintView:i.id};
    const body=view?.targeted?ordered(i.frame,target,style,true,'',undefined,'',view):
      polygons(i.frame)+foreground(i.frame,target,undefined,undefined,undefined,undefined,false,style);
    const size=insetSize(i);
    const layers=body+(view?.geometry.join('')??'')+(view?.screen.join('')??'')+(view?.foreground.join('')??'');
    return '<svg x="'+i.bounds.left+'" y="'+i.bounds.top+'" width="'+size.width+'" height="'+size.height+
      '" viewBox="0 0 '+i.frame.width+' '+i.frame.height+'" overflow="hidden">'+clipInset(i,layers+markup(i.id),index)+'</svg>';
  }).join('');
  return svg(frame,metadata+background+backdrop+globeSvg(frame,options.sectors,options.activeSector)+content+
    (main?.geometry.join('')??'')+highlightSvg(frame,options.highlights)+chartSvg(frame,options.charts)+
    (stack?'':decorationSvg(frame,options))+(main?.screen.join('')??'')+(options.showLabels===false?'':clusterSvg(frame))+
    (main?.foreground.join('')??'')+markup('main')+insets+(extensions?.overlay.join('')??''));
}

export function insetSvg(i:MapFrame['insets'][number],target?:NativeMapTarget,context:PaintContext={},notes='') {
  const overlay=foreground(i.frame,target,undefined,undefined,undefined,undefined,false,{...context,paintView:i.id});
  return svg(i.frame,clipInset(i,polygons(i.frame)+overlay+notes,0));
}
