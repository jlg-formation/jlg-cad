import {expect,test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {inflateSync} from 'node:zlib';
import {ArchitectureToolbar} from '../src/architecture';
import {documentOf,newLayout,parseDrawing,bounds,modelToPaper,paperToModel,type Viewport,type Shape} from '../src/model';
import {clipContourEdge,viewportContains,withViewportContour,contourFromItem,validViewportContour} from '../src/viewports';
import {objectGrips,moveGrip} from '../src/grips';
import {translateItem} from '../src/geometry';
import {dimensionViewport} from '../src/paper-dimensions';
import {createPdf} from '../src/pdf';
import {duplicateLayout} from '../src/paper-space';
import {itemInSelection,rectangleSelection} from '../src/selection';

const base:Viewport={id:'vp',type:'viewport',a:{x:0,y:0},b:{x:100,y:100},color:'#17242a',center:{x:500,y:500},denominator:10,locked:false,printBorder:false};
const points=[{x:0,y:0},{x:100,y:0},{x:100,y:40},{x:40,y:40},{x:40,y:100},{x:0,y:100}];
const polygon=()=>withViewportContour(base,points);
test('concave viewports exclude the notch from activation, paper dimensions and selection',()=>{
 const v=polygon();expect(viewportContains(v,{x:20,y:80})).toBe(true);expect(viewportContains(v,{x:80,y:80})).toBe(false);
 expect(viewportContains(v,{x:40,y:60})).toBe(true);
 const l={...newLayout('l','Plan'),items:[v]};expect(dimensionViewport(l,{x:80,y:80})).toBeUndefined();expect(dimensionViewport(l,{x:20,y:80})).toEqual(v);
 expect(itemInSelection(v,rectangleSelection({x:60,y:60},{x:90,y:90}),true)).toBe(false);
 expect(paperToModel(modelToPaper({x:123,y:456},v),v)).toEqual({x:123,y:456});
 expect(clipContourEdge(points,{x:20,y:80},{x:80,y:80})).toEqual([[{x:20,y:80},{x:40,y:80}]]);
});
test('contour copies retain their source and survive save, duplicate, translation and vertex edits',()=>{
 const source:Shape={id:'source',type:'polyline',a:points[0],b:points.at(-1)!,nodes:points.map(p=>({p})),closed:true,color:'#112233'};
 const v=withViewportContour(base,contourFromItem(source));expect(v.contour).toEqual(points);expect(v.contour![0]).not.toBe(source.nodes[0].p);
 const doc=documentOf('Plan',[],[{...newLayout('l','Plan'),items:[source,v]}]);expect(parseDrawing(JSON.stringify(doc))).toEqual(doc);
 let n=0;const copy=duplicateLayout(doc,'l',()=>`copy-${n++}`);expect(copy.layouts[1].items[1]).toMatchObject({contour:points});
 const moved=translateItem(v,10,20);expect(moved.contour![0]).toEqual({x:10,y:20});expect(moved.center).toEqual(v.center);
 expect(objectGrips(v)).toHaveLength(6);const edited=moveGrip(v,'vertex-1',{x:120,y:0});expect(bounds(edited).width).toBe(120);expect(source.nodes[1].p.x).toBe(100);
});
test('closed curves can create windows; open, crossed, degenerate and oversized contours are rejected',()=>{
 const circle:Shape={id:'c',type:'circle',a:{x:50,y:50},b:{x:70,y:50},color:'#112233'};
 const ps=contourFromItem(circle);expect(ps.length).toBeGreaterThan(16);expect(viewportContains(withViewportContour(base,ps),circle.a)).toBe(true);
 expect(()=>contourFromItem({...circle,type:'line'})).toThrow();
 for(const ps of [[],[{x:0,y:0},{x:1,y:1},{x:2,y:2}],[{x:0,y:0},{x:10,y:10},{x:0,y:10},{x:10,y:0}]]){
  expect(validViewportContour(ps)).toBe(false);expect(()=>withViewportContour(base,ps)).toThrow();
 }
 const doc=documentOf('Plan',[],[{...newLayout('l','Plan'),items:[{...base,contour:[{x:0,y:0},{x:1,y:1}]}]}]);expect(()=>parseDrawing(JSON.stringify(doc))).toThrow();
});
test('PDF clips to the polygon and prints its border only when requested',()=>{
 const stream=(border:boolean)=>{const v={...polygon(),printBorder:border};const text=createPdf(documentOf('Plan',[]),[{...newLayout('l','Plan'),items:[v]}]).output();return inflateSync(Buffer.from(text.match(/stream\n([\s\S]*?)\nendstream/)![1],'latin1')).toString();};
 const plain=stream(false);expect(plain.match(/\nW\nn/g)).toHaveLength(2);expect(plain.match(/\nl/g)?.length||0).toBe(0);
 expect(plain.match(/ l\n/g)).toHaveLength(5);expect(plain).not.toContain('\nS\n');expect(stream(true)).toContain('\nS\n');
});
test('a single viewport menu follows navigation, stays disabled inside a window and is absent in model space',()=>{
 const render=(layout:boolean,paper:boolean)=>renderToStaticMarkup(<ArchitectureToolbar layout={layout} paper={paper} tool="select" shortcut={()=>''} onTool={()=>{}} onViewport={()=>{}}/>);
 const paper=render(true,true),active=render(true,false),model=render(false,false);
 expect(paper.indexOf('aria-label="Viewports"')).toBeGreaterThan(paper.indexOf('aria-label="Sélection et navigation"'));
 expect(paper.indexOf('aria-label="Viewports"')).toBeLessThan(paper.indexOf('aria-label="Dessiner"'));
 expect(paper.match(/<button[^>]*aria-label="Viewports"/g)).toHaveLength(1);
 expect(active).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Viewports"/);expect(model).not.toContain('aria-label="Viewports"');
});
