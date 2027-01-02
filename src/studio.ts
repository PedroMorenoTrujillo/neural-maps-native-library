import {turnFractions} from './turn-fractions.js';
import {getMapFeature,getMapPoint,getMapRoute,layoutLabels,pixelToLonLat,
  type MapFrame,type Position,type XY} from '@neural-maps/core';
import {routeSvg} from './routes.js';
import type {NativeMapTarget} from './scene.js';

export type Highlight=Extract<NativeMapTarget,{kind:'region'|'route'|'point'}>;
export interface PointDrag {
  id:string;
  layerId:string;
  coordinate:Position;
  phase:'move'|'commit'|'cancel';
}

// Geometry can extend beyond the clipped SVG after pan or zoom. Ignore
// out-of-bounds releases before testing any decoration or projected shape.
export function insideViewport(frame:MapFrame,point:XY) {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x>=0 && point.x<=frame.width && point.y>=0 && point.y<=frame.height;
}

export function dragCoordinate(frame:MapFrame,point:XY):Position|undefined {
  if(!insideViewport(frame,point))return;
  const pos=pixelToLonLat(frame,point.x,point.y);
  if(pos && Math.abs(pos[0])<=180 && Math.abs(pos[1])<=90) return pos;
}

export function highlightSvg(frame:MapFrame,items?:readonly Highlight[]) {
  if(!items?.length) return '';
  const regions:string[]=[],routes:string[]=[],points:string[]=[];
  for(const item of items) {
    if(item.kind==='region'){
      const r=getMapFeature(frame,item.id);
      if(r?.path && !r.classHidden) regions.push(`<path d="${r.path}" fill="${/^#[\da-f]{6}$/i.test(r.color)?r.color:'#92b6d3'}" fill-rule="evenodd" stroke="#a1410c" stroke-width="2"/>`);
    } else if(item.kind==='route'){
      const r=getMapRoute(frame,item.layerId,item.id);
      if(r) routes.push(routeSvg(r,true));
    } else {
      const p=getMapPoint(frame,item.layerId,item.id);
      if(p) points.push(`<circle cx="${p.x}" cy="${p.y}" r="${p.radius+2}" fill="#f3bf52" stroke="#142b44" stroke-width="2"/>`);
    }
  }
  const live=[...regions,...routes,...points].join('');
  return live?`<path d="M0 0H${frame.width}V${frame.height}H0Z" fill="#ffffff" fill-opacity="0.57"/>`+live:'';
}

export interface MapCaption {
  id:string;
  /** Give this visible caption an independent selection identity. */
  interactive?:boolean;
  /** Place this caption in the Core markers slot instead of labels. */
  marker?:boolean;
  target:Extract<Highlight,{kind:'region'|'point'}>;
  text:string;
  /** Core rich text. Plain text remains the accessible fallback. */
  richText?:Parameters<typeof layoutLabels>[0][number]['richText'];
  rotation?:number;
  offset?:XY;
  priority?:number;
  /** Core collision fallback order. Defaults to the exact anchor. */
  distance?:number;
  positions?:Parameters<typeof layoutLabels>[0][number]['positions'];
}
export interface NativeLabelRule {
  enabled?:boolean;
  fontSize?:number;
  lineHeight?:number;
  color?:string;
  fontWeight?:'normal'|'bold';
  fontStyle?:'normal'|'italic';
  align?:'left'|'center'|'right';
  verticalAlign?:'top'|'middle'|'bottom';
  rotation?:number;
  positions?:MapCaption['positions'];
  offset?:XY;
  distance?:number;
  priority?:number;
}
export interface NativeLabelOptions extends NativeLabelRule {
  kinds?:Partial<Record<'region'|'point'|'bubble'|'cluster',NativeLabelRule|boolean>>;
  layers?:Readonly<Record<string,NativeLabelRule|boolean>>;
}
function rule(row:NativeLabelRule|boolean|undefined) {
  return typeof row==='boolean'?{enabled:row}:row;
}
export function mapCaptions(frame:MapFrame,rows:readonly MapCaption[]=[],options?:NativeLabelOptions) {
  if(options?.enabled===false)return [];
  const candidates=rows.flatMap(row=>{
    const t=row.target;
    const point=t.kind==='region'?getMapFeature(frame,t.id)?.anchor:getMapPoint(frame,t.layerId,t.id);
    if(!point || !row.text) return [];
    const kind=t.kind==='region'?'region':'count' in point && typeof point.count==='number' && point.count>1?
      'cluster':frame.pointLayers.find(l=>l.id===t.layerId)?.type??'point';
    const layer=t.kind==='point' && options?.layers && Object.hasOwn(options.layers,t.layerId)
      ?rule(options.layers[t.layerId]):undefined;
    const style=options && {...options,...rule(options.kinds?.[kind]),...layer};
    if(style?.enabled===false)return [];
    const fontSize=style?.fontSize && style.fontSize>=6 && style.fontSize<=128 ? style.fontSize : 11;
    const lineHeight=style?.lineHeight && style.lineHeight>=fontSize && style.lineHeight<=256
      ? style.lineHeight : Math.max(16,Math.ceil(fontSize*1.25));
    const offset=row.offset??style?.offset;
    const anchor={x:point.x+(offset?.x??0),y:point.y+(offset?.y??0)};
    const richText=row.richText??(style?{lines:[{runs:[{text:row.text,fontSize,
      fontWeight:style.fontWeight,fontStyle:style.fontStyle,
      color:style.color&&/^#[a-f0-9]{6}$/i.test(style.color)?style.color:'#123249'}]}]}:undefined);
    return [{id:row.id,text:row.text,anchor,richText,rotation:row.rotation??style?.rotation??0,
      align:style?.align,verticalAlign:style?.verticalAlign,priority:row.priority??style?.priority??1,
      distance:row.distance??style?.distance,positions:row.positions??style?.positions??['center' as const],fontSize,lineHeight}];
  });
  // Each native background adds three pixels per side, plus rounding of the
  // measured width. Reserve that space before Core tries alternate positions.
  const result=layoutLabels(candidates,{width:frame.width,height:frame.height,padding:8,maxLabels:80});
  return result.status==='ok'?result.value.labels.map(label=>{
    const lines=label.renderedLines!;
    const width=Math.ceil(Math.max(...lines.map(line=>line.width)))+6;
    const height=lines.reduce((sum,line)=>sum+line.height,0);
    const rich=candidates[label.index]?.richText?{
      height,runs:lines.flatMap(line=>line.runs.map(run=>({
        text:run.text,x:run.x,y:run.y,width:Math.ceil(run.width)+2,height:line.height,
        color:run.color&&/^#[a-f0-9]{6}$/i.test(run.color)?run.color:'#123249',
        fontSize:run.fontSize,fontWeight:run.fontWeight==='bold'?'bold':'normal',
        fontStyle:run.fontStyle==='italic'?'italic':'normal',
      }))),
    }:undefined;
    return {...label,width,rich};
  }):[];

}

export interface ChartPart {id:string;value:number;color:string}
export interface RegionChart {
  id:string;
  radius:number;
  hole?:number;
  /** Offset from the feature anchor in fractions of the viewport. */
  offset:XY;
  /** Children are drawn in an outer ring when their values sum to the parent. */
  parts:readonly (ChartPart & {children?:readonly ChartPart[]})[];
}
export interface ChartHit {regionId:string;partId:string;value:number}
const tau=2*Math.PI;
function charts(frame:MapFrame,rows:readonly RegionChart[]) {
  return rows.flatMap(row=>{
    const f=getMapFeature(frame,row.id);
    if(!f?.anchor||f.classHidden||!Number.isFinite(row.radius)||row.radius<=0||
      !Number.isFinite(row.offset.x)||!Number.isFinite(row.offset.y)) return [];
    const radius=Math.min(row.radius,frame.width/6,frame.height/6);
    const inner=Number.isFinite(row.hole)?Math.max(0,Math.min(.9,row.hole!))*radius:0;
    const x=f.anchor.x+frame.width*row.offset.x,y=f.anchor.y+frame.height*row.offset.y;
    const parts=row.parts.filter(p=>p.value>0&&Number.isFinite(p.value)&&/^#[a-f0-9]{6}$/i.test(p.color));
    if(!parts.length)return [];
    const fractions=turnFractions(parts,p=>p.value);
    let angle=0;
    const slices=parts.flatMap((part,index)=>{
      const start=angle;
      angle+=tau*fractions[index];
      const end=angle;
      const children=part.children??[];
      const valid=children.length>0 && children.every(c=>Number.isFinite(c.value)&&c.value>0&&/^#[a-f0-9]{6}$/i.test(c.color))
        && Math.abs(children.reduce((sum,c)=>sum+c.value,0)-part.value)<=part.value*1e-9;
      const split=valid?inner+(radius-inner)*.58:radius;
      const parent={id:part.id,value:part.value,color:part.color,start,end,inner,outer:split};
      if(!valid)return [parent];
      let childEnd=start;
      return [parent,...children.map((child,i)=>{
        const childStart=childEnd;
        childEnd=i===children.length-1?end:childEnd+(end-start)*(child.value/part.value);
        return {...child,start:childStart,end:childEnd,inner:split,outer:radius};
      })];
    });
    return [{id:row.id,x,y,anchor:f.anchor,radius,inner,slices}];
  });
}

export function chartAt(frame:MapFrame,point:XY,rows:readonly RegionChart[]=[]):ChartHit|undefined {
  if(!insideViewport(frame,point))return;
  for(const c of charts(frame,rows).reverse()){
    const dx=point.x-c.x,dy=point.y-c.y,d=Math.hypot(dx,dy);
    if(d<c.inner || d>c.radius) continue;
    const angle=(Math.atan2(dx,-dy)+tau)%tau;
    const part=c.slices.find(s=>angle>=s.start&&angle<s.end&&d>=s.inner&&d<=s.outer);
    if(part) return {regionId:c.id,partId:part.id,value:part.value};
  }
}

export function chartSvg(frame:MapFrame,rows:readonly RegionChart[]=[]) {
  const all=charts(frame,rows);
  const links=all.map(c=>`<path d="M${c.anchor.x} ${c.anchor.y}L${c.x} ${c.y}" stroke="#354d69" stroke-width="1.5"/>`);
  const arcs=all.flatMap(c=>{
    const at=(a:number,r:number)=>[c.x+r*Math.sin(a),c.y-r*Math.cos(a)].join(' ');
    const arc=(a:number,b:number,r:number,dir:number)=>[(a+b)/2,b].map(end=>
      'A'+r+' '+r+' 0 0 '+dir+' '+at(end,r)).join('');
    return c.slices.map(s=>{
      const outer='M'+at(s.start,s.outer)+arc(s.start,s.end,s.outer,1);
      const inner='L'+at(s.end,s.inner)+(s.inner?arc(s.end,s.start,s.inner,0):'');
      return `<path d="${outer+inner}Z" fill="${s.color}" stroke="#ffffff" stroke-width="1"/>`;
    });
  });
  return links.concat(arcs).join('');
}
