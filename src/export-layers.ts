import type {MapFrame,MapDrawTarget,MapResult} from '@neural-maps/core';

export interface NativeExportLayerSettings {
  readonly position?:'overlay'|'geometry'|'screen'|'foreground';
  readonly viewId?:string;
  readonly target?:MapDrawTarget;
  readonly placement?:'before'|'after';
  readonly replaceAreaLayer?:string;
}
export type NativeExportSerializer=(frame:MapFrame,namespace:string)=>MapResult<string>;
type Owner={serialize:NativeExportSerializer;settings:Required<Pick<NativeExportLayerSettings,'position'|'viewId'|'placement'>>&Pick<NativeExportLayerSettings,'target'|'replaceAreaLayer'>};

function identity(value:unknown,limit=2048):asserts value is string {
  if(typeof value!=='string'||!value||value.length>limit)throw new TypeError('Expected a bounded nonempty ID.');
}
function checkSettings(input:NativeExportLayerSettings):Owner['settings'] {
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>!['position','viewId','target','placement','replaceAreaLayer'].includes(k)))
    throw new TypeError('Unknown export layer settings.');
  const {position='overlay',viewId='main',placement='after',replaceAreaLayer}=input;
  identity(viewId);
  if(!['overlay','geometry','screen','foreground'].includes(position)||!['before','after'].includes(placement))
    throw new TypeError('Invalid export phase or placement.');
  if(replaceAreaLayer!==undefined)identity(replaceAreaLayer);
  const target=input.target??(replaceAreaLayer?{kind:'area' as const,layerId:replaceAreaLayer}:undefined);
  if((input.placement!==undefined&&!target)||(target&&position!=='geometry'))
    throw new TypeError('Layer slots require a geometry target.');
  if(target) {
    const layered=['tile','area','route','point','raster'].includes(target.kind);
    if(!layered&&!['source','labels','markers'].includes(target.kind) || layered!==('layerId' in target))
      throw new TypeError('Unknown drawing target.');
    if('layerId' in target)identity(target.layerId);
    if(replaceAreaLayer&&(target.kind!=='area'||target.layerId!==replaceAreaLayer))
      throw new TypeError('An area replacement must match its target.');
  }
  return {position,viewId,placement,replaceAreaLayer,target:target&&Object.freeze({...target})};
}

// Trusted callbacks only. Restrict fragments to self-contained, passive drawing
// primitives. Do not mount returned markup inside the native component.
const tags=new Set('g path rect line polyline polygon circle ellipse text tspan title desc defs clipPath linearGradient radialGradient stop'.split(' '));
const attrs=new Set(('id x y x1 y1 x2 y2 dx dy cx cy r rx ry fx fy width height d points transform opacity fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray stroke-dashoffset text-anchor font-family font-weight font-style font-size dominant-baseline clip-path clip-rule offset stop-color stop-opacity gradientUnits gradientTransform').split(' '));
function checkFragment(value:string,namespace:string) {
  const stack:string[]=[];
  const fail=()=>{throw new TypeError('Expected a passive self-contained SVG fragment with namespaced IDs.');};
  const token=/<(\/?)([A-Za-z]+)((?:\s+[A-Za-z-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  let start=0;
  while(start<value.length) {
    const next=value.indexOf('<',start);
    if(!stack.length&&value.slice(start,next<0?undefined:next).trim())fail();
    if(next<0)break;
    token.lastIndex=next;
    const match=token.exec(value);
    if(!match)return fail();
    const [,closing,tag,attributes,single]=match;
    if(!tags.has(tag))fail();
    if(closing) {
      if(attributes||single||stack.pop()!==tag)fail();
    } else {
      const seen=new Set<string>();
      for(const row of attributes.matchAll(/([A-Za-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        const name=row[1],v=row[2]??row[3];
        if(!attrs.has(name)||seen.has(name)||/[&\\\u0000-\u001f]/.test(v))fail();
        seen.add(name);
        if(name==='id'&&!v.startsWith(namespace+'-'))fail();
        if(/[()]/.test(v)&&name!=='transform'&&name!=='gradientTransform'&&
           !(v.startsWith('url(#'+namespace+'-')&&/^url\(#[\w.-]+\)$/.test(v))&&
           !/^rgba?\([\d.,% ]+\)$/.test(v))fail();
      }
      if(!single)stack.push(tag);
      if(stack.length>64)fail();
    }
    start=token.lastIndex;
  }
  if(stack.length)fail();
}
export const slotKey=(target:MapDrawTarget)=>'layerId' in target?target.kind+'-'+target.layerId:target.kind;

export class ViewFragments {
  private readonly slots=new Map<string,{before:string[];after:string[];replace:boolean}>();
  readonly geometry:string[]=[];
  readonly screen:string[]=[];
  readonly foreground:string[]=[];
  get targeted(){return this.slots.size>0;}
  add(key:string,placement:'before'|'after',value:string,replace:boolean) {
    const slot=this.slots.get(key)??{before:[],after:[],replace:false};
    slot[placement].push(value);
    slot.replace ||= replace;
    this.slots.set(key,slot);
  }
  wrap(key:string,content:string) {
    const slot=this.slots.get(key);
    return slot?slot.before.join('')+(slot.replace?'':content)+slot.after.join(''):content;
  }
}
export interface ExportFragments {
  readonly byView:Map<string,ViewFragments>;
  readonly overlay:string[];
}
let sequence=0;
export class ExportRegistry {
  private readonly owners=new Map<string,Owner>();
  private revision=0;
  private disposed=false;
  private active=false;
  register(id:string,serialize:NativeExportSerializer,settings:NativeExportLayerSettings={}) {
    identity(id,256);
    if(this.disposed||typeof serialize!=='function'||this.owners.has(id)||this.owners.size>=128)
      throw new TypeError('Export layers need unique IDs, a callback and a live owner (maximum 128).');
    const entry={serialize,settings:checkSettings(settings)};
    this.owners.set(id,entry);
    this.revision++;
    return ()=>{
      if(this.owners.get(id)!==entry)return;
      this.owners.delete(id);
      this.revision++;
    };
  }
  destroy() {this.disposed=true;this.owners.clear();this.revision++;}
  collect(frame:MapFrame,current:()=>boolean):ExportFragments|undefined {
    if(this.active||this.disposed)throw Error('Recursive or disposed map export.');
    if(!this.owners.size)return;
    const revision=this.revision;
    const views=new Map<string,MapFrame>([['main',frame],...frame.insets.map(i=>[i.id,i.frame] as const)]);
    const byView=new Map<string,ViewFragments>(),overlay:string[]=[];
    const namespace='native-map-'+(++sequence);
    this.active=true;
    try {
      let index=0,total=0;
      for(const {settings,serialize} of [...this.owners.values()]) {
        const {target,placement,replaceAreaLayer,viewId,position}=settings;
        const view=views.get(viewId);
        if(position!=='overlay'&&!view)continue;
        if(target&&!view?.stack.some(slot=>slotKey(slot.target)===slotKey(target)))continue;
        if(replaceAreaLayer&&!view?.areaLayers.some(l=>l.id===replaceAreaLayer))continue;
        const prefix=namespace+'-extension-'+index++;
        const result=serialize(frame,prefix);
        if(revision!==this.revision||!current())throw Error('Map changed during SVG export.');
        if(result?.status==='invalid')throw Error(result.diagnostic.message);
        if(result?.status!=='ok'||typeof result.value!=='string')throw new TypeError('Invalid SVG export result.');
        const value=result.value;
        if(!value)continue;
        total+=value.length;
        if(total>32_000_000)throw RangeError('SVG extension budget exceeded.');
        checkFragment(value,prefix);
        if(position==='overlay')overlay.push(value);
        else {
          const output=byView.get(viewId)??new ViewFragments();
          byView.set(viewId,output);
          if(target)output.add(slotKey(target),placement,value,!!replaceAreaLayer);
          else output[position].push(value);
        }
      }
      return {byView,overlay};
    } finally {this.active=false;}
  }
}
