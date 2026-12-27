import type {RasterAccess} from './remote.js';
import {hitTestMap,withInsetCamera,type MapFrame,type RasterTile,type PreparedRasterLayer,type MapResult} from '@neural-maps/core';
import {isLocalPng} from './decorations.js';
import {png,pngBytes} from './surface.js';

export interface LocalRaster {
  layer:PreparedRasterLayer;
  resolve:(tile:RasterTile)=>string|undefined;
  grid?:boolean;
  remote?:RasterAccess;
}
export interface ImageTexture {
  width:number;
  height:number;
  /** Decoded RGBA bytes, in row order. */
  rgba:Uint8Array|Uint8ClampedArray;
  regionIds?:readonly string[];
  opacity?:number;
}
export interface MapPaint {
  background:string;
  border:string;
  texture?:'dots'|'hatch'|ImageTexture;
}

export function paint(value:string|undefined,fallback:string) {
  return value && /^#[a-f0-9]{6}$/i.test(value)?value:fallback;
}

/** Clip a repeated RGBA swatch to Core hits, including holes and detached islands. */
export function textureImage(frame:MapFrame,style?:MapPaint){
  const tile=style?.texture;
  if(!tile||typeof tile==='string')return;
  const {width:w,height:h,rgba,opacity=.75}=tile;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>128||h>128||rgba.length!==w*h*4||
    !Number.isFinite(opacity)||opacity<=0||opacity>1)return;
  const ids=tile.regionIds?new Set(tile.regionIds):undefined;
  const scale=Math.min(1,256/Math.max(frame.width,frame.height));
  const width=Math.max(1,Math.round(frame.width*scale)),height=Math.max(1,Math.round(frame.height*scale));
  const raw=new Uint8ClampedArray(height*(width*4+1));
  let painted=false;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const source=4*((y%h)*w+x%w);
    if(!rgba[source+3])continue;
    const region=hitTestMap(frame,(x+.5)*frame.width/width,(y+.5)*frame.height/height);
    if(!region||region.classHidden||ids&&!ids.has(region.id))continue;
    const offset=y*(width*4+1)+1+x*4;
    raw.set(rgba.subarray(source,source+4),offset);
    painted=true;
  }
  return painted?{uri:png(width,height,raw),opacity}:undefined;
}

/** Encode small original or licensed procedural XYZ tiles without a file system. */
export function tilePng(size:number,rgba:Uint8Array|Uint8ClampedArray){
  if(!Number.isInteger(size)||size<1||size>256||rgba.length!==size*size*4)throw RangeError('Invalid tile buffer');
  const raw=new Uint8ClampedArray((size*4+1)*size);
  for(let y=0;y<size;y++)raw.set(rgba.subarray(y*size*4,(y+1)*size*4),1+y*(size*4+1));
  return pngBytes(size,size,raw);
}

export function rasterTiles(frame:MapFrame,spec?:LocalRaster){
  if(!spec)return [];
  const layer=frame.rasterLayers.find(l=>l.id===spec.layer.id);
  if(!layer)return [];
  return layer.tiles.flatMap(tile=>{
    const uri=spec.resolve(tile);
    return isLocalPng(uri)?[{...tile,uri:uri!,opacity:layer.opacity,grid:spec.grid}]:[];
  });
}

export function rasterSvg(frame:MapFrame,spec?:LocalRaster){
  const tiles=rasterTiles(frame,spec);
  if(spec?.remote && (!spec.remote.allowExport||tiles.length!==frame.rasterLayers.find(l=>l.id===spec.layer.id)?.tiles.length))return '';
  return tiles.map(t=>{
    const label=t.grid?`<text x="${t.x+4}" y="${t.y+16}" font-size="12">${t.z}/${t.column}/${t.row}</text>`:'';
    return `<image href="${t.uri}" x="${t.x}" y="${t.y}" width="${t.size}" height="${t.size}" opacity="${t.opacity}"/>`+label;
  }).join('');
}

/** Sample a square, unpadded global Mercator frame into a small offline XYZ tile. */
export function worldTile(frame:MapFrame,tile:Pick<RasterTile,'column'|'row'|'z'>,grid=false) {
  const size=64,raw=new Uint8ClampedArray((1+4*size)*size);
  const span=frame.width/2**tile.z;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const index=y*(1+4*size)+1+x*4;
    const land=!grid && hitTestMap(frame,(tile.column+(x+.5)/size)*span,(tile.row+(y+.5)/size)*span);
    const color=grid?(x===0||y===0?0x21646c:(tile.column+tile.row)%2?0xc2e8de:0xd9e8fc)
      :land?0x8dbb94:0x9bd3eb;
    raw[index]=color>>16;raw[index+1]=(color>>8)&255;raw[index+2]=color&255;raw[index+3]=255;
  }
  return png(size,size,raw);
}

export interface InsetCamera {
  id:string;
  zoom:number;
  panX?:number;
  panY?:number;
}
export function insetView(result:MapResult<MapFrame>,inset?:InsetCamera):MapResult<MapFrame> {
  return result.status==='ok'&&inset?
    withInsetCamera(result.value,inset.id,{zoom:inset.zoom,panX:inset.panX??0,panY:inset.panY??0}):result;
}
