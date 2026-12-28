import {mapCaptions,type MapCaption,type RegionChart,type Highlight} from './studio.js';
import {getTilePoint, isPreparedPointImage, layoutLabels, type MapFrame, type PreparedPointImage, type XY} from '@neural-maps/core';

export interface MapDecorations {
  labels?:import('./studio.js').NativeLabelOptions;
  captions?:readonly MapCaption[];
  charts?:readonly RegionChart[];
  highlights?:readonly Highlight[];
  /** Local PNGs only. Resource identity also distinguishes equal names. */
  images?: ReadonlyMap<PreparedPointImage, string>;
  /** Place one upright native label on each visible line. */
  lineLabels?: boolean;
  /** Use short tile IDs as upright captions when they fit. */
  tileLabels?: boolean;
  showLabels?: boolean;
}

export function isLocalPng(uri?:string):uri is string {
  return !!uri && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(uri);
}

export function imageBoxes(frame: MapFrame, images?: MapDecorations['images']) {
  if (!images?.size) return [];
  return frame.pointLayers.flatMap(layer => layer.points.flatMap(point => {
    const s = point.symbol;
    if (!isPreparedPointImage(s)) return [];
    const uri = images.get(s);
    if (!isLocalPng(uri)) return [];
    const width = point.radius*s.width, height = point.radius*s.height;
    const dx = (.5-s.anchor[0])*width, dy = (.5-s.anchor[1])*height;
    const a = point.rotation*Math.PI/180;
    const x = point.x+dx*Math.cos(a)-dy*Math.sin(a);
    const y = point.y+dx*Math.sin(a)+dy*Math.cos(a);
    return [{key:JSON.stringify([layer.id,point.id]),layerId:layer.id,id:point.id,uri,x,y,width,height,
      rotation:point.rotation,opacity:point.opacity}];
  }));
}

// Clip each segment before measuring. Never join the two sides of a date-line cut.
function span(a: XY, b: XY, frame: MapFrame) {
  const dx=b.x-a.x, dy=b.y-a.y;
  let lo=0, hi=1;
  for (const [p,d,max] of [[a.x,dx,frame.width],[a.y,dy,frame.height]]) {
    if (!d) { if (p<0 || p>max) return; continue; }
    const start=-p/d, end=(max-p)/d;
    lo=Math.max(lo,Math.min(start,end));
    hi=Math.min(hi,Math.max(start,end));
  }
  if (hi<=lo || (!dx && !dy)) return;
  return {x:a.x+lo*dx,y:a.y+lo*dy,dx:dx*(hi-lo),dy:dy*(hi-lo),length:Math.hypot(dx,dy)*(hi-lo)};
}

export function lineLabels(frame: MapFrame) {
  const candidates=frame.routeLayers.filter(l=>l.type==='line').flatMap(layer=>layer.routes.flatMap(route=>{
    if (!route.opacity || !route.width || !route.name) return [];
    const parts=route.lines.map(line=>{
      const spans=line.slice(1).flatMap((b,i)=>span(line[i],b,frame)??[]);
      return {spans,length:spans.reduce((sum,s)=>sum+s.length,0)};
    });
    const longest=parts.sort((a,b)=>b.length-a.length)[0];
    if (!longest?.length) return [];
    let remaining=longest.length/2;
    for (const s of longest.spans) {
      if (remaining>s.length) {remaining-=s.length; continue;}
      const anchor={x:s.x+s.dx*remaining/s.length,y:s.y+s.dy*remaining/s.length};
      const rotation=((Math.atan2(s.dy,s.dx)*180/Math.PI+270)%180)-90;
      return [{id:JSON.stringify([layer.id,route.id]),text:route.name,anchor,rotation,
        positions:['center' as const],fontSize:11,lineHeight:16,priority:longest.length}];
    }
    return [];
  }));
  const result=layoutLabels(candidates,{width:frame.width,height:frame.height,padding:3,maxLabels:64});
  return result.status==='ok'?result.value.labels.map(label=>({
    ...label,width:Math.ceil(label.renderedLines![0].width)+6,
  })):[];
}

export function tileLabels(frame:MapFrame) {
  return frame.tileLayers.flatMap(layer=>layer.points.flatMap(p=>{
    const tile=getTilePoint(frame,layer.id,p.id);
    if (!tile || tile.x<0 || tile.y<0 || tile.x>frame.width || tile.y>frame.height) return [];
    const width=tile.id.length*7+4;
    if (width>tile.radius*1.55 || tile.radius<10) return [];
    return [{id:JSON.stringify([layer.id,tile.id]),x:tile.x,y:tile.y,width,text:tile.id,rotation:0}];
  }));
}

type TextPlacement={id:string;text:string;x:number;y:number;width:number;rotation?:number;
  rich?:ReturnType<typeof mapCaptions>[number]['rich']};
export function labelsFor(frame:MapFrame,options:MapDecorations,slot?:'labels'|'markers'):TextPlacement[] {
  const captions=slot?options.captions?.filter(c=>!!c.marker===(slot==='markers')):options.captions;
  const labels=slot!=='markers';
  return [...mapCaptions(frame,captions,options.labels),...(labels&&options.lineLabels?lineLabels(frame):[]),
    ...(labels&&options.tileLabels?tileLabels(frame):[])];
}

export function decorationSvg(frame: MapFrame, options: MapDecorations) {
  return decorationMarkup(imageBoxes(frame,options.images),labelsFor(frame,options));
}

export function decorationMarkup(boxes:ReturnType<typeof imageBoxes>,texts:ReturnType<typeof labelsFor>) {
  const images=boxes.map(i=>
    `<image href="${i.uri}" x="${i.x-i.width/2}" y="${i.y-i.height/2}" width="${i.width}" height="${i.height}" opacity="${i.opacity}" preserveAspectRatio="none" transform="rotate(${i.rotation} ${i.x} ${i.y})"/>`);
  const escape=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const labels=texts.map(l=>{
    if('rich' in l && l.rich){
      const runs=l.rich.runs.map(r=>`<text x="${r.x}" y="${r.y}" dominant-baseline="central" fill="${r.color}" font-size="${r.fontSize}" font-weight="${r.fontWeight}" font-style="${r.fontStyle}">${escape(r.text)}</text>`).join('');
      return `<g transform="rotate(${l.rotation??0} ${l.x} ${l.y})"><rect x="${l.x-l.width/2}" y="${l.y-l.rich.height/2}" width="${l.width}" height="${l.rich.height}" rx="3" fill="#ffffff"/>${runs}</g>`;
    }
    const text=escape(l.text);
    return `<text x="${l.x}" y="${l.y}" transform="rotate(${l.rotation} ${l.x} ${l.y})" text-anchor="middle" dominant-baseline="central" font-size="11" stroke="white" stroke-width="3" paint-order="stroke" fill="#123249">${text}</text>`;
  });
  return images.join('')+labels.join('');
}

// A split follows member identities. Grid cell IDs can be reused after zoom.
export function clusterPositions(before: MapFrame, frame: MapFrame, t: number) {
  const positions = new Map<string,XY>();
  const origin = before.viewTransform, view = frame.viewTransform;
  const k = view.scale/origin.scale;
  for (const layer of before.pointLayers) {
    const next = frame.pointLayers.find(l=>l.id===layer.id);
    if (!next || next.points.length>1024) continue;
    const members = new Map<string,XY>();
    let visits=0;
    for (const prior of layer.points) {
      visits+=prior.memberIds.length;
      if (visits>100000) return new Map<string,XY>();
      if (prior.count<2) continue;
      for (const id of prior.memberIds) members.set(id,prior);
    }
    for (const point of next.points) {
      const prior=members.get(point.memberIds[0] ?? point.id);
      if (!prior || point.memberIds.some(id=>members.get(id)!==prior)) continue;
      const x=(prior.x-origin.offsetX)*k+view.offsetX;
      const y=(prior.y-origin.offsetY)*k+view.offsetY;
      positions.set(JSON.stringify([layer.id,point.id]),{x:x+(point.x-x)*t,y:y+(point.y-y)*t});
    }
  }
  return positions;
}

/** Invert the same affine transform that the host applies to the base map. */
export function overviewBox(frame:MapFrame, width:number) {
  const {scale,offsetX,offsetY}=frame.viewTransform;
  const ratio=width/frame.width;
  const left=Math.max(0,-offsetX/scale),top=Math.max(0,-offsetY/scale);
  const right=Math.min(frame.width,(frame.width-offsetX)/scale);
  const bottom=Math.min(frame.height,(frame.height-offsetY)/scale);
  return {left:left*ratio,top:top*ratio,width:Math.max(0,right-left)*ratio,height:Math.max(0,bottom-top)*ratio};
}

export function clusterLabels(frame:MapFrame, positions?:ReadonlyMap<string,XY>) {
  return frame.pointLayers.flatMap(layer => layer.points.flatMap(point=>{
    if (point.count<=1 || point.clusterLabel===false) return [];
    const key=JSON.stringify([layer.id,point.id]);
    const pos=positions?.get(key)??point;
    const style=point.clusterLabel;
    const size=style?.fontSize??12;
    const inkWidth=Math.ceil(size*String(point.count).length*.9)+4;
    const width=Math.max(36,inkWidth),height=Math.ceil(size*1.5);
    const x=pos.x+(style?.offset?.[0]??0),y=pos.y+(style?.offset?.[1]??0);
    // Keep the underlying cluster selectable at the viewport edge. A cropped
    // number can imply a different count, so draw it only when it fits.
    if(x<inkWidth/2||x>frame.width-inkWidth/2||y<height/2||y>frame.height-height/2)return [];
    return [{key,layerId:layer.id,id:point.id,count:point.count,width,height,x,y,
      color:style?.color??'#ffffff',size}];
  }));
}

export function clusterSvg(frame:MapFrame) {
  return clusterLabels(frame).map(row=>
    `<text x="${row.x}" y="${row.y}" dominant-baseline="central" text-anchor="middle" font-weight="bold" font-size="${row.size}" fill="${/^#[a-f0-9]{6}$/i.test(row.color)?row.color:'#ffffff'}">${row.count}</text>`).join('');
}
