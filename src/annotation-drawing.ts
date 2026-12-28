import type {MapFrame,XY} from '@neural-maps/core';
import {getMapAnnotations,type PlannedAnnotation,type PreparedAnnotationLayer} from './annotations.js';
import {insetPoint} from './insets.js';
import {annotationHandlePosition} from './annotation-edit.js';

export function shapes(frame:MapFrame,layers?:readonly PreparedAnnotationLayer[]) {
  if(!layers?.length)return [];
  const result=getMapAnnotations(frame,{annotationLayers:layers});
  return result.status==='ok'?result.value.items:[];
}

function vertices(item:PlannedAnnotation,frame:MapFrame) {
  const view=frame.insets.find(i=>i.id===item.viewId);
  const k=view?(view.bounds.right-view.bounds.left)/view.frame.width:1;
  return item.anchors.map(p=>({x:(p.x-(view?.bounds.left??0))/k+item.source.offset.x,
    y:(p.y-(view?.bounds.top??0))/k+item.source.offset.y}));
}

function near(p:XY,a:XY,b:XY,r:number) {
  const x=b.x-a.x,y=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y)<=r;
}

// Work in the same logical view coordinates as the planned geometry.
export function containsShape(frame:MapFrame,item:PlannedAnnotation,p:XY) {
  const {source,rectangle:box,ellipse:circle}=item;
  const {fill,stroke,strokeWidth,opacity}=source.style;
  if(!source.interactive||opacity===0)return false;
  const painted=fill!=='none',edge=stroke!=='none'&&strokeWidth>0;
  const radius=edge?strokeWidth/2:0;
  if(circle) {
    const d=Math.hypot(p.x-circle.cx,p.y-circle.cy)-circle.rx;
    return painted&&d<=0 || edge&&Math.abs(d)<=radius;
  }
  if(box) {
    const r=Math.min(box.radius,box.width/2,box.height/2);
    const x=Math.abs(p.x-box.x-box.width/2)-box.width/2+r;
    const y=Math.abs(p.y-box.y-box.height/2)-box.height/2+r;
    const d=Math.min(Math.max(x,y),0)+Math.hypot(Math.max(x,0),Math.max(y,0))-r;
    if((painted||source.kind==='label')&&d<=0||edge&&Math.abs(d)<=radius)return true;
    if(source.kind==='label'&&source.connector&&edge){
      const [v]=vertices(item,frame);
      const a={x:v.x-source.offset.x,y:v.y-source.offset.y};
      return near(p,a,{x:Math.max(box.x,Math.min(a.x,box.x+box.width)),
        y:Math.max(box.y,Math.min(a.y,box.y+box.height))},radius);
    }
    return false;
  }
  const points=vertices(item,frame);
  const closed=source.kind==='polygon';
  let inside=false;
  for(let i=closed?0:1;i<points.length;i++){
    const start=points[i===0?points.length-1:i-1],end=points[i];
    if(edge&&near(p,start,end,Math.max(3,radius)))return true;
    if(closed&&painted&&(start.y>p.y)!==(end.y>p.y)&&
        p.x<start.x+(end.x-start.x)*(p.y-start.y)/(end.y-start.y))inside=!inside;
  }
  return inside;
}

const escape=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const disk=(x:number,y:number,r:number)=>`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
function rect({x,y,width:w,height:h,radius}:NonNullable<PlannedAnnotation['rectangle']>) {
  const r=Math.min(radius,w/2,h/2);
  if(!r)return `M${x} ${y}h${w}v${h}h${-w}Z`;
  const a=`a${r} ${r} 0 0 1 `;
  return `M${x+r} ${y}H${x+w-r}${a}${r} ${r}V${y+h-r}${a}${-r} ${r}H${x+r}${a}${-r} ${-r}V${y+r}${a}${r} ${-r}Z`;
}

export function shapeSvg(item:PlannedAnnotation,withText=false,selected=false) {
  const {source:s,rectangle:box,ellipse:c}=item;
  const {fill,stroke,strokeWidth,opacity,dash}=s.style;
  const attrs=`stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" opacity="${opacity}"`+
    (dash.length&&dash.some(n=>n>0)?` stroke-dasharray="${dash.join(' ')}"`:'');
  const outline=c?disk(c.cx,c.cy,c.rx):box?rect(box):item.path;
  const text=withText?item.texts.map(t=>`<text x="${t.x}" y="${t.y}" fill="${s.color}" opacity="${opacity}" font-size="${s.fontSize}" font-family="${escape(s.fontFamily)}">${escape(t.text)}</text>`).join(''):'';
  return (selected?`<path d="${outline}" fill="none" stroke="#f59e0b" stroke-width="${strokeWidth+3}"/>`:'')+
    (box&&item.path?`<path d="${item.path}" fill="none" ${attrs}/>`:'')+
    `<path d="${outline}" fill="${s.kind==='polyline'?'none':fill}" ${attrs}/>`+text;
}

export function shapeDrawing(frame:MapFrame,item:PlannedAnnotation,selected:boolean,editing:boolean) {
  const view=frame.insets.find(i=>i.id===item.viewId);
  const {width,height}=view?.frame??frame;
  const {source:s}=item;
  const center=editing?annotationHandlePosition(frame,item,{kind:'annotation'}):undefined;
  const local=view&&center?insetPoint(view,{x:center.x-view.bounds.left,y:center.y-view.bounds.top}):center;
  const controls=editing?[local,...(item.anchors.length>1?vertices(item,frame):[])]:[];
  const handles=controls.map(p=>p?`<path d="${disk(p.x,p.y,5)}" fill="#ffffff" stroke="#164567" stroke-width="2"/>`:'').join('');
  const body=shapeSvg(item,false,selected)+handles;
  return {key:JSON.stringify([item.layerId,item.id]),item,body,
    svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`,
    texts:item.texts.map(t=>({text:t.text,style:{left:t.x,top:t.y-s.fontSize,
      width:Math.max(1,item.rectangle!.width-s.padding*2+2),height:s.fontSize*1.25,
      fontSize:s.fontSize,lineHeight:s.fontSize*1.25,color:s.color,opacity:s.style.opacity,
      ...(!s.fontFamily.includes(',')&&s.fontFamily?{fontFamily:s.fontFamily}:{})}}))};
}
