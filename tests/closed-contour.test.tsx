import {expect,test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createClosedContour} from '../src/closed-contour';
import {joinItems} from '../src/join';
import {segments,trimShape,at,distance} from '../src/geometry';
import {documentOf,newLayout,parseDrawing,toDxf,type Shape,type Point,type BaseShape,type ArcShape} from '../src/model';
import {contourFromItem,withViewportContour,viewportContains} from '../src/viewports';
import {ArchitectureToolbar} from '../src/architecture';
import {resolveCommand} from '../src/drafting';
import {toolHelp} from '../src/tool-help';
import {cursorMode} from '../src/cursor';

const base:BaseShape={id:'boundary',a:{x:0,y:0},b:{x:0,y:0},color:'#112233',layerId:'0'};
const line=(id:string,a:Point,b:Point):Shape=>({...base,id,type:'line',a,b});
const box=[line('a',{x:0,y:0},{x:100,y:0}),line('b',{x:100,y:60},{x:100,y:0}),line('c',{x:0,y:60},{x:100,y:60}),line('d',{x:0,y:0},{x:0,y:60})];
const create=(items:Shape[])=>createClosedContour(items,items.map(s=>s.id),base);
function* permutations<T>(xs:T[]):Generator<T[]>{if(!xs.length){yield [];return;}for(let i=0;i<xs.length;i++)for(const rest of permutations(xs.filter((_,j)=>i!==j)))yield[xs[i],...rest];}

test('unordered and reversed objects form one closed polyline without changing sources',()=>{
 const snapshot=structuredClone(box);
 for(const input of permutations(box)){
  const contour=create(input);expect(contour.type).toBe('polyline');expect(contour.closed).toBe(true);expect(contour.id).toBe('boundary');expect(contour.nodes).toHaveLength(4);
  const parts=segments(contour);for(let i=0;i<parts.length;i++)expect(distance(parts[i].b,parts[(i+1)%parts.length].a)).toBeLessThan(1e-6);
 }
 expect(box).toEqual(snapshot);
});
test('two overlapping circles trimmed on the inside produce an exact two-lobed boundary and usable viewport',()=>{
 const left:Shape={...base,id:'left',type:'circle',a:{x:-40,y:0},b:{x:10,y:0}},right:Shape={...base,id:'right',type:'circle',a:{x:40,y:0},b:{x:90,y:0}};
 const sources=[...trimShape(left,[right],{x:10,y:0}),...trimShape(right,[left],{x:-10,y:0})];
 const contour=create(sources);expect(contour.closed).toBe(true);
 const parts=segments(contour);expect(parts.every(s=>s.kind==='arc'&&Math.abs(s.radius-50)<1e-6)).toBe(true);
 // TRIM may split a circle into several exact arcs; the total outer sweep is preserved.
 expect(parts.reduce((sum,s)=>sum+(s.kind==='arc'?Math.abs(s.sweep):0),0)).toBeCloseTo(2*(2*Math.PI-2*Math.acos(.8)),8);
 const v=withViewportContour({...base,id:'v',type:'viewport',center:{x:0,y:0},denominator:1,locked:false,printBorder:false},contourFromItem(contour));
 expect(viewportContains(v,{x:-40,y:0})).toBe(true);expect(viewportContains(v,{x:40,y:0})).toBe(true);expect(viewportContains(v,{x:0,y:45})).toBe(false);
 const doc=documentOf('Test',[],[{...newLayout('p','Plan'),items:[...sources,contour,v]}]);expect(parseDrawing(JSON.stringify(doc))).toEqual(doc);
});
test('reversing a major arc preserves its curved shape rather than replacing it with a chord',()=>{
 const top={x:0,y:-30},bottom={x:0,y:30};
 const arcs:ArcShape[]=[{...base,id:'left',type:'arc',a:top,b:bottom,bulge:-3},{...base,id:'right',type:'arc',a:top,b:bottom,bulge:3}];
 const result=create(arcs);expect(result.nodes).toHaveLength(2);expect(result.nodes.every(n=>Math.abs(n.bulge!)===3)).toBe(true);
 expect(segments(result).map(s=>at(s,.5).x).sort((a,b)=>a-b)).toEqual([-90,90]);
});
test('rectangles, circles and closed or mixed open polylines can be copied as closed contours',()=>{
 const rect:Shape={...base,id:'rect',type:'rect',a:{x:0,y:0},b:{x:100,y:60}};
 const circle:Shape={...base,id:'circle',type:'circle',a:{x:0,y:0},b:{x:50,y:0}};
 for(const input of [[rect],[circle],[create(box)]])expect(createClosedContour(input,input.map(s=>s.id),{...base,id:'new'}).closed).toBe(true);
 const poly:Shape={...base,id:'poly',type:'polyline',a:{x:0,y:0},b:{x:100,y:60},closed:false,nodes:[{p:{x:0,y:0}},{p:{x:100,y:0}},{p:{x:100,y:60}}]};
 expect(create([poly,...box.slice(2)]).nodes).toHaveLength(4);
 const doc=documentOf('Contour',[create([circle])]);expect(parseDrawing(JSON.stringify(doc))).toEqual(doc);expect(toDxf(doc.shapes,doc.layers)).toContain('LWPOLYLINE');
});
test('open chains, gaps, crossings, branches, multiple loops and overlaps fail without altering input',()=>{
 const second=box.map(s=>({...s,id:s.id+'2',a:{x:s.a.x+200,y:s.a.y},b:{x:s.b.x+200,y:s.b.y}}));
 const crossed=[line('a',{x:0,y:0},{x:100,y:60}),line('b',{x:100,y:60},{x:0,y:60}),line('c',{x:0,y:60},{x:100,y:0}),line('d',{x:100,y:0},{x:0,y:0})];
 for(const input of [[],box.slice(0,3),[...box,line('branch',{x:0,y:0},{x:-10,y:0})],[...box,...second],crossed,[...box,{...box[0],id:'duplicate'}],[...box.slice(0,3),{...box[3],b:{x:0,y:60.01}}]]){
  const before=structuredClone(input);expect(()=>create(input)).toThrow();expect(input).toEqual(before);
 }
 // Two antiparallel edges close topologically but enclose no area.
 expect(()=>create([line('a',{x:0,y:0},{x:10,y:0}),line('b',{x:10,y:0},{x:0,y:0})])).toThrow();
});
test('JOIN keeps its existing behavior and remains distinct from copying a closed boundary',()=>{
 const input=box.slice(0,2),joined=joinItems(input,input.map(s=>s.id));
 expect(joined.items).toHaveLength(1);expect(joined.items[0]).toMatchObject({type:'polyline',closed:false});expect(()=>create(input)).toThrow();
 for(const alias of ['BOUNDARY','CONTOUR','BO'])expect(resolveCommand(alias)?.id).toBe('boundary');
 for(const alias of ['JOIN','JOINDRE','J'])expect(resolveCommand(alias)?.id).toBe('join');
 const markup=renderToStaticMarkup(<ArchitectureToolbar tool="boundary" shortcut={()=>''} onTool={()=>{}}/>);
 expect(markup).toContain('Créer un contour fermé');expect(markup).toContain('Joindre');expect(markup).toContain('aria-label="Autres outils"');
 expect(toolHelp({tool:'boundary',selection:4}).instruction).toContain('sources seront conservées');
 expect(cursorMode({tool:'boundary',hasSource:false,selectingDimension:false,choosingBoundaries:false,positioning:false,editingText:false})).toBe('object');
});
