import type {NativeMapTarget} from './scene.js';

type Kind='point'|'bubble'|'cluster'|'route'|'tile';
type State='hover'|'selected'|'inactive';
export interface NativeItemPaintStyle {
  fill?:string;
  stroke?:string;
  strokeWidth?:number;
  fillOpacity?:number;
  opacity?:number;
}
export interface NativeItemPaint extends NativeItemPaintStyle {
  states?:Readonly<Partial<Record<State,NativeItemPaintStyle>>>;
}
type Rules=Readonly<Record<string,NativeItemPaint>>;
export interface NativeItemAppearance {
  kinds?:Readonly<Partial<Record<Kind,NativeItemPaint>>>;
  classes?:Rules;
  layers?:Readonly<Record<string,{
    style?:NativeItemPaint;
    classes?:Rules;
    classNames?:Readonly<Record<string,string>>;
    items?:Rules;
  }>>;
  inactiveOpacity?:number;
  inactiveWhen?:'hover'|'selection'|'both';
}

export interface PaintContext {
  itemAppearance?:NativeItemAppearance;
  hoveredItem?:NativeMapTarget;
  selectedItem?:NativeMapTarget;
  paintView?:string;
}

function own<T>(rows:Readonly<Record<string,T>>|undefined,id:string):T|undefined {
  return rows&&Object.hasOwn(rows,id)?rows[id]:undefined;
}
function merge(out:NativeItemPaintStyle,rule?:NativeItemPaintStyle){
  if(!rule)return;
  for(const key of ['fill','stroke'] as const){
    const value=rule[key];
    if(typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value))out[key]=value;
  }
  for(const key of ['opacity','fillOpacity','strokeWidth'] as const){
    const value=rule[key];
    if(value!==undefined&&Number.isFinite(value)&&value>=0&&value<=(key==='strokeWidth'?64:1))out[key]=value;
  }
}

// Only paint changes. Core still supplies the exact glyphs, IDs and hit targets.
export function itemPaint(context:PaintContext,kind:Kind,layerId:string,id:string,target?:NativeMapTarget) {
  const look=context.itemAppearance;
  if(!look)return;
  const layer=own(look.layers,layerId);
  const names=own(layer?.classNames,id);
  const tokens=typeof names==='string'?names.split(/\s+/).filter(Boolean).map(s=>s.replace(/^nm-style-/,'')):[];
  const rules=[look.kinds?.[kind],...tokens.map(key=>own(look.classes,key)),
    layer?.style,...tokens.map(key=>own(layer?.classes,key)),own(layer?.items,id)];
  const hover=context.hoveredItem,selection=hover?context.selectedItem:target;
  const matches=(item?:NativeMapTarget)=>item&&'layerId' in item&&item.layerId===layerId&&
    item.kind===(kind==='bubble'||kind==='cluster'?'point':kind)&&item.id===id&&
    (item.viewId??'main')===(context.paintView??'main');
  const inactive=(hover&&look.inactiveWhen!=='selection')||(selection&&look.inactiveWhen!=='hover');
  const state=matches(selection)?'selected':matches(hover)?'hover':inactive?'inactive':undefined;
  const result:NativeItemPaintStyle={};
  for(const rule of rules)merge(result,rule);
  if(state==='inactive'&&look.inactiveOpacity!==undefined)
    merge(result,{opacity:(result.opacity??1)*look.inactiveOpacity});
  if(state)for(const rule of rules)merge(result,rule?.states?.[state]);
  return result;
}
