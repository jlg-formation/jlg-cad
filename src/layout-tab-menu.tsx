import {useEffect,useRef,useState} from 'react';
import {ContextMenu} from './context-menu';
import {t} from './i18n';
import type {Layout} from './model';

export type LayoutMenuTarget={id:string;x:number;y:number};
export function LayoutTabMenu({target,layouts,onClose,onRename,onDuplicate,onDelete,onPdf}:{target:LayoutMenuTarget;layouts:Layout[];onClose:()=>void;onRename:(id:string,name:string)=>void;onDuplicate:(id:string)=>void;onDelete:(id:string)=>void;onPdf:(id:string)=>void}){
 const layout=layouts.find(l=>l.id===target.id);
 const [action,setAction]=useState<'rename'|'delete'|null>(null);
 const [name,setName]=useState(layout?.name||'');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(action)dialog.current?.showModal();},[action]);
 if(!layout)return null;
 const close=()=>{onClose();};
 if(action)return <dialog ref={dialog} className="help-dialog save-dialog" aria-label={t(action==='rename'?'Renommer la présentation':'Supprimer la présentation')} onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>e.stopPropagation()}>
  <form onSubmit={e=>{e.preventDefault();if(action==='rename'){if(!name.trim())return;onRename(layout.id,name.trim());}else onDelete(layout.id);close();}}>
   <h2>{t(action==='rename'?'Renommer la présentation':'Supprimer la présentation')}</h2>
   {action==='rename'?<label>{t('Nom de présentation')}<input autoFocus required value={name} onFocus={e=>e.currentTarget.select()} onChange={e=>setName(e.target.value)}/></label>:<p>{t('Supprimer cette présentation et tout son contenu ?')} <strong>{layout.name}</strong></p>}
   <div className="new-actions"><button type="button" onClick={close}>{t('Annuler')}</button><button type="submit" className={action==='delete'?'delete':'primary'} disabled={action==='rename'&&!name.trim()}>{t(action==='rename'?'Renommer':'Supprimer')}</button></div>
  </form>
 </dialog>;
 // ContextMenu closes before running an action. Keep this owner mounted for dialogs.
 return <ContextMenu x={target.x} y={target.y} label="Menu contextuel de la présentation" onClose={reason=>{if(reason!=='action')close();}} groups={[
  [{label:'Renommer…',icon:'layoutRename',run:()=>setAction('rename')},{label:'Dupliquer',icon:'layoutDuplicate',run:()=>{onDuplicate(layout.id);close();}}],
  [{label:'Exporter en PDF…',icon:'layoutPdf',run:()=>{onPdf(layout.id);close();}}],
  [{label:'Supprimer',icon:'layoutDelete',run:()=>{if(layout.items.length)setAction('delete');else{onDelete(layout.id);close();}}}],
 ]}/>;
}
