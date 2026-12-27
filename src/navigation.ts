import {fitFeatureCamera,hitTestMap,zoomCamera,type MapCamera,type MapFrame,type XY} from '@neural-maps/core';

export interface NativeNavigation {
  doubleClick?: 'feature' | 'zoom' | false;
  panBounds?: 'map' | 'none';
  zoomFactor?: number;
  /** Mirror absolute zoom between uncontrolled views, retaining each center. */
  syncInsetZoom?: boolean;
  transitionDuration?: number;
  maxClusterZoomFactor?: number;
  drag?: 'pan' | 'rotate-globe';
  labels?: Partial<Record<'zoomIn'|'zoomOut'|'reset',string>>;
}

export function zoomFactor(options?:NativeNavigation) {
  const n=options?.zoomFactor;
  return n!==undefined && n>=1.01 && n<=8 ? n : 2;
}

type Extent={left:number;right:number;top:number;bottom:number};
const extents=new WeakMap<MapFrame['layout'],Extent>();

// Clamp the visible extent, not the unprojected geographic bounds. Layouts
// survive camera changes, so each drag only scans the regions once.
export function constrainPan(frame:MapFrame,camera:MapCamera,options?:NativeNavigation) {
  if(options?.panBounds==='none'||frame.projection==='orthographic'||frame.rasterLayers.length)return camera;
  let extent=extents.get(frame.layout);
  if(!extent){
    extent={left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
    for(const {bounds:b} of frame.layout.features)if(b){
      extent.left=Math.min(b.left,extent.left);
      extent.right=Math.max(b.right,extent.right);
      extent.top=Math.min(b.top,extent.top);
      extent.bottom=Math.max(b.bottom,extent.bottom);
    }
    extents.set(frame.layout,extent);
  }
  if(!Number.isFinite(extent.left))return camera;
  const axis=(value:number,length:number,min:number,max:number)=>{
    const start=(length/2-min)*camera.zoom-length/2;
    const end=(length/2-max)*camera.zoom+length/2;
    const gutter=Math.min(length*.14,64,(max-min)*camera.zoom/4);
    return Math.max(Math.min(start,end)-gutter,Math.min(value,Math.max(start,end)+gutter));
  };
  return {zoom:camera.zoom,panX:axis(camera.panX,frame.width,extent.left,extent.right),
    panY:axis(camera.panY,frame.height,extent.top,extent.bottom)};
}

export function doubleTapView(frame:MapFrame,anchor:XY,options?:NativeNavigation,selectable=true):
    {camera:MapCamera;region?:string}|undefined {
  if(options?.doubleClick===false || ![anchor.x,anchor.y].every(Number.isFinite))return;
  if(selectable && options?.doubleClick!=='zoom'){
    const region=hitTestMap(frame,anchor.x,anchor.y);
    const camera=region && fitFeatureCamera(frame,region.id);
    if(region && camera && camera.zoom>frame.camera.zoom+1e-6)return {camera,region:region.id};
  }
  return {camera:constrainPan(frame,zoomCamera(frame,zoomFactor(options),anchor),options)};
}

export function limitClusterZoom(frame:MapFrame,fit:MapCamera,limit?:number) {
  if(!limit || limit<1.01 || fit.zoom<=frame.camera.zoom*limit)return fit;
  const zoom=frame.camera.zoom*limit;
  return {zoom,panX:fit.panX*zoom/fit.zoom,panY:fit.panY*zoom/fit.zoom};
}
