import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {Drawing,Point} from './model';
import {lockedShape,parseDrawing} from './model';
import {mapItem,parseLength,distance} from './geometry';
import {UnitInput} from './architecture';
import {t} from './i18n';
import {displayDistance,type LengthUnit} from './drafting';
import {readReference} from './reference-files';
import {beginAttach,attachPreview,type AttachOptions,type AttachSession} from './reference-session';
import {detachReference,replaceReference,referenceShapes,validReferenceClip,referenceSize,referenceLocal,referencePoint,referenceSource,makeReference,type ReferenceShape,type ReferenceSource} from './references';
import type {prepareTransmission} from './transmission';
import './references.css';

function Modal({title,children,onCancel}:{title:string;children:ReactNode;onCancel:()=>void}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{ref.current?.showModal();},[]);return <dialog ref={ref} className="help-dialog reference-dialog" aria-label={t(title)} onCancel={e=>{e.preventDefault();onCancel();}} onKeyDown={e=>e.stopPropagation()}><div className="dialog-heading"><h2>{t(title)}</h2><button aria-label={t('Fermer')} onClick={onCancel}>×</button></div>{children}</dialog>;}

function AttachDialog({source,unit,paper,onCancel,onAttach}:{source:ReferenceSource;unit:LengthUnit;paper:boolean;onCancel:()=>void;onAttach:(o:AttachOptions)=>void}){
 const [pages,setPages]=useState([source.pages[0].page]),[point,setPoint]=useState({x:0,y:0}),[factor,setFactor]=useState(1),[angle,setAngle]=useState(0),[ons,setOns]=useState([true,false,false]),[error,setError]=useState('');
 const page=source.pages.find(p=>p.page===pages[0])||source.pages[0];
 return <Modal title={source.kind==='pdf'?'Attacher un PDF':'Attacher une image'} onCancel={onCancel}><p><strong>{source.name}</strong></p><div className="reference-pages">{source.pages.map(p=><label key={p.page} className={pages.includes(p.page)?'chosen':''}><img src={p.preview} alt={`${t('Page')} ${p.page}`}/><span><input type="checkbox" checked={pages.includes(p.page)} onChange={e=>setPages(old=>e.target.checked?[...old,p.page].sort((a,b)=>a-b):old.filter(n=>n!==p.page))}/>{t('Page')} {p.page}</span></label>)}</div>
 <p>{t('Taille à l’échelle courante')} : {displayDistance(page.width*factor,unit)} {unit} × {displayDistance(page.height*factor,unit)} {unit}. {source.kind==='image'&&t('Résolution du fichier si disponible ; sinon 96 ppp. Vérifiez une distance connue.')}</p>
 <form onSubmit={e=>{e.preventDefault();try{if(!pages.length||!Number.isFinite(factor)||factor<=0||factor>1e5||!Number.isFinite(angle))throw new Error('Choisissez une page et une échelle positive.');onAttach({pages,point,factor,angle,pointOnScreen:ons[0],scaleOnScreen:ons[1],rotationOnScreen:ons[2]});}catch(e){setError((e as Error).message);}}}>
 {['Point d’insertion','Échelle','Rotation'].map((label,i)=><fieldset key={label}><legend>{t(label)}</legend><label><input type="checkbox" checked={ons[i]} onChange={e=>setOns(old=>old.map((v,n)=>i===n?e.target.checked:v))}/>{t('Spécifier à l’écran')}</label><div hidden={ons[i]}>{i===0?<><UnitInput label="X" value={point.x} onValue={x=>setPoint({...point,x})} onError={setError}/><UnitInput label="Y" value={paper?point.y:-point.y} onValue={y=>setPoint({...point,y:paper?y:-y})} onError={setError}/></>:<label className="property-row">{t(i===1?'Facteur d’échelle':'Angle (°)')}<input type="number" step="any" required value={i===1?factor:angle} min={i===1?.000001:undefined} onChange={e=>(i===1?setFactor:setAngle)(Number(e.target.value))}/></label>}</div></fieldset>)}
 <p>{t('Une copie du fichier source est conservée dans le projet .jlgcad.')}</p>{error&&<p role="alert">{t(error)}</p>}<div className="new-actions"><button type="button" onClick={onCancel}>{t('Annuler')}</button><button className="primary" disabled={!pages.length} type="submit">{t('Attacher')}</button></div></form></Modal>;
}

type Interaction={kind:'calibrate';shape:ReferenceShape;points:Point[];base?:Point}|{kind:'clip';shape:ReferenceShape;points:Point[];polygon:boolean};
export function useReferences({doc,commit,layoutId,paper,layerId,unit,onSelect,message,onFocus}:{doc:Drawing;commit:(d:Drawing)=>Drawing;layoutId:string|null;paper:boolean;layerId:string;unit:LengthUnit;onSelect:(id:string,layoutId:string|null)=>void;message:(s:string)=>void;onFocus:()=>void}){
 const [source,setSource]=useState<ReferenceSource|null>(null),[manager,setManager]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[flow,setFlow]=useState<AttachSession|null>(null),[interaction,setInteraction]=useState<Interaction|null>(null),[pointer,setPointer]=useState<Point>({x:0,y:0}),[detach,setDetach]=useState<string|null>(null);
 const [transmission,setTransmission]=useState<ReturnType<typeof prepareTransmission>|null>(null);
 const file=useRef<HTMLInputElement>(null),fileAction=useRef<{kind:'image'|'pdf';replace?:string}>({kind:'image'}),docRef=useRef(doc);docRef.current=doc;
 const all=referenceShapes(doc);
 const change=(s:ReferenceShape)=>{if(lockedShape(doc,s))throw new Error('Le calque est verrouillé.');const next={...doc,shapes:doc.shapes.map(o=>o.id===s.id?s:o),layouts:doc.layouts.map(l=>({...l,items:l.items.map(o=>o.id===s.id?s:o)}))};commit(parseDrawing(JSON.stringify(next)));};
 const safe=(f:()=>void)=>{try{setError('');f();}catch(e){setError((e as Error).message);message((e as Error).message);}};
 const choose=(kind:'image'|'pdf',replace?:string)=>{fileAction.current={kind,replace};if(file.current){file.current.accept=kind==='pdf'?'.pdf':'.png,.jpg,.jpeg';file.current.click();}};
 const cancel=()=>{setFlow(null);setInteraction(null);};
 const prompt=(s:AttachSession)=>message(`${t(s.phase==='point'?'Point d’insertion':s.phase==='scale'?'Facteur d’échelle':'Angle de rotation')} · ${t('Page')} ${s.options.pages[s.index]} (${s.index+1}/${s.options.pages.length}) · ${t('Échap : annuler')}`);
 const add=(s:AttachSession,shape:ReferenceShape)=>{
  const existing=docRef.current,references=[...(existing.references||[])];let used=references.find(r=>r.kind===s.source.kind&&r.data===s.source.data);if(!used){used=s.source;references.push(used);}else if(!used.loaded){references[references.indexOf(used)]={...used,loaded:true};}
  const item={...shape,sourceId:used.id};
  const next={...existing,references,...(paper?{layouts:existing.layouts.map(l=>l.id===layoutId?{...l,items:[...l.items,item]}:l)}:{shapes:[...existing.shapes,item]})};
  if(existing.layers.find(l=>l.id===layerId)?.locked)throw new Error('Le calque est verrouillé.');
  docRef.current=commit(parseDrawing(JSON.stringify(next)));onSelect(item.id,paper?layoutId:null);
 };
 const finishPage=(s:AttachSession)=>{
  add(s,makeReference(s.source,s.source.pages.find(p=>p.page===s.options.pages[s.index])!,s.point,s.factor,s.angle,layerId,s.id));
  if(s.index+1<s.options.pages.length){const next={...beginAttach(s.source,s.options,crypto.randomUUID()),index:s.index+1};if(!s.options.pointOnScreen&&!s.options.scaleOnScreen&&!s.options.rotationOnScreen){finishPage(next);}else{setFlow(next);prompt(next);}}else{setFlow(null);message('Référence attachée.');}
 };
 const advance=(s:AttachSession,p:Point,value?:number)=>{
  let next={...s};if(s.phase==='point'){next.point=p;if(s.options.scaleOnScreen)next.phase='scale';else if(s.options.rotationOnScreen)next.phase='rotation';else{finishPage(next);return;}}
  else if(s.phase==='scale'){next.factor=value??referenceSize(attachPreview(s,p,layerId)).width/s.source.pages.find(v=>v.page===s.options.pages[s.index])!.width;if(!Number.isFinite(next.factor)||next.factor<=0)throw new Error('Le facteur d’échelle doit être strictement positif.');if(s.options.rotationOnScreen)next.phase='rotation';else{finishPage(next);return;}}
  else{next.angle=value??-Math.atan2(p.y-s.point.y,p.x-s.point.x)*180/Math.PI;finishPage(next);return;}setFlow(next);prompt(next);
 };
 const startInteraction=(s:ReferenceShape,kind:'calibrate'|'clip',polygon=false,base?:Point)=>safe(()=>{if(lockedShape(doc,s))throw new Error('Le calque est verrouillé.');cancel();setInteraction(kind==='calibrate'?{kind,shape:s,points:[],base}:{kind,shape:s,points:[],polygon});message(kind==='calibrate'?'Échelle par référence : cliquez les deux extrémités de la distance connue.':polygon?'Délimiter : cliquez les sommets puis Entrée.':'Délimiter : cliquez deux coins opposés.');onFocus();});
 const applyClip=(i:Extract<Interaction,{kind:'clip'}>,points:Point[])=>{if(points.length<3)throw new Error('Définissez au moins trois sommets.');const clip=points.map(p=>referenceLocal(i.shape,p));if(clip.some(p=>p.x<0||p.x>1||p.y<0||p.y>1))throw new Error('La limite doit rester à l’intérieur du document.');if(!validReferenceClip(clip))throw new Error('Définissez une limite sans croisement et de surface non nulle.');change({...i.shape,clip,clipEnabled:true});setInteraction(null);message('Limite de découpage appliquée.');};
 const click=(p:Point)=>{if(!flow&&!interaction)return false;safe(()=>{if(flow){advance(flow,p);return;}if(interaction?.kind==='calibrate'){if(interaction.points.length<2){const points=[...interaction.points,p];if(points.length===2&&distance(points[0],p)<.001)throw new Error('Choisissez deux points distincts.');setInteraction({...interaction,points});message(points.length===2?'Saisissez la longueur réelle dans la commande puis Entrée.':'Cliquez la seconde extrémité.');}}else if(interaction){const points=[...interaction.points,p];if(!interaction.polygon&&points.length===2){const a=referenceLocal(interaction.shape,points[0]),b=referenceLocal(interaction.shape,p);applyClip(interaction,[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}].map(p=>referencePoint(interaction.shape,p)));}else setInteraction({...interaction,points});}});return true;};
 const command=(text:string)=>{if(!flow&&!interaction)return false;safe(()=>{if(flow){if(flow.phase==='point'){const v=text.split(/[,;]/);if(v.length!==2)throw new Error('Saisissez X,Y ou cliquez le point d’insertion.');advance(flow,{x:parseLength(v[0],unit),y:(paper?1:-1)*parseLength(v[1],unit)});}else{const value=Number(text.replace(',','.').replace(/°$/,''));if(!text.trim()||!Number.isFinite(value))throw new Error('Saisissez une valeur numérique.');advance(flow,pointer,value);}return;}if(interaction?.kind==='calibrate'&&interaction.points.length===2){const length=parseLength(text,unit);if(length<=0)throw new Error('La longueur doit être positive.');const base=interaction.base||interaction.points[0],factor=length/distance(...interaction.points as [Point,Point]);change(mapItem(interaction.shape,p=>({x:base.x+(p.x-base.x)*factor,y:base.y+(p.y-base.y)*factor}),factor));setInteraction(null);onSelect(interaction.shape.id,paper?layoutId:null);message('Échelle calibrée.');}else if(interaction?.kind==='clip')applyClip(interaction,interaction.points);});return true;};
 const reportTransmissionError=(e:unknown)=>{
  const detail=e instanceof Error?e.message:'Export impossible';
  setTransmission(null);setError(detail);message(detail);setManager(true);
 };
 const reviewTransmission=async()=>{
  setBusy(true);
  try{
   const {prepareTransmission}=await import('./transmission');
   setTransmission(prepareTransmission(doc));
  }catch(e){reportTransmissionError(e);}
  finally{setBusy(false);}
 };
 const exportZip=()=>{
  if(!transmission)return;
  try{
   const {bytes,name}=transmission.createZip();
   const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:'application/zip'}));
   const link=document.createElement('a');
   link.href=url;link.download=name;link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   setTransmission(null);message('ZIP de transmission téléchargé.');
  }catch(e){reportTransmissionError(e);}
 };
 const requestExport=()=>{
  if(!doc.shapes.some(s=>s.type==='reference'))return false;
  if(!busy&&!transmission)void reviewTransmission();
  return true;
 };
 const fields=(s:ReferenceShape)=><ReferenceFields shape={s} source={referenceSource(doc,s)} onChange={next=>safe(()=>change(next))} onCalibrate={()=>startInteraction(s,'calibrate')} onClip={polygon=>startInteraction(s,'clip',polygon)} locked={lockedShape(doc,s)}/>;
 const dialogs=<><input ref={file} type="file" hidden onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;const original=docRef.current;setBusy(true);setError('');try{const result=await readReference(f);if(result.kind!==fileAction.current.kind)throw new Error('Le type du fichier ne correspond pas à la commande.');if(docRef.current!==original)throw new Error('Le dessin a changé pendant la lecture. Recommencez l’attachement.');if(fileAction.current.replace){commit(replaceReference(original,fileAction.current.replace,result));message('Source remplacée ; placements conservés.');}else{setManager(false);setSource(result);}}catch(e){setError((e as Error).message);message((e as Error).message);setManager(true);}finally{setBusy(false);}}}/>
 {busy&&<div className="reference-busy" role="status">{t('Préparation des références…')}</div>}
 {source&&<AttachDialog source={source} unit={unit} paper={paper} onCancel={()=>setSource(null)} onAttach={options=>safe(()=>{const next=beginAttach(source,options,crypto.randomUUID());setSource(null);setPointer(options.point);if(!options.pointOnScreen&&!options.scaleOnScreen&&!options.rotationOnScreen)finishPage(next);else{setFlow(next);prompt(next);onFocus();}})}/>}
 {manager&&<Modal title="Références" onCancel={()=>setManager(false)}><div className="reference-actions"><button disabled={busy} onClick={()=>choose('image')}>{t('Attacher une image…')}</button><button disabled={busy} onClick={()=>choose('pdf')}>{t('Attacher un PDF…')}</button></div><p>{t('Les sources sont conservées dans le projet. Remplacer le fichier source permet de choisir une nouvelle version sur cet ordinateur.')}</p>{error&&<p role="alert">{t(error)}</p>}{!(doc.references||[]).length&&<p>{t('Aucune référence attachée.')}</p>}{doc.references?.map(r=><section key={r.id} className="reference-source"><strong>{r.name}</strong> <span>{r.kind.toUpperCase()} · {t(r.loaded?'Chargée':'Déchargée')} · {all.filter(s=>s.sourceId===r.id).length} {t('occurrence(s)')}</span><div className="reference-actions"><button onClick={()=>commit({...doc,references:doc.references?.map(o=>o.id===r.id?{...o,loaded:!o.loaded}:o)})}>{t(r.loaded?'Décharger':'Recharger')}</button><button onClick={()=>choose(r.kind,r.id)}>{t('Remplacer le fichier source…')}</button><button onClick={()=>setDetach(r.id)}>{t('Détacher')}</button></div>{all.filter(s=>s.sourceId===r.id).map((s,i)=>{const l=doc.layouts.find(l=>l.items.some(o=>o.id===s.id));return <div className="reference-occurrence" key={s.id}><button onClick={()=>{onSelect(s.id,l?.id||null);setManager(false);}}>{t('Sélectionner')} {i+1} · {t('Page')} {s.page} · {l?.name||t('Objets')}</button><span>{t(s.visible?'Visible':'Masquée')}</span></div>;})}</section>)}</Modal>}
 {detach&&<Modal title="Détacher la référence" onCancel={()=>setDetach(null)}><p>{doc.references?.find(r=>r.id===detach)?.name} — {all.filter(s=>s.sourceId===detach).length} {t('occurrence(s) seront supprimées. Cette action est annulable.')}</p><div className="new-actions"><button onClick={()=>setDetach(null)}>{t('Annuler')}</button><button onClick={()=>{safe(()=>commit(detachReference(doc,detach)));setDetach(null);}}>{t('Détacher')}</button></div></Modal>}
 {transmission&&<Modal title="Export avec références" onCancel={()=>setTransmission(null)}>
  <h3>{t('Fichiers inclus dans le ZIP')}</h3>
  <ul className="transmission-files">{transmission.files.map(path=><li key={path}><code>{path}</code></li>)}</ul>
  <p>{t('Les fichiers sources sont inclus en entier, avec les pages PDF non utilisées et les zones hors du découpage. Les références masquées ou déchargées sont aussi incluses.')}</p>
  <div className="new-actions"><button onClick={()=>setTransmission(null)}>{t('Annuler')}</button><button className="primary" onClick={exportZip}>{t('Exporter le ZIP')}</button></div>
 </Modal>}</>;
 return{dialogs,fields,calibrate:(s:ReferenceShape,base?:Point)=>startInteraction(s,'calibrate',false,base),clip:(s:ReferenceShape,polygon=false)=>startInteraction(s,'clip',polygon),flow,interaction,active:!!flow||!!interaction,cancel,click,command,move:setPointer,preview:flow?attachPreview(flow,pointer,layerId):null,guide:interaction?.points.length?{points:[...interaction.points,...(interaction.points.length<2||interaction.kind==='clip'?[pointer]:[])],polygon:interaction.kind==='clip'&&interaction.polygon}:null,open:()=>{setError('');setManager(true);},attach:(kind:'image'|'pdf')=>choose(kind),requestExport};
}

function ReferenceFields({shape:s,source,onChange,onCalibrate,onClip,locked}:{shape:ReferenceShape;source?:ReferenceSource;onChange:(s:ReferenceShape)=>void;onCalibrate:()=>void;onClip:(polygon:boolean)=>void;locked:boolean}){
 const size=referenceSize(s),page=source?.pages.find(p=>p.page===s.page),angle=-Math.atan2(s.b.y-s.a.y,s.b.x-s.a.x)*180/Math.PI;
 return <><div className="section-label">{t(source?.kind==='pdf'?'SOUS-JACENT PDF':'IMAGE ATTACHÉE')}</div><p>{source?.name} · {t('Page')} {s.page}</p><fieldset disabled={locked}>
 <UnitInput label={t('Largeur')} value={size.width} onValue={v=>{if(v<=0)return;const k=v/size.width;onChange(mapItem(s,p=>({x:s.a.x+(p.x-s.a.x)*k,y:s.a.y+(p.y-s.a.y)*k}),k));}} onError={()=>{}}/>
 <UnitInput label={t('Hauteur')} value={size.height} onValue={v=>{if(v<=0)return;const k=v/size.height;onChange(mapItem(s,p=>({x:s.a.x+(p.x-s.a.x)*k,y:s.a.y+(p.y-s.a.y)*k}),k));}} onError={()=>{}}/><p>{t('Facteur d’échelle')} : {Number((size.width/(page?.width||1)).toFixed(5))}</p>
 <label className="property-row">{t('Rotation (°)')}<input aria-label={t('Rotation de la référence')} type="number" step="any" value={Number(angle.toFixed(4))} onChange={e=>{const r=-(Number(e.target.value)-angle)*Math.PI/180,c=Math.cos(r),sn=Math.sin(r);onChange(mapItem(s,p=>({x:s.a.x+(p.x-s.a.x)*c-(p.y-s.a.y)*sn,y:s.a.y+(p.x-s.a.x)*sn+(p.y-s.a.y)*c})));}}/></label>
 <button className="wide" onClick={onCalibrate}>{t('Calibrer l’échelle…')}</button>
 {([['fade','Estompage',0,source?.kind==='pdf'?80:100],['contrast','Contraste',source?.kind==='pdf'?20:0,100],...(source?.kind==='image'?[['brightness','Luminosité',0,100]]:[])] as [keyof ReferenceShape,string,number,number][]).map(([key,label,min,max])=><label className="property-row" key={key}>{t(label)}<input aria-label={t(label)} type="range" min={min} max={max} value={s[key] as number} onChange={e=>onChange({...s,[key]:Number(e.target.value)})}/><output>{s[key] as number}</output></label>)}
 {(source?.kind==='pdf'?[['monochrome','Monochrome']]:[['transparent','Transparence de fond']]).map(([key,label])=><label className="property-row" key={key}>{t(label)}<input type="checkbox" checked={s[key as 'monochrome'|'transparent']} onChange={e=>onChange({...s,[key]:e.target.checked})}/></label>)}
 <label className="property-row">{t('Visible')}<input type="checkbox" checked={s.visible} onChange={e=>onChange({...s,visible:e.target.checked})}/></label><label className="property-row">{t('Cadre')}<select value={s.frame} onChange={e=>onChange({...s,frame:Number(e.target.value) as 0|1|2})}><option value="0">{t('Masqué, non imprimé')}</option><option value="1">{t('Affiché et imprimé')}</option><option value="2">{t('Affiché, non imprimé')}</option></select></label>
 <div className="reference-actions"><button onClick={()=>onClip(false)}>{t('Délimiter : rectangle')}</button><button onClick={()=>onClip(true)}>{t('Délimiter : polygone')}</button></div>{s.clip&&<div className="reference-actions"><button onClick={()=>onChange({...s,clipEnabled:!s.clipEnabled})}>{t(s.clipEnabled?'Désactiver la limite':'Activer la limite')}</button><button onClick={()=>onChange({...s,clip:undefined,clipEnabled:false})}>{t('Supprimer la limite')}</button></div>}
 <button className="wide" onClick={()=>onChange({...s,front:!s.front})}>{t(s.front?'Envoyer à l’arrière':'Mettre au premier plan')}</button>
 {source?.kind==='pdf'&&<><label className="property-row">{t('Accrochages PDF')}<input type="checkbox" checked={s.pdfSnap} disabled={!page?.snaps?.length} onChange={e=>onChange({...s,pdfSnap:e.target.checked})}/></label><p>{t(page?.snaps?.length?'Extrémités et milieux des tracés vectoriels PDF. Les centres et intersections PDF ne sont pas pris en charge.':'Cette page ne fournit pas de points vectoriels exploitables ; aucun accrochage aux pixels.')}</p></>}
 </fieldset>{locked&&<p>{t('Calque verrouillé : déverrouillez-le pour éditer cet objet.')}</p>}</>;
}
