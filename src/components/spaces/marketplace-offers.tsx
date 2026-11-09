'use client';
import { useEffect,useState } from 'react';
import { useTranslations } from 'next-intl';
import { sessionFetch } from '@/lib/client/api';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Paging } from './paging';
interface Offer {id:string;title:string;storeId:string;spaceId:string;pricePerDay:number;store:{name:string};space:{name:string;surfaceArea:number}}
export function MarketplaceOffers({onChoose}:{onChoose:(store:string,space:string)=>void}){
 const t=useTranslations('Phase2');const [filters,setFilters]=useState<Record<string,string>>({}),[page,setPage]=useState(1),[items,setItems]=useState<Offer[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const query=new URLSearchParams({page:String(page),pageSize:'12',...Object.fromEntries(Object.entries(filters).filter(([,v])=>v))}).toString();
 useEffect(()=>{const abort=new AbortController();async function load(){await Promise.resolve();if(abort.signal.aborted)return;setLoading(true);setError('');try{const r=await sessionFetch(`/api/marketplace/offers?${query}`,{signal:abort.signal});if(!r.ok)throw Error();const data=await r.json();if(!abort.signal.aborted){setItems(data.items);setTotal(data.total);if(page>1&&!data.items.length)setPage(Math.max(1,Math.ceil(data.total/12)));}}catch{if(!abort.signal.aborted)setError(t('loadError'));}finally{if(!abort.signal.aborted)setLoading(false);}}void load();return()=>abort.abort();},[query,reload,t,page]);
 return <details className="border border-input rounded-lg p-4"><summary className="min-h-11 cursor-pointer font-semibold">{t('marketplace')}</summary><form className="grid gap-3 sm:grid-cols-3 mt-3" onSubmit={e=>{e.preventDefault();setFilters(Object.fromEntries(Array.from(new FormData(e.currentTarget).entries()).map(([k,v])=>[k,String(v)])));setPage(1);}}>{['search','city','minSurface','maxSurface','minPricePerDay','maxPricePerDay'].map(key=><div key={key}><Label htmlFor={`market-${key}`}>{t(key==='search'?'offerSearch':key)}</Label><Input id={`market-${key}`} name={key} type={key==='search'||key==='city'?'text':'number'} min="0" step="any" maxLength={120}/></div>)}<Button type="submit" disabled={loading}>{t('apply')}</Button></form>
 {loading&&<p role="status">{t('loading')}</p>}{error&&<p role="alert">{error}<Button variant="outline" onClick={()=>setReload(n=>n+1)}>{t('retry')}</Button></p>}
 <div className="grid gap-3 sm:grid-cols-2 my-3">{items.map(o=><article key={o.id} className="border border-border rounded-md p-3"><h3 className="font-semibold">{o.title}</h3><p>{o.store.name} / {o.space.name}</p><p>{o.space.surfaceArea} m² · {o.pricePerDay} TND/j</p><Button variant="outline" onClick={()=>onChoose(o.storeId,o.spaceId)}>{t('viewOffer')}</Button></article>)}</div>{!loading&&!items.length&&<p>{t('empty')}</p>}<Paging page={page} total={total} pageSize={12} busy={loading} onPage={setPage}/></details>;
}
