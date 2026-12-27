import type {NativeMapSelection} from './scene.js';
import {paint} from './presentation.js';

export interface NativeTooltipContent {title?:string;lines:readonly string[]}
export type NativeTooltipFormatter=(item:NativeMapSelection)=>string|NativeTooltipContent|null|false;
export interface NativeTooltipRule {
  formatter?:NativeTooltipFormatter;
  nullFormatter?:NativeTooltipFormatter;
}
export interface NativeTooltipOptions extends NativeTooltipRule {
  enabled?:boolean;
  touch?:boolean;
  maxWidth?:number;
  background?:string;
  color?:string;
  kinds?:Partial<Record<NativeMapSelection['kind']|'cluster',NativeTooltipRule>>;
  layers?:Readonly<Record<string,NativeTooltipRule>>;
}

export function tooltipStyle(options?:NativeTooltipOptions) {
  const width=options?.maxWidth;
  return {color:paint(options?.color,'#ffffff'),backgroundColor:paint(options?.background,'#123249'),
    ...(width!==undefined&&width>=48&&width<=4096?{maxWidth:width}:{})};
}

export function tooltipContent(item:NativeMapSelection,options:NativeTooltipOptions|undefined,
    fallback:()=>string,onError:(error:unknown)=>void) {
  const layer='layerId' in item && options?.layers && Object.hasOwn(options.layers,item.layerId)
    ? options.layers[item.layerId]:undefined;
  const kind=options?.kinds?.[item.memberIds?'cluster':item.kind];
  try {
    for(const rule of [layer,kind,options]){
      const format=(item.value===null?rule?.nullFormatter:undefined)??rule?.formatter;
      if(!format)continue;
      const result=format(item);
      if(!result)return;
      if(typeof result==='string')return result.slice(0,4096);
      if(Array.isArray(result.lines)&&result.lines.length<=64&&result.lines.every(v=>typeof v==='string')&&
          (result.title===undefined||typeof result.title==='string')){
        const text=[result.title,...result.lines].filter(Boolean).join('\n').slice(0,4096);
        if(text)return text;
      }
    }
    const value=fallback();
    return typeof value==='string'?value.slice(0,4096):undefined;
  } catch(error) {
    onError(error);
    return item.name;
  }
}
