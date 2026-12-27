import type {MapInsetFrame,XY} from '@neural-maps/core';
import {paint} from './presentation.js';

export function insetSize(i:MapInsetFrame) {
  return {width:i.bounds.right-i.bounds.left,height:i.bounds.bottom-i.bounds.top};
}

// Small viewports use a larger logical canvas in Core. A gesture arrives
// in measured device-independent pixels, relative to the actual host.
export function insetPoint(i:MapInsetFrame,point:XY):XY {
  const size=insetSize(i);
  return {x:point.x*i.frame.width/size.width,y:point.y*i.frame.height/size.height};
}

export function clipInset(i:MapInsetFrame,body:string,index:number) {
  const {width:w,height:h}=i.frame;
  const path=i.shape==='ellipse'
    ? 'M0 '+h/2+'A'+w/2+' '+h/2+' 0 1 0 '+w+' '+h/2+'A'+w/2+' '+h/2+' 0 1 0 0 '+h/2+'Z'
    :i.shape==='polygon'?'M'+i.field.map(p=>p.x+' '+p.y).join('L')+'Z':'M0 0H'+w+'V'+h+'H0Z';
  const id='native-inset-'+index;
  const stroke=i.borderWidth*2*w/insetSize(i).width;
  const border=stroke?'<path d="'+path+'" stroke="'+paint(i.borderColor,'#94a3b8')+'" stroke-width="'+stroke+'" fill="none"/>':'';
  return '<defs><clipPath id="'+id+'"><path d="'+path+'"/></clipPath></defs>'+
    '<g clip-path="url(#'+id+')"><path d="'+path+'" fill="'+paint(i.background,'#ffffff')+'"/>'+body+border+'</g>';
}
