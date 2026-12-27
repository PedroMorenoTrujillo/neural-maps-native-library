import {hitTestMap,withInsetCamera,type MapFrame,type RasterTile,type PreparedRasterLayer,type MapResult} from '@neural-maps/core';
import {isLocalPng} from './decorations.js';
import {png} from './surface.js';

export interface LocalRaster {
  layer:PreparedRasterLayer;
  resolve:(tile:RasterTile)=>string|undefined;
  grid?:boolean;
}
export interface MapPaint {
  background:string;
  border:string;
  texture?:'dots'|'hatch';
}

export function paint(value:string|undefined,fallback:string) {
  return value && /^#[a-f0-9]{6}$/i.test(value)?value:fallback;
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
  return rasterTiles(frame,spec).map(t=>{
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
