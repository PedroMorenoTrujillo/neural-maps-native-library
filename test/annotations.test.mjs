import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMap} from '@neural-maps/core';
import {prepareAnnotationLayer,getMapAnnotations,readAnnotationsJson} from '../dist/annotations.js';
import {applyAnnotationEdit,proposeAnnotationEdit} from '../dist/annotation-edit.js';
import {layout,renderMapSvg,resolveReference,targetAt} from '../dist/scene.js';
import {annotationsJson} from '../dist/exports.js';
import {containsShape,shapeDrawing} from '../dist/annotation-drawing.js';

const ok=result=>{
  assert.equal(result.status,'ok',result.diagnostic?.message);
  return result.value;
};
const map=ok(prepareMap({type:'Feature',id:'base',properties:{},geometry:{type:'Polygon',
  coordinates:[[[-10,-10],[10,-10],[10,10],[-10,10],[-10,-10]]]}},
  {source:{title:'Synthetic',url:'https://example.org/',version:'1',license:'MIT',attribution:'Test'}}));
const at=(x,y)=>({type:'pixel',x,y});
const style={fill:'#77aabb',stroke:'#164567',opacity:.8,strokeWidth:2,dash:[4,3]};
const rows=[
  {kind:'circle',id:'pin',anchor:at(48,42),radius:12,style},
  {kind:'rectangle',id:'box',anchor:at(80,40),width:40,height:30,radius:12,style},
  {kind:'polyline',id:'line',anchors:[at(20,120),at(60,150),at(20,180)],style},
  {kind:'polygon',id:'zone',anchors:[at(90,120),at(170,120),at(130,180)],style},
  {kind:'label',id:'title',anchor:at(180,110),text:'North & <west>\nSouth',offset:{x:18,y:-16},
    fontFamily:'A"B',color:'#003355',padding:8,radius:4,fontSize:13,connector:true,style},
];
const layer=ok(prepareAnnotationLayer(rows,{id:'notes'}));
const data={map,data:[],title:'Atlas',annotationLayers:[layer]};
const frame=ok(layout(data,360,240,0));
const list=ok(getMapAnnotations(frame,data)).items;
test('all five Web shapes round-trip normalized text, offsets, colors, dashes and alignment',()=>{
  const text=annotationsJson(data);
  const copy=ok(readAnnotationsJson(text));
  assert.deepEqual(copy,[layer]);
  assert.equal(annotationsJson({...data,annotationLayers:copy}),text);
  assert.ok(Object.isFrozen(copy[0].annotations[3].style.dash));
  const svg=renderMapSvg(frame,undefined,data);
  assert.match(svg,/North &amp; &lt;west&gt;/);
  assert.match(svg,/A&quot;B/);
  assert.match(svg,/stroke-dasharray="4 3"/);
  assert.doesNotMatch(svg,/<west>/);
  assert.deepEqual(shapeDrawing(frame,list[4],false,false).texts.map(t=>t.text),['North & <west>','South']);
});

test('pick actual geometry, respect transparent corners, disabled items and layer order',()=>{
  for(const [i,x,y,inside] of [[0,48,42,true],[0,59,53,false],[1,81,41,false],[1,95,54,true],
      [2,40,135,true],[2,22,148,false],[3,130,130,true],[3,95,175,false],[4,199,80,true]]){
    assert.equal(containsShape(frame,list[i],{x,y}),inside,rows[i].id+' '+x+','+y);
  }
  const upper=ok(prepareAnnotationLayer([rows[0]],{id:'upper'}));
  const d={...data,annotationLayers:[layer,upper]};
  const ref=targetAt(frame,at(48,42),undefined,d);
  assert.equal(ref.layerId,'upper');
  assert.equal(resolveReference(frame,ref,[],d).annotation.source,upper.annotations[0]);
  assert.equal(resolveReference(frame,{...ref,layerId:'missing'},[],d),undefined);
  assert.notEqual(targetAt(frame,at(48,42),undefined,{...d,interaction:{annotations:{selection:false}}})?.kind,'annotation');
  const muted=ok(prepareAnnotationLayer([{...rows[0],interactive:false}],{id:'upper'}));
  assert.equal(targetAt(frame,at(48,42),undefined,{...d,annotationLayers:[layer,muted]}).layerId,'notes');
  assert.equal(resolveReference(frame,ref,[],{annotationLayers:[muted]}),undefined);
});

test('map anchors reproject while screen anchors remain at the same native pixels',()=>{
  const mixed=ok(prepareAnnotationLayer([rows[0],{...rows[0],id:'geo',anchor:{type:'coordinate',coordinate:[4,2]}}]));
  const plan=f=>ok(getMapAnnotations(f,{annotationLayers:[mixed]})).items;
  const a=plan(frame),b=plan(ok(layout(data,270,440,22)));
  assert.deepEqual(a[0].ellipse,b[0].ellipse);
  assert.notEqual(a[1].ellipse.cx,b[1].ellipse.cx);
  const bad={...rows[3],anchors:[at(0,0),at(1,1),{type:'region',id:'base'}]};
  assert.equal(prepareAnnotationLayer([bad]).status,'invalid');
});

test('one vertex or whole-shape proposals undo exactly and reject stale edits',()=>{
  let layers=[layer],disposed=false;
  const board={getData:()=>map,getFrame:()=>frame,getAnnotationLayers:()=>layers,isDestroyed:()=>disposed,
    setAnnotationLayers:next=>{layers=next;return {status:'ok',value:frame};}};
  const target={kind:'anchor',index:1};
  const {proposal}=ok(proposeAnnotationEdit(board,list[3],target,{x:6,y:-3}));
  assert.equal(layers[0],layer);
  ok(applyAnnotationEdit(board,proposal));
  assert.deepEqual(layers[0].annotations[3].anchors[1].offset,{x:6,y:-3});
  assert.deepEqual(layers[0].annotations[3].anchors[0],rows[3].anchors[0]);
  assert.equal(layers[0].annotations[0],layer.annotations[0]);
  assert.equal(applyAnnotationEdit(board,proposal).status,'invalid');
  ok(applyAnnotationEdit(board,proposal,'undo'));
  assert.equal(layers[0].annotations[3],layer.annotations[3]);
  const move=ok(proposeAnnotationEdit(board,list[0],{kind:'annotation'},{x:-999,y:0}));
  assert.equal(move.proposal.delta.x,-48);
  assert.equal(applyAnnotationEdit({...board},move.proposal).status,'invalid');
  disposed=true;
  assert.equal(applyAnnotationEdit(board,move.proposal).status,'invalid');
});

test('invalid input, duplicate identities, fabricated layers and excessive imports are rejected',()=>{
  for(const row of [{...rows[0],radius:-1},{...rows[4],style:{fill:'url(bad)'}},{...rows[3],anchors:[]},
    {...rows[1],style:{dash:[-3]}},{...rows[0],interactive:1}])assert.equal(prepareAnnotationLayer([row]).status,'invalid');
  assert.equal(prepareAnnotationLayer([rows[0],rows[0]]).status,'invalid');
  assert.equal(getMapAnnotations(frame,{annotationLayers:[{...layer}]}).status,'invalid');
  const text=annotationsJson(data);
  for(const payload of ['{','{}',text.replace('#77aabb','url(bad)'),JSON.stringify({...JSON.parse(text),layers:[layer,layer]})])
    assert.equal(readAnnotationsJson(payload).status,'invalid');
  assert.equal(readAnnotationsJson(text,{maxCharacters:20}).status,'invalid');
});
