'use client';
import { useEffect,useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/client/api';
interface Item {eventId:string;bookingId:string;kind:string;createdAt:string;readAt:string|null}
export function NotificationMenu(){
 const router=useRouter();const t=useTranslations('Phase2');const app=useTranslations('App');const [items,setItems]=useState<Item[]>([]),[error,setError]=useState(''),[open,setOpen]=useState(false),[busy,setBusy]=useState('');
 useEffect(()=>{let active=true;async function load(){const r=await api<Item[]>('/api/notifications/bookings');if(!active)return;if(r.ok){setItems(r.data);setError('');}else setError(t('loadError'));}void load();const timer=setInterval(()=>void load(),30000);const focus=()=>void load();window.addEventListener('focus',focus);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus);};},[t]);
 async function mark(item:Item){if(busy)return;setBusy(item.eventId);const r=await api('/api/notifications/bookings',{method:'PATCH',body:{eventId:item.eventId}});setBusy('');if(r.ok)setItems(old=>old.map(n=>n.eventId===item.eventId?{...n,readAt:new Date().toISOString()}:n));else setError(t('loadError'));}
 return <div className="relative"><Button variant="ghost" size="icon" aria-label={app('notifications')} aria-expanded={open} onClick={()=>setOpen(!open)}><Bell/>{items.some(n=>!n.readAt)&&<span className="absolute top-1 end-1 size-2 rounded-pill bg-primary"/>}</Button>
 {open&&<section aria-label={app('notifications')} className="absolute end-0 top-full z-50 w-[min(88vw,360px)] max-h-[70dvh] overflow-y-auto rounded-lg border border-input bg-card p-3 shadow-lg space-y-3"><h2 className="font-semibold">{app('notifications')}</h2>{error&&<p role="alert">{error}</p>}{!items.length&&<p>{t('noNotifications')}</p>}{items.map(n=><article key={n.eventId} className="border-b border-border pb-2 text-sm"><p>{t(`events.${n.kind}`)} #{n.bookingId.slice(-6)}</p><p>{new Date(n.createdAt).toLocaleString('fr-FR')}</p><p>{t(n.readAt?'read':'unread')}</p><a className="min-h-11 inline-flex items-center underline" href={`/app/reservations?booking=${n.bookingId}`} onClick={async e=>{e.preventDefault();await mark(n);router.push(`/app/reservations?booking=${n.bookingId}`);}}>{t('openBooking')}</a>{!n.readAt&&<Button variant="ghost" disabled={!!busy} onClick={()=>void mark(n)}>{t('markRead')}</Button>}</article>)}<Button variant="outline" onClick={()=>setOpen(false)}>{t('close')}</Button></section>}
 </div>;
}
