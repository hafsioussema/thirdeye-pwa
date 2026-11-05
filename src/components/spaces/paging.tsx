'use client';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
export function Paging({page,total,pageSize,busy,onPage}:{page:number;total:number;pageSize:number;busy:boolean;onPage:(page:number)=>void}) {
 const t=useTranslations('Phase2');const pages=Math.max(1,Math.ceil(total/pageSize));
 return <nav className="flex flex-wrap items-center gap-3" aria-label={t('pagination')}><Button variant="outline" disabled={busy||page<=1} onClick={()=>onPage(page-1)}>{t('previous')}</Button><span role="status">{t('page',{page,pages,total})}</span><Button variant="outline" disabled={busy||page>=pages} onClick={()=>onPage(page+1)}>{t('next')}</Button></nav>;
}
