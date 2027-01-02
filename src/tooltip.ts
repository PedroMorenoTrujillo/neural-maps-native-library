import {queryMapItems,pixelToSourceCoordinate,type XY,type MapFrame,type MapQueryOptions,type MapQueryResult,type Position} from '@neural-maps/core';
import {allows,type MapInteractionOptions,type NativeMapSelection} from './scene.js';
import type {NativeTooltipPosition} from './tooltip-placement.js';
import {paint} from './presentation.js';

export interface NativeTooltipRun {
  text:string;
  color?:string;
  fontSize?:number;
  fontWeight?:'normal'|'bold';
  fontStyle?:'normal'|'italic';
}
export type NativeTooltipText=string|{runs:readonly NativeTooltipRun[]};
export interface NativeTooltipContent {title?:NativeTooltipText;lines:readonly NativeTooltipText[]}
export type NativeTooltipValue=string|NativeTooltipContent|null|false;
export type NativeTooltipFormatter=(item:NativeMapSelection)=>NativeTooltipValue;
export interface NativeTooltipRule {
  formatter?:NativeTooltipFormatter;
  nullFormatter?:NativeTooltipFormatter;
}
export interface NativeSharedTooltip extends Omit<MapQueryResult,'coordinateSpace'> {
  readonly primary:MapQueryResult['items'][number]|undefined;
  readonly coordinateSpace:MapQueryResult['coordinateSpace']|'grid';
  readonly coordinate?:Position;
  readonly sourceCoordinate?:Position;
  readonly source:MapFrame['source'];
  readonly pixel:XY;
  readonly limit:number;
}
export interface NativeTooltipOptions extends NativeTooltipRule, NativeTooltipPosition {
  enabled?:boolean;
  touch?:boolean;
  maxWidth?:number;
  background?:string;
  color?:string;
  shared?:boolean|MapQueryOptions;
  sharedFormatter?:(context:NativeSharedTooltip)=>NativeTooltipValue;
  kinds?:Partial<Record<NativeMapSelection['kind']|'cluster',NativeTooltipRule>>;
  layers?:Readonly<Record<string,NativeTooltipRule>>;
}

/** Identify a selected item across equivalent data refreshes, not camera frames. */
export function tooltipSelectionKey(item:NativeMapSelection):string {
  return JSON.stringify([item.path,item.kind,item.id,item.viewId??'main',
    'layerId' in item?item.layerId??null:null]);
}

export function tooltipStyle(options?:NativeTooltipOptions) {
  const width=options?.maxWidth;
  return {color:paint(options?.color,'#ffffff'),backgroundColor:paint(options?.background,'#123249'),
    ...(width!==undefined&&width>=48&&width<=4096?{maxWidth:width}:{})};
}

// Ask Core to exclude disabled layers before limiting or ordering hits.
export function sharedTooltip(frame:MapFrame,pixel:XY,options:MapQueryOptions={},rules?:MapInteractionOptions,regions=true):NativeSharedTooltip|undefined {
  if(rules?.tracking===false||rules?.tooltip===false)return;
  const excluded=Object.keys(rules?.layers??{}).filter(layerId=>!allows(rules,{kind:'point',layerId},'tooltip'));
  const kinds=regions&&allows(rules,{kind:'region'},'tooltip')?options.kinds:
    (options.kinds??['point','bubble','cluster','route','tile','area','marker'] as const).filter(k=>k!=='region');
  if(!Array.isArray(kinds)&&kinds!==undefined || kinds?.length===0)return;
  const filterItems=!!rules?.markers||!!rules?.regions?.items||Object.values(rules?.layers??{}).some(rule=>rule.items);
  const limit=options.maxItems??16;
  if(!Number.isInteger(limit)||limit<1||limit>256)return;
  const result=queryMapItems(frame,pixel.x,pixel.y,{...options,kinds,maxItems:filterItems?256:limit,
    excludeLayers:excluded.length?[...new Set([...(options.excludeLayers??[]),...excluded])]:options.excludeLayers});
  if(result.status!=='ok'||!result.value.items.length)return;
  const {viewId}=result.value;
  const matches=filterItems?result.value.items.filter(i=>allows(rules,{
    kind:i.kind==='marker'||i.kind==='region'||i.kind==='area'||i.kind==='route'||i.kind==='tile'?i.kind:'point',
    layerId:i.layerId,id:i.id,
  },'tooltip')):result.value.items;
  if(!matches.length)return;
  const items=Object.freeze(matches.slice(0,limit).map(i=>i.aggregate?Object.freeze({...i,sourceValue:undefined}):i));
  const primary=items[0],space=primary.coordinateSpace;
  const sourceCoordinate=space==='grid'?primary.sourceCoordinate:
    viewId?pixelToSourceCoordinate(frame,pixel.x,pixel.y,viewId):undefined;
  return Object.freeze({...result.value,items,primary,pixel:Object.freeze({x:pixel.x,y:pixel.y}),source:frame.source,
    coordinateSpace:space,sourceCoordinate,coordinate:space==='geographic'?sourceCoordinate:undefined,
    limit,truncated:result.value.truncated||matches.length>limit}) satisfies NativeSharedTooltip;
}

export function tooltipBlock(value:NativeTooltipValue) {
  if(!value)return;
  if(typeof value==='string')return {text:value.slice(0,4096),lines:[]};
  if(!Array.isArray(value.lines)||value.lines.length>64)return;
  let budget=4096,count=0;
  const lines:NativeTooltipRun[][]=[];
  for(const row of [value.title,...value.lines]){
    if(row===undefined)continue;
    const runs=typeof row==='string'?[{text:row}]:row?.runs;
    if(!Array.isArray(runs)||runs.length>128)return;
    const result:NativeTooltipRun[]=[];
    for(const run of runs){
      if(typeof run?.text!=='string'||++count>256)return;
      budget-=run.text.length;
      if(budget<0)return;
      if(!run.text)continue;
      result.push({text:run.text,color:/^#[0-9a-f]{6}$/i.test(run.color)?run.color:undefined,
        fontSize:Number.isFinite(run.fontSize)&&run.fontSize>=10&&run.fontSize<=48?run.fontSize:undefined,
        fontWeight:run.fontWeight==='bold'?'bold':'normal',fontStyle:run.fontStyle==='italic'?'italic':'normal'});
    }
    if(result.length)lines.push(result);
  }
  if(!lines.length)return;
  const text=lines.map(runs=>runs.map(r=>r.text).join('')).join('\n');
  return {text,lines};
}

export function formatTooltipBlock(item:NativeMapSelection,options:NativeTooltipOptions|undefined,
    fallback:()=>string,onError:(error:unknown)=>void,shared?:NativeSharedTooltip,format=String as (n:number)=>string) {
  const layer='layerId' in item && item.layerId!==undefined && options?.layers && Object.hasOwn(options.layers,item.layerId)
    ? options.layers[item.layerId]:undefined;
  const kind=options?.kinds?.[item.memberIds?'cluster':item.kind];
  try {
    if(shared){
      if(options?.sharedFormatter)return tooltipBlock(options.sharedFormatter(shared));
      return tooltipBlock({lines:shared.items.map(row=>row.name+(row.value===null?'':' · '+format(row.value)))});
    }
    for(const rule of [layer,kind,options]){
      const formatter=(item.value===null?rule?.nullFormatter:undefined)??rule?.formatter;
      if(formatter)return tooltipBlock(formatter(item));
    }
    return tooltipBlock(fallback());
  }catch(error){
    onError(error);
    return tooltipBlock(item.name);
  }
}

export function tooltipContent(...args:Parameters<typeof formatTooltipBlock>) {
  return formatTooltipBlock(...args)?.text;
}
