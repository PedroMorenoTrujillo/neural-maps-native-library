import {paint} from './presentation.js';
import {pointSymbolPath,isPreparedPointImage,type BubbleScaleDescription,type BubbleScaleTick,createColorScaleSampler,getAreaLayerCategories,getAreaLayerCategoryIndex,getPreparedRouteAvailability,getMapView,describeBubbleScale,describeColorScale,type ColorScale,type MapFrame,type ResolvedMapColorAxis} from '@neural-maps/core';
import type {NativeMapData,NativeMapSelection} from './scene.js';

export interface ColorLegendContext {
  readonly kind:'map'|'axis'|'area'|'tile'|'route'|'point'|'bubble';
  readonly name:string;
  readonly layerId?:string;
  readonly axis?:ResolvedMapColorAxis;
}
export interface ColorLegendRule {
  readonly enabled?:boolean;
  readonly title?:string;
  readonly orientation?:'horizontal'|'vertical';
  readonly tickCount?:number;
  readonly tickValues?:readonly number[];
  readonly formatValue?:(value:number,context:ColorLegendContext)=>string;
  readonly showMissing?:boolean;
  readonly missingLabel?:string;
  readonly page?:number;
  readonly pageSize?:number;
  readonly indicator?:boolean;
  readonly classToggle?:'disabled'|'automatic'|'controlled';
}
export interface LegendAppearance {
  /** Native keys flow outside the plot to leave touch targets unobstructed. */
  readonly position?:'top-left'|'top-right'|'bottom-left'|'bottom-right';
  readonly width?:number;
  readonly maxLegends?:number;
  readonly fontSize?:number;
  readonly background?:string;
  readonly textColor?:string;
  readonly borderColor?:string;
}
export interface ColorLegendOptions extends ColorLegendRule, LegendAppearance {
  readonly regions?:ColorLegendRule|false;
  readonly layers?:Readonly<Record<string,ColorLegendRule|false>>;
  readonly axes?:Readonly<Record<string,ColorLegendRule|false>>;
}
export interface ColorLegendPage {
  readonly id:string;
  readonly context:ColorLegendContext;
  readonly page:number;
  readonly pageCount:number;
  readonly classCount:number;
}
export interface ColorLegendRow {
  readonly text:string;
  readonly color:string;
  readonly index?:number;
  readonly hidden?:boolean;
}
export interface ColorLegendPanel extends ColorLegendPage, ReturnType<typeof legendLayout> {
  readonly title:string;
  readonly testId:string;
  readonly key:string;
  readonly vertical:boolean;
  readonly mode:NonNullable<ColorLegendRule['classToggle']>;
  readonly hidden:readonly number[];
  readonly rows:readonly ColorLegendRow[];
  readonly stops?:readonly {offset:number;color:string}[];
  readonly indicator?:(item:NativeMapSelection)=>{text:string;color:string;index?:number;offset?:number}|undefined;
}

type Source={context:ColorLegendContext;scale?:ColorScale;domain?:readonly [number,number];missing?:boolean};
const own=(record:ColorLegendOptions['layers'],id:string)=>record && Object.hasOwn(record,id)?record[id]:undefined;

export function legendMembers(context:ColorLegendContext) {
  return {regions:context.kind==='map'||!!context.axis?.regions,
    layers:context.axis?.layers??(context.layerId?[context.layerId]:[])};
}

export function panelById(panels:readonly ColorLegendPanel[],id:string) {
  return panels.find(p=>p.id===id || (id==='regions' && p.context.kind==='map'));
}

/** Describe scales from Core's resolved frame domains, never from a viewport sample. */
export function colorPanels(frame:MapFrame,data:NativeMapData,hidden:readonly number[],
  pages:ReadonlyMap<string,number>,format:(n:number)=>string,missingLabel:string):ColorLegendPanel[] {
  if(data.showLegend===false || data.colorLegend===false)return [];
  const rules=data.colorLegend??{}, sources:Source[]=[], panels:ColorLegendPanel[]=[];
  const axes=frame.colorAxes??[], grouped=new Set(axes.flatMap(axis=>axis.layers));
  if(!axes.some(a=>a.regions) && (data.scale || data.data.some(r=>r.value!=null)))
    sources.push({context:{kind:'map',name:data.title},domain:frame.colorDomain,scale:data.scale,missing:frame.missingValueCount>0});
  for(const axis of axes)sources.push({context:{kind:'axis',axis,name:axis.title},domain:axis.domain,scale:axis.scale,
    missing:axis.regions&&frame.missingValueCount>0});
  for(const layer of frame.tileLayers) {
    const source=data.tileLayers?.find(l=>l.id===layer.id);
    if(source?.data.length)sources.push({context:{kind:'tile',layerId:layer.id,name:layer.name},scale:source.colorScale,domain:layer.colorDomain});
  }
  for(const layer of frame.areaLayers) {
    const source=data.areaLayers?.find(l=>l.id===layer.id);
    if(source?.values.length || source?.colorScale)sources.push({context:{kind:'area',layerId:layer.id,name:layer.name},scale:source.colorScale,domain:layer.colorDomain});
  }
  for(const layer of frame.pointLayers)if(layer.colorScale)
    sources.push({context:{kind:layer.type,layerId:layer.id,name:layer.name},scale:layer.colorScale,domain:layer.colorDomain});
  for(const layer of frame.routeLayers)if(layer.colorScale)
    sources.push({context:{kind:'route',layerId:layer.id,name:layer.name},scale:layer.colorScale,domain:layer.colorDomain});

  const layout=legendLayout(rules);
  for(const {context,domain,scale,missing} of sources) {
    if(panels.length>=layout.max)break;
    const {layerId,axis,kind}=context;
    if(layerId && grouped.has(layerId))continue;
    const override=axis?own(rules.axes,axis.id):layerId?own(rules.layers,layerId):rules.regions;
    if(override===false)continue;
    const rule={...rules,...override};
    if(rule.enabled===false)continue;
    const result=describeColorScale(scale,domain??[],{tickCount:rule.tickCount??4,tickValues:rule.tickValues});
    if(result.status!=='ok')throw new RangeError(result.diagnostic.message);
    const description=result.value, classes=description.classes, classCount=classes.length;
    const size=rule.pageSize??Math.max(1,Math.min(100,classCount));
    if(!Number.isInteger(size)||size<1||size>100||!Number.isSafeInteger(rule.page??0)||(rule.page??0)<0)
      throw new RangeError('Expected a non-negative legend page and a page size of 1–100.');
    const id=JSON.stringify([kind,axis?.id??layerId??null]);
    const pageCount=Math.max(1,Math.ceil(classCount/size)), page=Math.min(pages.get(id)??rule.page??0,pageCount-1);
    const members=legendMembers(context);
    const masks=[...(members.regions?[hidden]:[]),...members.layers.map(key=>data.hiddenColorClasses?.layers?.[key]??[])];
    const excluded=Object.freeze((masks[0]??[]).filter(i=>masks.every(mask=>mask.includes(i))));
    const number=(value:number)=>{
      const text=rule.formatValue?rule.formatValue(value,context):format(value);
      if(typeof text!=='string'||text.length>1024)throw new TypeError('Expected a short legend label.');
      return text;
    };
    const rows:ColorLegendRow[]=classes.slice(page*size,(page+1)*size).map(c=>({
      index:c.index,hidden:excluded.includes(c.index),color:c.color,
      text:c.name??((c.from===undefined?'…':number(c.from))+' – '+(c.to===undefined?'…':number(c.to))),
    }));
    for(const tick of description.ticks)rows.push({text:number(tick.value),color:tick.color});
    if(rule.showMissing??missing)rows.push({text:rule.missingLabel??missingLabel,color:description.missingColor});
    if(!rows.length)continue;
    const testId=axis?'map-axis-'+axis.id:!layerId?'map-legend':
      (kind==='point'||kind==='bubble'?'map-colors-':'map-scale-')+layerId;
    // Sample the renderer's scale, never interpolate between the displayed ticks.
    const sampler=rule.indicator?createColorScaleSampler(scale,domain??[]):undefined;
    const indicator=sampler?.status==='ok'?(item:NativeMapSelection)=>{
      if(item.kind==='annotation'||item.kind==='marker'||item.memberIds)return;
      if(item.kind==='region'?!members.regions:!members.layers.includes(item.layerId))return;
      const view=getMapView(frame,item.viewId??'main');
      if(!view)return;
      let value=item.value;
      let label:string|undefined;
      if(item.kind==='point'||item.kind==='route'){
        const layer=(item.kind==='point'?view.pointLayers:view.routeLayers).find(l=>l.id===item.layerId);
        if(!layer?.colorScale)return;
        if(layer.colorKey==='colorValue')value=item.colorValue??null;
        else if(item.kind==='route'){
          const source=data.routeLayers?.find(l=>l.id===item.layerId);
          if(source && getPreparedRouteAvailability(source,item.id)!=='value')return;
        }
      } else if(item.kind==='area') {
        const source=data.areaLayers?.find(l=>l.id===item.layerId);
        const categories=source&&getAreaLayerCategories(source);
        if(source&&categories) {
          value=getAreaLayerCategoryIndex(source,item.id)??null;
          if(value!==null)label=categories.categories[value]?.value;
        }
      }
      if(value==null)return;
      const sample=sampler.value.sample(value);
      if(sample.status!=='ok'||sample.value.availability!=='value')return;
      const {classIndex:index,color}=sample.value;
      if(index!==undefined&&!rows.some(row=>row.index===index&&!row.hidden))return;
      return {color,index,text:label??number(value),
        ...(sample.value.offset===undefined?{}:{offset:sample.value.offset})};
    }:undefined;
    panels.push({id,...layout,indicator,
      stops:indicator&&description.domain&&description.kind==='gradient'?description.stops:undefined,
      context:Object.freeze(context),page,pageCount,classCount,hidden:excluded,
      testId,key:axis?'axis-'+axis.id:layerId?kind+'-'+layerId:'regions',vertical:rule.orientation==='vertical',
      title:rule.title??context.name,mode:rule.classToggle??(kind==='map'?'automatic':'disabled'),rows});
  }
  return panels;
}

/** Offsets and stop colours are resolved by Core, including non-linear scales. */
export function gradientBar(panel:ColorLegendPanel,available:number,id:number,offset?:number){
  if(!panel.stops?.length)return;
  const vertical=panel.vertical;
  const length=vertical?128:Math.floor(Math.min(available,panel.placement?.width??260,260));
  if(!Number.isFinite(length)||length<40)return;
  const width=vertical?24:length,height=vertical?length:24;
  const axis=vertical?'x1="0%" y1="100%" x2="0%" y2="0%"':'x1="0%" y1="0%" x2="100%" y2="0%"';
  const stops=panel.stops.map(s=>'<stop offset="'+s.offset+'" stop-color="'+paint(s.color,'#000000')+'"/>').join('');
  const key='scale'+id;
  const visible=offset!==undefined&&Number.isFinite(offset);
  const position=visible?6+(vertical?1-offset:offset)*(length-12):undefined;
  const cursor=position===undefined?'':vertical
    ?'M2,'+position+'h19 M1,'+(position-4)+'l5,4 -5,4Z'
    :'M'+position+',2v19 M'+(position-4)+',1l4,5 4,-5Z';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'">'+
    '<defs><linearGradient id="'+key+'" '+axis+'>'+stops+'</linearGradient></defs>'+
    '<rect x="6" y="6" width="'+(width-12)+'" height="'+(height-12)+'" fill="url(#'+key+')"/>'+
    (cursor?'<path d="'+cursor+'" stroke="#ffffff" stroke-width="4" fill="none"/>'+
      '<path d="'+cursor+'" stroke="#16344a" stroke-width="1.5" fill="#16344a"/>':'')+'</svg>';
  return {svg,width,height,position};
}

function legendLayout(rules:LegendAppearance) {
  const max=rules.maxLegends??Infinity;
  if(rules.maxLegends!==undefined && (!Number.isSafeInteger(max)||max<1))
    throw new RangeError('Expected a positive legend count.');
  const fontSize=rules.fontSize??15;
  if(!Number.isFinite(fontSize)||fontSize<1||fontSize>128)throw new RangeError('Expected legend text size of 1–128.');
  const textStyle=rules.fontSize!==undefined||rules.textColor!==undefined
    ?{color:paint(rules.textColor,'#16344a'),fontSize}:undefined;
  const boxStyle=rules.background!==undefined||rules.borderColor!==undefined
    ?{backgroundColor:paint(rules.background,'transparent'),borderColor:paint(rules.borderColor,'transparent'),borderWidth:rules.borderColor?1:0}:undefined;
  const {position,width}=rules;
  if(position!==undefined&&!['top-left','top-right','bottom-left','bottom-right'].includes(position))
    throw new RangeError('Expected a legend corner.');
  if(width!==undefined&&(!Number.isFinite(width)||width<80||width>1400))
    throw new RangeError('Expected legend width of 80–1400.');
  const placement=position||width!==undefined?{
    alignSelf:position?.endsWith('right')?'flex-end' as const:'flex-start' as const,
    maxWidth:'100%' as const,...(width===undefined?{}:{width}),
  }:undefined;
  return {max,above:!!position?.startsWith('top'),placement,boxStyle,textStyle};
}

/** Core owns both magnitude sizing and contour rotation. Keep the same glyph in exports. */
function sizeTick(scale:BubbleScaleDescription,t:BubbleScaleTick,text:string) {
  const {symbol,rotation,strokeWidth,opacity}=scale;
  const path=isPreparedPointImage(symbol)?'':pointSymbolPath(symbol,t.radius,rotation);
  const half=Math.ceil(t.radius*Math.SQRT2+strokeWidth/2+1);
  const side=half*2;
  const appearance=' fill="'+paint(t.color,'#45647b')+'" fill-opacity="'+opacity+'" stroke="'+paint(scale.stroke,'#ffffff')+'" stroke-width="'+strokeWidth+'"';
  const glyph=path&&symbol!=='circle'?'<path d="'+path+'" fill-rule="evenodd"'+appearance+'/>':'<circle cx="0" cy="0" r="'+t.radius+'"'+appearance+'/>';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+side+' '+side+'"><g transform="translate('+half+','+half+')">'+glyph+'</g></svg>';
  return {...t,text,side,svg,glyph};
}

export interface BubbleLegendContext {
  readonly layerId:string;
  readonly name:string;
  readonly viewId:'main';
  readonly viewName:string;
}
export interface BubbleLegendRule {
  readonly enabled?:boolean;
  readonly title?:string;
  readonly tickCount?:number;
  readonly tickValues?:readonly number[];
  readonly formatValue?:(value:number,context:BubbleLegendContext)=>string;
}
export interface BubbleLegendOptions extends BubbleLegendRule, LegendAppearance {
  readonly orientation?:'horizontal'|'vertical';
  readonly layers?:Readonly<Record<string,BubbleLegendRule|false>>;
}

export function bubblePanels(data:NativeMapData,size:{width:number;height:number}|undefined,format:(value:number)=>string) {
  const options=data.bubbleLegend;
  const result=new Map<string,{title:string;vertical:boolean;layout:ReturnType<typeof legendLayout>;sizes:ReturnType<typeof sizeTick>[]}>();
  if(data.showLegend===false||options===false)return result;
  const layout=legendLayout(options??{});
  for(const layer of data.pointLayers??[]) {
    if(result.size>=layout.max)break;
    if(layer.type!=='bubble'||data.hiddenLayers?.includes(layer.id))continue;
    const override=options?.layers&&Object.hasOwn(options.layers,layer.id)?options.layers[layer.id]:undefined;
    if(override===false)continue;
    const rule={...options,...override};
    if(rule.enabled===false)continue;
    const context:BubbleLegendContext={layerId:layer.id,name:layer.name,viewId:'main',viewName:data.title};
    const scale=describeBubbleScale(layer,{...size,tickCount:rule.tickCount??3,tickValues:rule.tickValues});
    if(scale.status!=='ok')throw new RangeError(scale.diagnostic.message);
    const sizes=scale.value.ticks.map(t=>{
      const text=rule.formatValue?rule.formatValue(t.value,context):format(t.value);
      if(typeof text!=='string'||text.length>1024)throw new TypeError('Expected a short bubble label.');
      return sizeTick(scale.value,t,text);
    });
    result.set(layer.id,{layout,title:rule.title??layer.name,vertical:rule.orientation==='vertical',sizes});
  }
  return result;
}
