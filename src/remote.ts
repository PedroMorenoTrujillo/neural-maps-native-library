import {pngDataUri} from './surface.js';
import type {MapFrame,PreparedRasterLayer,RasterTile} from '@neural-maps/core';
import type {LocalRaster} from './presentation.js';

export interface RasterAccess {
  /** Exact public HTTPS origins, supplied by the app owner. No API keys. */
  origins:readonly string[];
  /** Explicit permission to embed the loaded PNGs in shared SVGs. */
  allowExport?:boolean;
  timeoutMs?:number;
  /** Optional platform transport. The default uses anonymous fetch. */
  transport?:(url:string,options:RequestInit)=>Promise<Response>;
}
/** Settlement of a visible XYZ tile. The tile contains Core metadata only. */
export interface RasterTileEvent {
  readonly layerId:string;
  readonly tile:RasterTile;
  readonly status:'loaded'|'error';
}
export interface RasterStatus {pending:number;failed:number;loaded:number}
const maxBytes=1024*1024;
const maxCache=16*1024*1024;
const originPattern=/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
function validOrigin(origin:string){
  return originPattern.test(origin)&&!origin.endsWith('.local')&&!origin.endsWith('.localhost');
}
function allowed(url:string,access:RasterAccess){
  const m=/^(https:\/\/[^/]+)\/([a-zA-Z0-9_.\/-]+)$/.exec(url);
  return !!m && url.length<=2048 && validOrigin(m[1]) && access.origins.includes(m[1])
    && m[2].split('/').every(segment=>segment!=='.'&&segment!=='..');
}

/** Default-deny remote tile loading. Resolve only URLs emitted by Core. */
export function remoteRaster(layer:PreparedRasterLayer,access:RasterAccess):LocalRaster {
  if(!access.origins.length||access.origins.length>16||!access.origins.every(validOrigin)||
    !layer.source.attribution.trim()||!layer.source.license.trim())throw Error('Invalid raster access or attribution');
  const template=layer.urlTemplate.replace(/\{[zxy]\}/g,'0');
  if(!(layer.subdomains.length?layer.subdomains:['']).every(s=>allowed(template.replace('{s}',s),access)))
    throw Error('Expected an approved anonymous HTTPS XYZ template');
  const timeoutMs=access.timeoutMs??15000;
  if(!Number.isFinite(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw Error('Invalid raster timeout');
  return {layer,remote:{...access,origins:[...access.origins],timeoutMs},resolve:()=>undefined};
}

function pngUri(bytes:Uint8Array){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<45||bytes.length>maxBytes||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||
    v.getUint32(8)!==13||v.getUint32(12)!==0x49484452||v.getUint32(bytes.length-8)!==0x49454e44)
    throw Error('Invalid PNG');
  const w=v.getUint32(16),h=v.getUint32(20);
  if(w!==h||w<1||w>1024)throw Error('Invalid tile dimensions');
  return pngDataUri(bytes);
}

async function load(url:string,access:RasterAccess,controller:AbortController) {
  if(!allowed(url,access))throw Error('Blocked tile');
  const response=await (access.transport??fetch)(url,{method:'GET',credentials:'omit',
    redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers:{Accept:'image/png'}});
  if(!response.ok||response.redirected||(response.url&&response.url!==url)||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='image/png'||
    Number(response.headers.get('content-length'))>maxBytes)throw Error('Invalid tile response');
  const reader=response.body?.getReader?.();
  let bytes:Uint8Array;
  if(reader){
    const chunks:Uint8Array[]=[];
    let size=0;
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>maxBytes){controller.abort();throw Error('Tile exceeds budget');}
      chunks.push(value);
    }
    bytes=new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  }else bytes=new Uint8Array(await response.arrayBuffer());
  const policy=response.headers.get('cache-control')??'';
  const seconds=Number(/max-age\s*=\s*(\d+)/i.exec(policy)?.[1]??300);
  const ttl=/no-store|no-cache/i.test(policy)?0:Math.min(3600,seconds)*1000;
  return {uri:pngUri(bytes),expires:Date.now()+ttl};
}

/** One bounded memory cache per mounted map. No disk writes or prefetch. */
export class TileSession {
  private cache=new Map<string,{uri:string;expires:number}>();
  private active=new Map<string,AbortController>();
  private wanted=new Set<string>();
  private failures=new Set<string>();
  private disposed=false;
  readonly raster:LocalRaster;
  constructor(private spec:LocalRaster,private notify:()=>void,private requestError?:(url:string)=>void) {
    if(!spec.remote)throw Error('Missing raster access');
    this.raster={...spec,resolve:(tile:RasterTile)=>this.cache.get(tile.url)?.uri};
  }
  get status():RasterStatus {
    const loaded=[...this.wanted].filter(k=>this.cache.has(k)).length;
    return {loaded,failed:this.failures.size,pending:this.wanted.size-loaded-this.failures.size};
  }
  update(frame?:MapFrame){
    if(this.disposed)return;
    const visible=frame?.rasterLayers.find(l=>l.id===this.spec.layer.id)?.tiles??[];
    const next=new Set(visible.map(tile=>tile.url));
    for(const [key,c] of this.active)if(!next.has(key)){this.active.delete(key);c.abort();}
    for(const key of this.failures)if(!next.has(key))this.failures.delete(key);
    for(const [key,val] of this.cache){
      if(val.expires<=Date.now()&&(!next.has(key)||!this.wanted.has(key)))this.cache.delete(key);
    }
    this.wanted=next;
    for(const key of next){
      const hit=this.cache.get(key);
      if(hit){this.cache.delete(key);this.cache.set(key,hit);}
    }
    this.pump();
    this.notify();
  }
  decodingFailed(tile:RasterTile,uri:string){
    if(this.disposed||!this.wanted.has(tile.url)||this.cache.get(tile.url)?.uri!==uri)return;
    this.cache.delete(tile.url);
    this.failures.add(tile.url);
    this.notify();
  }
  retry(){
    if(this.disposed)return;
    this.failures.clear();
    this.pump();
    this.notify();
  }
  dispose(){
    this.disposed=true;
    for(const c of this.active.values())c.abort();
    this.active.clear();this.cache.clear();this.wanted.clear();this.failures.clear();
  }
  private failed(key:string){
    this.failures.add(key);
    // Let update/pump finish before a subscriber can request a retry or replace the layer.
    if(this.requestError)queueMicrotask(()=>{
      if(!this.disposed&&this.wanted.has(key)&&this.failures.has(key))this.requestError?.(key);
    });
  }
  private pump(){
    for(const key of this.wanted){
      if(this.active.size>=4)return;
      if(this.active.has(key)||this.cache.has(key)||this.failures.has(key))continue;
      if(this.cache.size>=64&&[...this.cache.keys()].every(k=>this.wanted.has(k))){this.failed(key);continue;}
      const controller=new AbortController();
      this.active.set(key,controller);
      void this.request(key,controller);
    }
  }
  private async request(key:string,controller:AbortController){
    let timer:ReturnType<typeof setTimeout>|undefined;
    const current=()=>!this.disposed&&this.active.get(key)===controller;
    try{
      const timeout=new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>{controller.abort();reject(Error('Timeout'));},this.spec.remote!.timeoutMs);
        controller.signal.addEventListener('abort',()=>reject(Error('Aborted')),{once:true});
      });
      const entry=await Promise.race([load(key,this.spec.remote!,controller),timeout]);
      if(!current())return;
      let used=entry.uri.length;
      for(const row of this.cache.values())used+=row.uri.length;
      for(const [old,item] of this.cache){
        if(used<=maxCache&&this.cache.size<64)break;
        if(!this.wanted.has(old)){this.cache.delete(old);used-=item.uri.length;}
      }
      if(used>maxCache||this.cache.size>=64)throw Error('Tile budget');
      this.cache.set(key,entry);
    }catch{if(current())this.failed(key);}
    finally{
      clearTimeout(timer);
      if(current()){this.active.delete(key);this.pump();this.notify();}
    }
  }
}
