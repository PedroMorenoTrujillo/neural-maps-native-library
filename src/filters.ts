/** Apply display filters to filter-0 PNG rows. Data and hit testing remain unchanged. */
export function filterSurface(bytes:Uint8ClampedArray,w:number,h:number,blur:number,feather:number){
  const pitch=w*4+1;
  if(blur>0){
    // Separable, alpha-weighted box. Keep the centre's coverage and never fill gaps.
    const temp=new Uint8ClampedArray(bytes.length);
    function pass(a:Uint8ClampedArray,b:Uint8ClampedArray,n:number,lines:number,step:number,stride:number){
      for(let j=0;j<lines;j++){
        const start=j*stride+1;
        let r=0,g=0,blue=0,weight=0;
        const change=(x:number,sign:number)=>{
          const i=start+x*step,amount=sign*a[i+3];
          weight+=amount;r+=amount*a[i];g+=amount*a[i+1];blue+=amount*a[i+2];
        };
        for(let x=0;x<Math.min(n,blur);x++)change(x,1);
        for(let x=0;x<n;x++){
          if(x+blur<n)change(x+blur,1);
          const i=start+x*step;
          if(a[i+3]){b[i]=r/weight;b[i+1]=g/weight;b[i+2]=blue/weight;b[i+3]=a[i+3];}
          if(x>=blur)change(x-blur,-1);
        }
      }
    }
    pass(bytes,temp,w,h,4,pitch);
    pass(temp,bytes,h,w,pitch,4);
  }
  if(feather<=1)return;
  // Bounded Euclidean search. Only transparent samples inside this image are edges.
  const horizontal=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    let left=-feather,right=w+feather;
    for(let x=0;x<w;x++){
      if(!bytes[y*pitch+x*4+4])left=x;
      horizontal[y*w+x]=Math.min(feather,x-left);
    }
    for(let x=w-1;x>=0;x--){
      if(!bytes[y*pitch+x*4+4])right=x;
      horizontal[y*w+x]=Math.min(horizontal[y*w+x],right-x);
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let d2=horizontal[y*w+x]**2;
    if(!d2)continue;
    for(let dy=1;dy*dy<d2;dy++){
      if(y>=dy)d2=Math.min(d2,dy*dy+horizontal[(y-dy)*w+x]**2);
      if(y+dy<h)d2=Math.min(d2,dy*dy+horizontal[(y+dy)*w+x]**2);
    }
    const t=Math.sqrt(d2)/feather,i=y*pitch+x*4+4;
    bytes[i]=Math.max(1,bytes[i]*t*t*(3-2*t));
  }
}
