import {
  createContourFieldColorSampler, createContourFieldSampler,
  createHeatmapColorSampler, createHeatmapSampler, prepareHeatmapLayerGrid,
  pixelToSourceCoordinate, sourceCoordinateToPixel,
  type MapFrame, type Position, type PreparedAreaLayer, type PreparedContourField,
} from '@neural-maps/core';

import {filterSurface} from './filters.js';

export type NativeSurface = (
  | {layerId:string; method:'nearest'|'bilinear'; wrapLongitude?:boolean}
  | {layerId:string; field:PreparedContourField}) & {
    /** Logical pixels, limited to 8 / 36 respectively. */
    blur?:number; edgeFeather?:number; showSourceBorders?:boolean;
  };

function samplers(layer:PreparedAreaLayer, spec:NativeSurface) {
  if ('field' in spec) {
    if (spec.field.coordinateSpace!==layer.map.coordinateSpace) return;
    const values=createContourFieldSampler(spec.field);
    const colors=createContourFieldColorSampler(spec.field,layer.colorScale);
    if (values.status==='ok' && colors.status==='ok') return {values:values.value,colors:colors.value};
  } else {
    const grid=prepareHeatmapLayerGrid(layer,{wrapLongitude:spec.wrapLongitude,missing:'transparent'});
    if (grid.status!=='ok') return;
    const values=createHeatmapSampler(grid.value,{method:spec.method});
    const colors=createHeatmapColorSampler(grid.value,layer.colorScale);
    if (values.status==='ok' && colors.status==='ok') return {values:values.value,colors:colors.value};
  }
}

// Keep one small, projected texture under the vector selection and route strokes.
// Pan and pinch reuse it inside the native base transform. SVG export samples the current camera.
export function surfaceImage(frame:MapFrame,options:{
  surface?:NativeSurface; areaLayers?:readonly PreparedAreaLayer[]; sharedScale?:unknown;
}) {
  const spec=options.surface, layer=options.areaLayers?.[0];
  if (!spec || !layer || options.sharedScale || frame.areaLayers[0]?.id!==spec.layerId ||
      layer.id!==spec.layerId || !layer.style.opacity) return;
  const pair=samplers(layer,spec);
  if (!pair) return;
  const ratio=Math.min(1,224/Math.max(frame.width,frame.height));
  const w=Math.max(1,Math.round(frame.width*ratio)), h=Math.max(1,Math.round(frame.height*ratio));
  const stride=w*4+1, bytes=new Uint8ClampedArray(stride*h);
  for (let row=0;row<h;row++) {
    const y=(row+.5)*frame.height/h;
    for (let col=0;col<w;col++) {
      const x=(col+.5)*frame.width/w;
      const pos=pixelToSourceCoordinate(frame,x,y);
      if (!pos || !pos.every(Number.isFinite)) continue;
      // An inverse projection can wrap at the date line outside the drawn globe.
      const back=sourceCoordinateToPixel(frame,pos);
      if (Math.abs(back.x-x)>.1 || Math.abs(back.y-y)>.1) continue;
      const v=pair.values.valueAt(pos);
      if (v!==undefined) pair.colors.write(v,bytes,row*stride+1+4*col);
    }
  }
  const radius=(v:number|undefined,max:number)=>Number.isFinite(v)?Math.round(Math.max(0,Math.min(v!,max))*ratio):0;
  filterSurface(bytes,w,h,radius(spec.blur,8),radius(spec.edgeFeather,36));
  return {id:layer.id,opacity:layer.style.opacity,uri:png(w,h,bytes),
    sample:(pos:Position)=>pair.values.valueAt(pos)};
}

// A bounded RGBA PNG, filter 0 and stored DEFLATE blocks. No DOM, Buffer or filesystem in Hermes.
export function png(w:number,h:number,raw:Uint8ClampedArray) {
  return pngDataUri(pngBytes(w,h,raw));
}

export function pngBytes(w:number,h:number,raw:Uint8ClampedArray) {
  const word=(v:number)=>[v>>>24,v>>>16&255,v>>>8&255,v&255];
  const bytes=[137,80,78,71,13,10,26,10];
  function chunk(name:string,body:number[]) {
    bytes.push(...word(body.length));
    const start=bytes.length;
    for (const c of name) bytes.push(c.charCodeAt(0));
    for (const n of body) bytes.push(n);
    let crc=-1;
    for (let i=start;i<bytes.length;i++) {
      crc^=bytes[i];
      for (let b=0;b<8;b++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    bytes.push(...word(~crc));
  }
  chunk('IHDR',[...word(w),...word(h),8,6,0,0,0]);
  const data=[120,1];
  let a=1,b=0;
  for (let i=0;i<raw.length;) {
    const len=Math.min(65535,raw.length-i);
    data.push(i+len===raw.length?1:0,len&255,len>>>8,~len&255,(~len>>>8)&255);
    for (let j=0;j<len;j++) {
      const v=raw[i++];
      data.push(v);
      a=(a+v)%65521;
      b=(b+a)%65521;
    }
  }
  data.push(...word(b*65536+a));
  chunk('IDAT',data);
  chunk('IEND',[]);
  return Uint8Array.from(bytes);
}

export function pngDataUri(bytes:Uint8Array){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let uri='data:image/png;base64,';
  for (let i=0;i<bytes.length;i+=3) {
    const n=bytes[i]<<16 | bytes[i+1]<<8 | bytes[i+2];
    uri+=alphabet[n>>>18]+alphabet[n>>>12&63]+(i+1<bytes.length?alphabet[n>>>6&63]:'=')+
      (i+2<bytes.length?alphabet[n&63]:'=');
  }
  return uri;
}
