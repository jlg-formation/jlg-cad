import {createPortal} from 'react-dom';
import {useEffect,useId,useRef,useState} from 'react';
import {ViewportIcon,PolylineIcon,RectangleIcon} from './cad-icons';
import {t} from './i18n';
import type {ViewportMode} from './viewports';
const viewportMenuLabels={rectangle:'Fenêtre rectangulaire',polygon:'Fenêtre polygonale',object:'Fenêtre depuis un contour fermé'};
const viewportMenuIcons={rectangle:ViewportIcon,polygon:PolylineIcon,object:RectangleIcon};
export function ViewportMenu({disabled,active,mode,onAction}:{disabled:boolean;active:boolean;mode:ViewportMode;onAction:(action:ViewportMode)=>void}){
 const [position,setPosition]=useState<{left:number;top:number;maxHeight:number}|null>(null);
 const root=useRef<HTMLSpanElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),scope=useId();
 const actions:ViewportMode[]=['rectangle','polygon','object'];
 useEffect(()=>{setPosition(null);},[disabled,active,mode]);
 useEffect(()=>{
  if(!position)return;
  const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)&&!menu.current?.contains(e.target as Node))setPosition(null);};
  const hide=()=>setPosition(null);
  document.addEventListener('pointerdown',close);window.addEventListener('resize',hide);window.addEventListener('scroll',hide,true);
  return()=>{document.removeEventListener('pointerdown',close);window.removeEventListener('resize',hide);window.removeEventListener('scroll',hide,true);};
 },[position]);
 const open=(lastItem=false)=>{
  const rect=root.current!.getBoundingClientRect(),width=Math.min(264,window.innerWidth-16);
  setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),top:rect.bottom+6,maxHeight:Math.max(80,window.innerHeight-rect.bottom-14)});
  requestAnimationFrame(()=>{const buttons=menu.current?.querySelectorAll<HTMLButtonElement>('button');buttons?.[lastItem?actions.length-1:0]?.focus();});
 };
 const choose=(action:ViewportMode)=>{setPosition(null);trigger.current?.focus();onAction(action);};
 return <span ref={root} className="block-split-button" role="group" aria-label={t('Viewports')}>
  <button type="button" ref={trigger} className={'other-tools-trigger'+(position||active?' active':'')} disabled={disabled} aria-label={t('Viewports')} title={t('Viewports')} aria-haspopup="menu" aria-expanded={!!position} aria-controls={position?scope:undefined} onClick={()=>position?setPosition(null):open()} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();open(e.key==='ArrowUp');}}}><ViewportIcon size={18}/><svg width="7" height="5" viewBox="0 0 7 5" fill="none" stroke="currentColor" aria-hidden="true"><path d="m1 1 2.5 2.5L6 1"/></svg></button>
  {position&&createPortal(<div ref={menu} id={scope} className="other-tools-menu dimension-tools-menu viewport-tools-menu" role="menu" aria-label={t('Viewports')} style={position} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setPosition(null);}} onKeyDown={e=>{
   e.stopPropagation();const buttons=Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('button')),index=buttons.indexOf(document.activeElement as HTMLButtonElement);
   if(e.key==='Escape'){e.preventDefault();setPosition(null);trigger.current?.focus();}
   else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();}
  }}>{actions.map(action=>{const Icon=viewportMenuIcons[action];return <button key={action} type="button" role="menuitem" title={t(viewportMenuLabels[action])} onClick={()=>choose(action)}><Icon size={24}/><span>{t(viewportMenuLabels[action])}</span></button>;})}</div>,document.body)}
 </span>;
}
