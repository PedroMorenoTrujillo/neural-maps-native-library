import {prepareMap} from '@neural-maps/core';
import type {Position,PreparedMap,Ring} from '@neural-maps/core';

type Vector=readonly [number,number,number];
const rad=Math.PI/180;

function unit(p:Position):Vector {
  const x=p[0]*rad,y=p[1]*rad,c=Math.cos(y);
  return [c*Math.cos(x),c*Math.sin(x),Math.sin(y)];
}

function distanceSq(p:Vector,a:Vector,b:Vector) {
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
  const u=p[0]-a[0],v=p[1]-a[1],w=p[2]-a[2];
  const t=Math.max(0,Math.min(1,(x*u+y*v+z*w)/(x*x+y*y+z*z)||0));
  return (u-t*x)**2+(v-t*y)**2+(w-t*z)**2;
}

export interface GlobeMotion {
  readonly original:PreparedMap;
  readonly preview:PreparedMap;
  readonly maxRadius:number;
  readonly tolerance:number;
}

// Select existing TopoJSON vertices. Adjacent polygons share an arc, so
// the same vertices survive in either traversal. Keep endpoints and seams.
export function motionArc(points:Ring,maxRadius=180,tolerance=.4) {
  if(points.length<=8 || !(maxRadius>=64&&maxRadius<=4096&&tolerance>0&&tolerance<=.5))
    return points.map((_,i)=>i);
  const vectors=points.map(unit),last=points.length-1,keep=new Set([0,last]);
  const stack:[number,number][]=[[0,last]];
  const limit=tolerance/maxRadius;
  while(stack.length){
    const [a,b]=stack.pop()!;
    if(b-a<2)continue;
    const u=vectors[a],v=vectors[b];
    // An orthographic rotation is an isometry followed by a contraction.
    // Charge both the largest vertex deviation and the replacement arc's
    // sagitta against the error budget in logical pixels.
    const sagitta=1-Math.hypot(u[0]+v[0],u[1]+v[1],u[2]+v[2])/2;
    let worst=-1,split=a+1;
    if(b-a>128)split=(a+b)>>1;
    else {
      for(let j=a+1;j<b;j++){
        const d=distanceSq(vectors[j],u,v);
        if(d>worst){worst=d;split=j;}
      }
      if(Math.sqrt(worst)+sagitta<=limit && Math.abs(points[a][0]-points[b][0])<90)continue;
    }
    keep.add(split);
    stack.push([a,split],[split,b]);
  }
  return keep.size<4?points.map((_,i)=>i):[...keep].sort((a,b)=>a-b);
}

const owned=new WeakSet<GlobeMotion>();

export function supportsGlobeMotion(motion:GlobeMotion|undefined,map:PreparedMap,radius:number):motion is GlobeMotion {
  return !!motion && owned.has(motion) && motion.original===map && radius>0 && radius<=motion.maxRadius;
}

/** Optional derivative for a quantized TopoJSON polygon collection. Call once
 * outside a gesture. An incompatible source simply disables the fast path. */
export function prepareGlobeMotion(original:PreparedMap,source:unknown,
    options:{objectName:string;idProperty?:string;nameProperty?:string;maxRadius:number;tolerance?:number}):GlobeMotion|undefined {
  const {maxRadius,tolerance=.4,objectName,idProperty,nameProperty}=options;
  if(original.coordinateSpace!=='geographic'||original.format!=='topojson'||original.vertexCount>250000 ||
      !(maxRadius>=64&&maxRadius<=4096&&tolerance>0&&tolerance<=.5))return;
  const topology=source as {type?:string;arcs?:number[][][];transform?:{scale:number[];translate:number[]}};
  if(topology?.type!=='Topology'||!Array.isArray(topology.arcs)||!topology.transform)return;
  const {scale,translate}=topology.transform;
  if(![scale,translate].every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)))return;
  const arcs:number[][][]=[];
  let budget=250000;
  for(const arc of topology.arcs){
    if(!Array.isArray(arc) || (budget-=arc.length)<0)return;
    const points:Position[]=[];
    let x=0,y=0;
    for(const delta of arc){
      if(!Array.isArray(delta)||delta.length!==2||!delta.every(Number.isSafeInteger))return;
      x+=delta[0];y+=delta[1];
      points.push([x*scale[0]+translate[0],y*scale[1]+translate[1]]);
    }
    const indices=motionArc(points,maxRadius,tolerance),out:number[][]=[];
    x=y=0;
    for(let i=0,n=0;i<arc.length;i++){
      x+=arc[i][0];y+=arc[i][1];
      if(indices[n]===i){out.push([x,y]);x=y=0;n++;}
    }
    arcs.push(out);
  }
  const result=prepareMap({...topology,arcs},{objectName,idProperty,nameProperty,source:original.source});
  if(result.status!=='ok')return;
  const preview=result.value;
  if(preview.vertexCount>=original.vertexCount || preview.features.length!==original.features.length)return;
  // A different topology with the same IDs is not interchangeable. Every
  // retained coordinate must belong to its own original ring, in order.
  for(let i=0;i<original.features.length;i++){
    const a=original.features[i],b=preview.features[i];
    if(a.id!==b.id||!a.geometry||!b.geometry)return;
    const before=a.geometry,after=b.geometry;
    if(before.type==='Polygon'&&after.type==='Polygon'){
      if(!compatible(before.coordinates,after.coordinates))return;
    }else if(before.type==='MultiPolygon'&&after.type==='MultiPolygon'){
      if(before.coordinates.length!==after.coordinates.length ||
        !before.coordinates.every((poly,j)=>compatible(poly,after.coordinates[j])))return;
    }else return;
  }
  const motion=Object.freeze({original,preview,maxRadius,tolerance});
  owned.add(motion);
  return motion;
}

function compatible(original:readonly Ring[],preview:readonly Ring[]) {
  return original.length===preview.length && preview.every((ring,i)=>{
    const source=original[i];
    let cursor=0;
    for(const p of ring){
      while(cursor<source.length && (source[cursor][0]!==p[0]||source[cursor][1]!==p[1]))cursor++;
      if(cursor++===source.length)return false;
    }
    return true;
  });
}
