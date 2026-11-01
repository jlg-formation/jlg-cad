import type {PaperItem,Point,Viewport} from './model';
import {distance,flatten,segments,intersections,closestLine} from './geometry';

export type ViewportMode='rectangle'|'polygon'|'object';
export function viewportContour(v:Viewport):Point[]{return v.contour||[v.a,{x:v.b.x,y:v.a.y},v.b,{x:v.a.x,y:v.b.y}];}
export function validViewportContour(ps:Point[]):boolean{
 if(ps.length<3||ps.length>2000||ps.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return false;
 const area=ps.reduce((n,p,i)=>{const q=ps[(i+1)%ps.length];return n+p.x*q.y-q.x*p.y;},0)/2;
 if(Math.abs(area)<.001)return false;
 for(let i=0;i<ps.length;i++){
  const a=ps[i],b=ps[(i+1)%ps.length];if(distance(a,b)<1e-7)return false;
  for(let j=i+1;j<ps.length;j++){
   if(j===i+1||i===0&&j===ps.length-1)continue;
   const c=ps[j],d=ps[(j+1)%ps.length];
   if(intersections({kind:'line',a,b},{kind:'line',a:c,b:d}).length||distance(c,closestLine(c,a,b).point)<1e-7||distance(d,closestLine(d,a,b).point)<1e-7)return false;
  }
 }
 return true;
}
export function viewportContains(v:Viewport,p:Point):boolean{
 return contourContains(viewportContour(v),p);
}
function contourContains(ps:Point[],p:Point):boolean{
 let inside=false;
 for(let i=0;i<ps.length;i++){const a=ps[i],b=ps[(i+1)%ps.length];if(distance(p,closestLine(p,a,b).point)<1e-7)return true;if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}
 return inside;
}
// A concave window can split one sweep edge into several independent pieces.
export function clipContourEdge(ps:Point[],a:Point,b:Point):Point[][]{
 const cuts=[0,1,...ps.flatMap((p,i)=>intersections({kind:'line',a,b},{kind:'line',a:p,b:ps[(i+1)%ps.length]}).map(q=>closestLine(q,a,b).t))].sort((a,b)=>a-b);
 const at=(t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
 return cuts.slice(1).flatMap((t,i)=>t-cuts[i]>1e-9&&contourContains(ps,at((t+cuts[i])/2))?[[at(cuts[i]),at(t)]]:[]);
}
export function withViewportContour(v:Viewport,ps:Point[]):Viewport{
 if(!validViewportContour(ps))throw new Error('Le contour doit être fermé, sans croisement et de surface non nulle.');
 const contour=ps.map(p=>({...p}));return {...v,contour,a:{x:Math.min(...ps.map(p=>p.x)),y:Math.min(...ps.map(p=>p.y))},b:{x:Math.max(...ps.map(p=>p.x)),y:Math.max(...ps.map(p=>p.y))}};
}
export function contourFromItem(s:PaperItem):Point[]{
 if(s.type!=='rect'&&s.type!=='circle'&&!((s.type==='polyline'||s.type==='bezier')&&s.closed))throw new Error('Choisissez un rectangle, un cercle ou une polyligne / Bézier fermée.');
 const ps=segments(s).flatMap(seg=>flatten(seg,.05).slice(0,-1).map(v=>v.p));
 if(!validViewportContour(ps))throw new Error('Contour invalide, croisé ou trop complexe (2 000 sommets maximum).');
 return ps;
}
