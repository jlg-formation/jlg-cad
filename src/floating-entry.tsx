import {useState,type ComponentProps,type CSSProperties} from 'react';

// Pointer gestures pass through until keyboard focus explicitly enables editing.
// Keep the editor stationary while focus moves between its fields and buttons.
export function FloatingEntry({style,onFocus,onBlur,...props}:ComponentProps<'div'>){
 const [position,setPosition]=useState<Pick<CSSProperties,'left'|'top'>|null>(null);
 return <div {...props} style={{...style,...position}} onFocus={event=>{
  setPosition(current=>current??{left:style?.left,top:style?.top});
  onFocus?.(event);
 }} onBlur={event=>{
  if(!event.currentTarget.contains(event.relatedTarget))setPosition(null);
  onBlur?.(event);
 }}/>;
}
