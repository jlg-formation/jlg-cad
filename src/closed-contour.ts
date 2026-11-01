import type {BaseShape,PaperItem,PathShape,Point} from './model';
import {at,closestSegment,cross,distance,dot,intersections,segments,shapeFromSegments,sub,type Segment} from './geometry';
import {joinTolerance} from './join';

const close=(a:Point,b:Point)=>distance(a,b)<=joinTolerance;
const reversed=(s:Segment):Segment=>s.kind==='arc'?{...s,a:s.b,b:s.a,start:s.start+s.sweep,sweep:-s.sweep}:s.kind==='line'?{...s,a:s.b,b:s.a}:{...s,a:s.b,b:s.a,c1:s.c2,c2:s.c1};
export const contourEligible=(s:PaperItem)=>['line','arc','polyline','rect','circle'].includes(s.type);

/** Reconstruct one existing loop without filling gaps, consuming sources or flattening arcs. */
export function createClosedContour(items:PaperItem[],ids:string[],base:BaseShape):PathShape{
 const selected=[...new Set(ids)],byId=new Map(items.map(s=>[s.id,s]));
 if(!selected.length)throw new Error('Sélectionnez les objets du contour, puis Entrée.');
 const parts:Segment[]=[];
 for(const id of selected){
  const s=byId.get(id);if(!s||!contourEligible(s))throw new Error('Le contour accepte uniquement des lignes, arcs, polylignes, rectangles et cercles.');
  if(s.type==='viewport')throw new Error('Sélectionnez les objets du contour.');
  parts.push(...segments(s));
  if(parts.length>5000)throw new Error('Le contour dépasserait 5 000 sommets. Réduisez la sélection.');
 }
 if(parts.length<2||parts.some(s=>distance(s.a,s.b)<=joinTolerance))throw new Error('Le contour contient un segment nul ou dégénéré.');
 const vertices:Point[]=[],buckets=new Map<string,number[]>();
 const vertex=(p:Point)=>{
  const x=Math.floor(p.x/joinTolerance),y=Math.floor(p.y/joinTolerance);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const n of buckets.get(`${x+dx}:${y+dy}`)||[])if(close(vertices[n],p))return n;
  const n=vertices.push(p)-1,key=`${x}:${y}`;buckets.set(key,[...(buckets.get(key)||[]),n]);return n;
 };
 const links=new Map<number,number[]>(),ends=parts.map(s=>[vertex(s.a),vertex(s.b)]);
 ends.forEach(pair=>pair.forEach(v=>links.set(v,[])));
 ends.forEach((pair,i)=>pair.forEach(v=>links.get(v)!.push(i)));
 if([...links.values()].some(edges=>edges.length>2))throw new Error('Le contour présente un embranchement ou des objets superposés.');
 if([...links.values()].some(edges=>edges.length!==2))throw new Error('Le contour est ouvert : certaines extrémités ne se rejoignent pas.');
 const ordered:Segment[]=[],used=new Set<number>();let edge=0,current=ends[0][0];
 while(!used.has(edge)){
  used.add(edge);const [a,b]=ends[edge],s=a===current?parts[edge]:reversed(parts[edge]);ordered.push(s);current=a===current?b:a;
  edge=links.get(current)!.find(i=>!used.has(i))??edge;
 }
 if(used.size!==parts.length)throw new Error('La sélection contient plusieurs contours distincts. Sélectionnez une seule boucle.');
 // Check exact line/arc geometry: topology alone cannot detect a crossing or overlap.
 for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
  const a=ordered[i],b=ordered[j],adjacent=j===i+1||i===0&&j===ordered.length-1;
  const touches=intersections(a,b);
  if(touches.some(p=>!adjacent||!([a.a,a.b].some(q=>close(p,q))&&[b.a,b.b].some(q=>close(p,q)))))throw new Error('Le contour se croise ou se touche en dehors de ses extrémités.');
  const collinear=a.kind==='line'&&b.kind==='line'&&Math.abs(cross(sub(a.b,a.a),sub(b.b,b.a)))<=joinTolerance*distance(a.a,a.b)&&Math.abs(cross(sub(a.b,a.a),sub(b.a,a.a)))<=joinTolerance*distance(a.a,a.b);
  if(collinear){
   const axis=sub(a.b,a.a),length=dot(axis,axis),ts=[dot(sub(b.a,a.a),axis)/length,dot(sub(b.b,a.a),axis)/length].sort((x,y)=>x-y);
   if((Math.min(1,ts[1])-Math.max(0,ts[0]))*Math.sqrt(length)>joinTolerance)throw new Error('Le contour contient des segments superposés.');
  }
  if(a.kind==='arc'&&b.kind==='arc'&&close(a.center,b.center)&&Math.abs(a.radius-b.radius)<=joinTolerance){
   const interior=(p:Point,s:Segment)=>!close(p,s.a)&&!close(p,s.b)&&distance(p,closestSegment(p,s).point)<=joinTolerance;
   if([a.a,a.b,at(a,.5)].some(p=>interior(p,b))||[b.a,b.b,at(b,.5)].some(p=>interior(p,a)))throw new Error('Le contour contient des arcs superposés.');
  }
 }
 // Signed area includes the exact circular segments, including major arcs.
 const origin=ordered[0].a;
 const area=ordered.reduce((sum,s)=>sum+cross(sub(s.a,origin),sub(s.b,origin))/2+(s.kind==='arc'?s.radius*s.radius*(s.sweep-Math.sin(s.sweep))/2:0),0);
 if(Math.abs(area)<=joinTolerance*joinTolerance)throw new Error('Le contour doit délimiter une surface non nulle.');
 const shape=shapeFromSegments({...base,type:'polyline',nodes:[],closed:true},ordered,true) as PathShape;
 if(shape.nodes.length>5000)throw new Error('Le contour dépasserait 5 000 sommets. Réduisez la sélection.');
 return shape;
}
