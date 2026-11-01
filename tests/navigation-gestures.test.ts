import {test,expect} from 'bun:test';
import {reprojectScreenPoint,zoomAt,type NavigationView} from '../src/navigation';
import {startSelection,moveSelection,rectangleSelection,itemInSelection} from '../src/selection';
import {snapPoint,trimSweep,distance} from '../src/geometry';
import {moveGrip} from '../src/grips';
import type {Point,Shape} from '../src/model';

const screen=(p:Point,v:NavigationView)=>({x:v.x+p.x*v.scale,y:v.y+p.y*v.scale});
const world=(p:Point,v:NavigationView)=>({x:(p.x-v.x)/v.scale,y:(p.y-v.y)/v.scale});
const line:Shape={id:'line',type:'line',a:{x:0,y:0},b:{x:100,y:0},color:'#fff'};

test('rectangle and lasso keep selecting the same drawing after zoom and pan',()=>{
 const before={x:140,y:80,scale:2},zoom=zoomAt(before,{x:300,y:200},3);
 const after={...zoom,x:zoom.x+70,y:zoom.y-20};
 for(const lasso of [false,true]){
  const selection=startSelection(screen({x:-10,y:-10},before),['previous'],false,0);
  moveSelection(selection,screen({x:110,y:-10},before),lasso,500);
  if(lasso){moveSelection(selection,screen({x:110,y:10},before),true,510);moveSelection(selection,screen({x:-10,y:10},before),true,520);}
  else moveSelection(selection,screen({x:110,y:10},before),false,510);
  const outline=lasso?selection.points:rectangleSelection(selection.points[0],selection.points.at(-1)!);
  const polygon=outline.map(p=>world(reprojectScreenPoint(p,before,after),after));
  expect(itemInSelection(line,polygon,false)).toBe(true);
  expect(itemInSelection({...line,a:{x:200,y:0},b:{x:300,y:0}},polygon,true)).toBe(false);
  expect(selection.previous).toEqual(['previous']);
 }
});

test('a grip can snap precisely after zoom with a viewport frame offset',()=>{
 const before={x:210,y:130,scale:.5},pointer=screen(line.b,before);
 const after=zoomAt(before,pointer,5);
 const snapped=snapPoint(world({x:pointer.x+2,y:pointer.y+1},after),[line],8/after.scale,['Extrémité'])!;
 const edited=moveGrip({...line,id:'edited',b:{x:20,y:40}},'vertex-1',snapped.point);
 expect(edited.a).toEqual(line.a);
 expect(edited.b).toEqual(line.b);
 expect(distance(world(reprojectScreenPoint(pointer,before,after),after),line.b)).toBeCloseTo(0);
});

test('reprojecting a trim trail preserves its cuts through repeated zooms',()=>{
 const boundary:Shape={...line,id:'boundary',a:{x:50,y:-50},b:{x:50,y:50}};
 const path=[{x:20,y:-10},{x:20,y:10}];
 let view={x:100,y:70,scale:2},trail=path.map(p=>screen(p,view));
 for(const factor of [3,.2,4,.5]){
  const next=zoomAt(view,trail.at(-1)!,factor);
  trail=trail.map(p=>reprojectScreenPoint(p,view,next));view=next;
 }
 expect(trimSweep([line],[boundary],trail.map(p=>world(p,view))))
  .toEqual(trimSweep([line],[boundary],path));
 expect(trimSweep([line],[boundary],path)).toHaveLength(1);
});
