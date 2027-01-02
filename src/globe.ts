import {turnFractions} from './turn-fractions.js';
import type {MapFrame, Position, XY} from '@neural-maps/core';

/** Undo Core's screen rotation before converting the drag to angular motion. */
export function draggedCenter(center:Position,roll:number,radius:number,dx:number,dy:number):Position {
  const angle=roll*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle),degrees=180/Math.PI/radius;
  return [center[0]-(dx*c+dy*s)*degrees,Math.max(-90,Math.min(90,center[1]+(dy*c-dx*s)*degrees))];
}

/** A sector around an orthographic globe. Radius is relative to the limb (1). */
export interface GlobeSector {
  id:string;
  weight:number;
  radius:number;
  color:string;
}
const circle = Math.PI*2;
function sectors(rows:readonly GlobeSector[]) {
  const valid=rows.filter(s=>Number.isFinite(s.weight)&&s.weight>0&&s.radius>1&&s.radius<=2.1&&/^#[a-f0-9]{6}$/i.test(s.color));
  const fractions=turnFractions(valid,s=>s.weight);
  let angle=0;
  return valid.map((row,index)=>{
    const start=angle;
    angle+=circle*fractions[index];
    return {...row,start,end:angle};
  });
}

export function sectorAt(frame:MapFrame,point:XY,rows:readonly GlobeSector[]) {
  if(frame.projection!=='orthographic') return;
  const {offsetX,offsetY,scale}=frame.transform;
  const dx=point.x-offsetX,dy=point.y-offsetY;
  const radius=Math.hypot(dx,dy)/scale;
  if(radius<1) return;
  const angle=(Math.atan2(dx,-dy)+circle)%circle;
  return sectors(rows).find(s=>angle>=s.start&&angle<s.end&&radius<=s.radius)?.id;
}

export function globeSvg(frame:MapFrame,rows:readonly GlobeSector[]=[],selected?:string) {
  if(frame.projection!=='orthographic') return '';
  const {offsetX:x,offsetY:y,scale:r}=frame.transform;
  const at=(a:number,size:number)=>[x+Math.sin(a)*size,y-Math.cos(a)*size].join(' ');
  // Split each arc so that a single sector can span a full revolution.
  const arc=(a:number,b:number,size:number,dir:number)=>
    [at((a+b)/2,size),at(b,size)].map(end=>'A'+size+' '+size+' 0 0 '+dir+' '+end).join('');
  const ring=sectors(rows).map(s=>{
    const outer=s.radius*r;
    const d='M'+at(s.start,outer)+arc(s.start,s.end,outer,1)+'L'+at(s.end,r)+arc(s.end,s.start,r,0)+'Z';
    return `<path d="${d}" fill="${s.color}" stroke="${s.id===selected?'#142b44':'#ffffff'}" stroke-width="2"/>`;
  }).join('');
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#b9ddec" stroke="#477991"/>`+ring;
}
