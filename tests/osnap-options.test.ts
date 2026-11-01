import {test,expect} from 'bun:test';
import {snapPoint,dot,sub,distance} from '../src/geometry';
import type {Shape} from '../src/model';

const line:Shape={id:'line',type:'line',a:{x:0,y:0},b:{x:100,y:0},color:'#abcdef'};
test('OSnap only selects enabled kinds and supports disabling all kinds',()=>{
 expect(snapPoint({x:1,y:0},[line],5,['Extrémité'])?.kind).toBe('Extrémité');
 expect(snapPoint({x:1,y:0},[line],5,['Milieu'])).toBeNull();
 expect(snapPoint({x:50,y:1},[line],5,['Milieu'])?.kind).toBe('Milieu');
 expect(snapPoint({x:50,y:1},[line],5,[])).toBeNull();
 const crossing:Shape={...line,id:'crossing',a:{x:25,y:-50},b:{x:25,y:50}};
 expect(snapPoint({x:25,y:1},[line,crossing],5,['Intersection'])?.point).toEqual({x:25,y:0});
 const circle:Shape={...line,id:'circle',type:'circle'};
 expect(snapPoint({x:1,y:1},[circle],5,['Centre'])?.kind).toBe('Centre');
 expect(snapPoint({x:1,y:1},[circle],5,['Milieu'])).toBeNull();
});

test('circle radius snaps to the perpendicular foot before nearby midpoints',()=>{
 const center={x:48,y:30};
 const hit=snapPoint({x:50,y:1},[line],5,['Milieu','Perpendiculaire'],center);
 expect(hit).toEqual({point:{x:48,y:0},kind:'Perpendiculaire'});
 expect(distance(center,hit!.point)).toBe(30);
 const diagonal:Shape={...line,b:{x:100,y:100}};
 const foot=snapPoint({x:21,y:19},[diagonal],5,['Perpendiculaire'],{x:10,y:30})!;
 expect(foot.point).toEqual({x:20,y:20});
 expect(dot(sub({x:10,y:30},foot.point),sub(diagonal.b,diagonal.a))).toBeCloseTo(0);
});

test('perpendicular snaps require a base, an enabled mode and a positive radius on the segment',()=>{
 const kinds=['Perpendiculaire'] as const;
 expect(snapPoint({x:20,y:0},[line],5,kinds)).toBeNull();
 expect(snapPoint({x:20,y:0},[line],5,[],{x:20,y:30})).toBeNull();
 expect(snapPoint({x:20,y:0},[line],5,kinds,{x:20,y:0})).toBeNull();
 expect(snapPoint({x:101,y:0},[line],5,kinds,{x:101,y:30})).toBeNull();
 expect(snapPoint({x:30,y:0},[line],5,kinds,{x:20,y:30})).toBeNull();
 const degenerate:Shape={...line,b:line.a};
 expect(snapPoint({x:0,y:0},[degenerate],5,kinds,{x:0,y:30})).toBeNull();
});

test('perpendicular snaps also use straight rectangle and polyline edges',()=>{
 const kinds=['Perpendiculaire'] as const;
 const rect:Shape={...line,type:'rect',b:{x:100,y:80}};
 expect(snapPoint({x:20,y:1},[rect],5,kinds,{x:20,y:-30})?.point).toEqual({x:20,y:0});
 const polyline:Shape={...line,type:'polyline',closed:false,nodes:[{p:line.a},{p:line.b}]};
 expect(snapPoint({x:20,y:1},[polyline],5,kinds,{x:20,y:30})?.point).toEqual({x:20,y:0});
});

test('nearest snaps anywhere on contours after all enabled remarkable points',()=>{
 const kinds=['Extrémité','Milieu','Intersection','Au plus proche'] as const;
 expect(snapPoint({x:3,y:1},[line],8,kinds)?.kind).toBe('Extrémité');
 expect(snapPoint({x:47,y:1},[line],8,kinds)?.kind).toBe('Milieu');
 const crossing:Shape={...line,id:'cross',a:{x:23,y:-50},b:{x:23,y:50}};
 expect(snapPoint({x:26,y:1},[line,crossing],8,kinds)?.kind).toBe('Intersection');
 expect(snapPoint({x:23,y:1},[line],8,kinds)).toEqual({point:{x:23,y:0},kind:'Au plus proche'});
 expect(snapPoint({x:23,y:9},[line],8,kinds)).toBeNull();
 expect(snapPoint({x:23,y:1},[line],8,['Extrémité','Milieu'])).toBeNull();
 const circle:Shape={...line,type:'circle'};
 const p={x:61,y:82},hit=snapPoint(p,[circle],8,['Au plus proche'])!;
 expect(hit.kind).toBe('Au plus proche');
 expect(distance(circle.a,hit.point)).toBeCloseTo(100,8);
 expect(hit.point.x/hit.point.y).toBeCloseTo(p.x/p.y,8);
 const rect:Shape={...line,type:'rect',b:{x:100,y:80}};
 expect(snapPoint({x:1,y:23},[rect],8,['Au plus proche'])?.point).toEqual({x:0,y:23});
});

test('nearest uses the same screen tolerance at every zoom and chooses the closest contour',()=>{
 for(const scale of [.1,1,10]){
  expect(snapPoint({x:23,y:7/scale},[line],8/scale,['Au plus proche'])?.kind).toBe('Au plus proche');
  expect(snapPoint({x:23,y:9/scale},[line],8/scale,['Au plus proche'])).toBeNull();
 }
 const other:Shape={...line,id:'other',a:{x:0,y:5},b:{x:100,y:5}};
 expect(snapPoint({x:23,y:4},[line,other],8,['Au plus proche'])?.point).toEqual({x:23,y:5});
});
