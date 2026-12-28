import {ownedAnnotationLayer} from './annotations.js';
import {getPreparedPoint, type MapAnchor, type Position} from '@neural-maps/core';
import type {NativeMapData} from './scene.js';
import {paint} from './presentation.js';

export interface AnnotationSources {
  /** Caption IDs, connector route layer IDs and single-ring area layer IDs. */
  captions?:readonly string[];
  routes?:readonly string[];
  areas?:readonly string[];
}

type Row = {text:string; color:string; radius?:number; side?:number; glyph?:string; hidden?:boolean};
const escape=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

/** Self-contained, text-based legend. Long captions determine the document width. */
export function legendSvg(groups:readonly {name:string;rows:readonly Row[]}[]):string {
  const parts:string[]=[];
  let y=10, width=160;
  for (const {name,rows} of groups) {
    if (!rows.length) continue;
    if (name) {
      width=Math.max(width,30+name.length*14);
      parts.push(`<text x="12" y="${y+16}" font-weight="bold">${escape(name)}</text>`);
      y+=26;
    }
    const half=Math.max(9,...rows.map(row=>row.side?row.side/2:row.radius??0));
    for (const row of rows) {
      const color=paint(row.color,'#45647b'), cy=y+half;
      parts.push(row.radius===undefined ?
        `<rect x="12" y="${y}" width="18" height="18" fill="${color}" opacity="${row.hidden ? 0.4 : 1}"/>` :
        row.glyph ? `<g transform="translate(${12+half},${cy})">${row.glyph}</g>` :
        `<circle cx="${12+half}" cy="${cy}" r="${row.radius}" fill="${color}"/>`);
      parts.push(`<text x="${22+2*half}" y="${cy+5}">${escape(row.text)}</text>`);
      width=Math.max(width,42+2*half+row.text.length*14);
      y+=half*2+10;
    }
  }
  return parts.length ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}" font-family="sans-serif" font-size="14" fill="#123249"><rect width="${width}" height="${y}" fill="#ffffff"/>${parts.join('')}</svg>` : '';
}

// Only explicitly designated annotations may leave the map. Do not copy the
// complete feature, hidden properties, credentials or application callbacks.
export function annotationsJson(data:NativeMapData):string {
  const include=data.annotationSources;
  if(data.annotationLayers?.some(layer=>!ownedAnnotationLayer(layer)))throw Error('Use prepareAnnotationLayer or readAnnotationsJson before export.');
  const layers:object[]=[...data.annotationLayers??[]];
  const add=(id:string,name:string,annotations:object[])=>{
    if (annotations.length&&!data.annotationLayers?.some(layer=>layer.id===id)) layers.push({schema:'neural-map-annotations/1',id,name,
      enabled:!data.hiddenLayers?.includes(id),annotations});
  };
  const coord=(coordinate:Position):MapAnchor=>({type:'source-coordinate',coordinate,coordinateSpace:data.map.coordinateSpace});
  const shape=(kind:'label'|'polyline'|'polygon',id:string,name:string,anchors:MapAnchor[])=>({
    kind,id,name,anchors,interactive:true,space:'map',offset:{x:0,y:0},text:'',connector:false,
    fontSize:11,fontFamily:'sans-serif',color:'#123249',padding:0,radius:0,width:0,height:0,
    align:'center',verticalAlign:'middle',
    style:{stroke:'#516878',strokeWidth:1,fill:'none',opacity:1,dash:[] as readonly number[]},
  });
  const labels=[];
  for (const c of data.captions??[]) {
    if (!include?.captions?.includes(c.id)) continue;
    const t=c.target;
    let anchor:MapAnchor;
    if (t.kind==='region') anchor={type:'region',id:t.id};
    else {
      const layer=data.pointLayers?.find(l=>l.id===t.layerId);
      const point=layer && getPreparedPoint(layer,t.id);
      if (!point) continue;
      anchor=coord(point.coordinate);
    }
    const label=shape('label',c.id,c.text,[anchor]);
    labels.push({...label,text:c.text,offset:c.offset??label.offset,style:{...label.style,stroke:'none'}});
  }
  add('native-captions',data.title,labels);
  for(const layer of data.routeLayers??[]) {
    if (!include?.routes?.includes(layer.id)) continue;
    add(layer.id,layer.name,layer.routes.map(route=>{
      const row=shape('polyline',route.id,route.name??route.id,route.coordinates.map(coord));
      return {...row,style:{...row.style,stroke:layer.color,strokeWidth:layer.width,opacity:layer.opacity,dash:layer.dash}};
    }));
  }
  for(const layer of data.areaLayers??[]) {
    if (!include?.areas?.includes(layer.id)) continue;
    add(layer.id,layer.name,layer.map.features.map(feature=>{
      const g=feature.geometry;
      if (g?.type!=='Polygon'||g.coordinates.length!==1) throw Error('Annotations require a simple polygon.');
      const ring=g.coordinates[0];
      const row=shape('polygon',feature.id,feature.name,ring.slice(0,-1).map(coord));
      return {...row,style:{...row.style,...layer.style,fill:layer.colors[feature.id]??'none'}};
    }));
  }
  if(new Set(layers.map(l=>(l as {id:string}).id)).size!==layers.length)
    throw Error('Duplicate annotation layer ID.');
  return JSON.stringify({schema:'neural-map-annotations-export/1',layers},null,2);
}

export type NativePngCapture = (nativeTag:number)=>Promise<string>;
export async function capturePng(capture:NativePngCapture,tag:number|null):Promise<string> {
  if (tag===null || !Number.isSafeInteger(tag) || tag<=0) throw Error('Map view has not been committed.');
  const raw=await capture(tag);
  if (typeof raw!=='string' || raw.length>32*1024*1024) throw Error('Invalid PNG payload size.');
  const png=raw.replace(/[\r\n]/g,'');
  if (!/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(png) || png.length%4!==0)
    throw Error('Expected base64 PNG bytes from the native view.');
  return 'data:image/png;base64,'+png;
}
