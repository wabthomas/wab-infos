'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Printer } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { useRhNotice } from './use-rh-notice';
import { saveBlobToAndroid } from '@wab-infos/shared';
import { fetchRedaction, redactionPublicPath } from '@/lib/redaction/public-path';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { parseSheetFilter, type SheetType } from '@/lib/redaction/rh/record-sheets';
import type { SheetData } from '@/lib/redaction/rh/record-sheet-pdf';

const titles: Record<SheetType,string> = { presence:'Présence', prestations:'Prestations', paiements:'Paiements' };
type NativePdfBridge = { openExternalUrl?: (url:string)=>void; openExternal?: (url:string)=>void };

export function RecordSheets({ type: fixedType, admin = false, allowPayments = true }: { type?: SheetType; admin?: boolean; allowPayments?: boolean }) {
  const today=kinshasaToday();
  const [type,setType]=useState<SheetType>(fixedType??'presence');
  const [start,setStart]=useState(`${today.slice(0,4)}-01-01`);
  const [end,setEnd]=useState(today);
  const [person,setPerson]=useState('');
  const [people,setPeople]=useState<{id:string;firstName:string;lastName:string;jobTitle?:string;team?:string;startDate:string|null;archived:boolean}[]>([]);
  const [searchQuery,setSearchQuery]=useState('');
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(15);
  const [busy,setBusy]=useState(false);
  const [browserUrl,setBrowserUrl]=useState('');
  const [error,setError]=useRhNotice('error');
  const [message,setMessage]=useRhNotice('success');
  useEffect(()=>{if(!admin)return;const controller=new AbortController();fetchRedaction('/api/redaction/rh/collaborateurs',{cache:'no-store',signal:controller.signal})
    .then(async r=>{if(!r.ok)throw new Error('Liste des collaborateurs indisponible.');setPeople((await r.json()).collaborators??[]);})
    .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Liste indisponible.');});return ()=>controller.abort();},[admin,setError]);
  useEffect(()=>{if(!browserUrl)return;const timeout=window.setTimeout(()=>setBrowserUrl(''),600_000);return ()=>window.clearTimeout(timeout);},[browserUrl]);

  async function prepare(action:'download'|'print'){
    setError('');setMessage('');setBrowserUrl('');
    if(admin&&!person){setError('Sélectionnez un collaborateur.');return;}
    const filter=parseSheetFilter({type,start,end,...(admin?{collaboratorId:person}:{})});
    if(!filter){setError('Sélectionnez une période valide d’un an maximum.');return;}
    setBusy(true);
    try {
      const response=await fetchRedaction('/api/redaction/rh/fiches-exports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(filter),cache:'no-store'});
      const data=await response.json() as SheetData & {exportId:string};
      if(!response.ok)throw new Error((data as unknown as {error?:string}).error||'Fiche indisponible.');
      const { buildRecordSheetPdf }=await import('@/lib/redaction/rh/record-sheet-pdf');
      const blob=await buildRecordSheetPdf(data);
      if(action==='download' && await saveBlobToAndroid(blob, `fiche-rh-${type}-${start}-${end}.pdf`, 'application/pdf')){setMessage('Fiche enregistrée dans vos fichiers.');setBusy(false);return;}
      // Un blob: appartient à la WebView de l'APK et ne s'ouvre pas dans Chrome.
      // Une URL HTTPS courte, sans cookie, permet au navigateur externe de lire ce PDF.
      const query=new URLSearchParams({exportId:String(data.exportId),type,...(admin?{collaboratorId:person}:{})});
      const linkResponse=await fetchRedaction(`/api/redaction/rh/fiches-exports/lien?${query}`,{method:'POST',headers:{'Content-Type':'application/pdf'},body:blob,cache:'no-store'});
      const linkData=await linkResponse.json();
      if(!linkResponse.ok)throw new Error(linkData.error||'Lien PDF indisponible.');
      const url=new URL(redactionPublicPath(`/api/redaction/rh/fiches-exports/lien/${linkData.token}`),window.location.href).href;
      setBrowserUrl(url);
      const native=(window as unknown as {AndroidBridge?:NativePdfBridge}).AndroidBridge;
      if(native?.openExternalUrl) native.openExternalUrl(url);
      else if(native?.openExternal) native.openExternal(url);
      if(action==='download' && !(window as unknown as {AndroidBridge?:NativePdfBridge}).AndroidBridge){
        const local=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=local;anchor.download=`fiche-rh-${type}-${start}-${end}.pdf`;document.body.append(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(local),60_000);
        setMessage('Fiche téléchargée. Elle peut également être ouverte dans le navigateur ci-dessous.');
      }else setMessage('Fiche prête. Ouvrez son lien HTTPS dans votre navigateur pour imprimer ou enregistrer le PDF. Lien valable 10 minutes.');
    }catch(e){setError(e instanceof Error?e.message:'Impossible de préparer le PDF.');}
    finally{setBusy(false);}
  }

  async function copyLink(){try{await navigator.clipboard.writeText(browserUrl);setMessage('Lien copié. Collez-le dans Chrome ou votre navigateur externe (valable 10 minutes).');}catch{setError('Copie impossible : sélectionnez le lien ci-dessous et copiez-le manuellement.');}}
  async function openLink(event:React.MouseEvent<HTMLAnchorElement>){
    const bridge=(window as unknown as {AndroidBridge?:NativePdfBridge}).AndroidBridge;
    if(!bridge)return; // Sur le Web, l'URL HTTPS s'ouvre directement dans un nouvel onglet.
    event.preventDefault();
    try {
      if(bridge.openExternalUrl){bridge.openExternalUrl(browserUrl);return;}
      if(bridge.openExternal){bridge.openExternal(browserUrl);return;}
      // L'APK peut ne pas implémenter l'ouverture externe. Ne pas ouvrir une page WebView vide.
      if(navigator.share){await navigator.share({title:'Fiche RH PDF',url:browserUrl});return;}
      await copyLink();
    }catch(e){if(e instanceof DOMException&&e.name==='AbortError')return;await copyLink();}
  }

  const selectPerson = (nextId: string) => {
    setPerson(nextId);
    setBrowserUrl('');
    const selected = people.find((p) => p.id === nextId);
    if (selected?.startDate) {
      setStart(selected.startDate > `${today.slice(0, 4)}-01-01` ? selected.startDate : `${today.slice(0, 4)}-01-01`);
    }
  };
  const filteredPeople = people.filter((p) =>
    matchesSearchQuery(searchQuery, [p.firstName, p.lastName, p.jobTitle, p.team, p.archived ? 'archivé' : 'actif']),
  );
  const totalPages = Math.max(1, Math.ceil(filteredPeople.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPeople = filteredPeople.slice((safePage - 1) * pageSize, safePage * pageSize);

  return <section className="space-y-3.5 rounded-xl border border-border bg-card p-4 print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-lg font-bold">Fiches individuelles · {titles[type]}</h2>
      {admin && (
        <RhTableSearch
          value={searchQuery}
          onChange={(val) => { setSearchQuery(val); setPage(1); }}
          placeholder="Rechercher un collaborateur…"
          ariaLabel="Rechercher un collaborateur pour la fiche"
          className="hidden w-64 lg:flex"
        />
      )}
    </div>
    <form onSubmit={e=>{e.preventDefault();void prepare('download');}} className="flex flex-wrap items-end gap-2.5">
      {!fixedType&&<label className="text-xs font-semibold text-muted-foreground">Fiche<select value={type} onChange={e=>{setType(e.target.value as SheetType);setBrowserUrl('');}} className="mt-1 block h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground">{Object.entries(titles).filter(([key])=>allowPayments||key!=='paiements').map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>}
      {admin&&<label className="text-xs font-semibold text-muted-foreground">Collaborateur<select value={person} required onChange={e=>selectPerson(e.target.value)} className="mt-1 block h-9 max-w-64 rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground"><option value="">Sélectionner…</option>{people.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}{p.archived?' (archivé)':''}</option>)}</select></label>}
      <label className="text-xs font-semibold text-muted-foreground">Du<input type="date" required min="1900-01-01" value={start} onChange={e=>{setStart(e.target.value);setBrowserUrl('');}} className="mt-1 block h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground" /></label>
      <label className="text-xs font-semibold text-muted-foreground">Au<input type="date" required min={start||'1900-01-01'} max={today} value={end} onChange={e=>{setEnd(e.target.value);setBrowserUrl('');}} className="mt-1 block h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground" /></label>
      <button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"><Download className="h-3.5 w-3.5" />Préparer / télécharger</button>
      <button type="button" disabled={busy} onClick={()=>void prepare('print')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-bold disabled:opacity-50"><Printer className="h-3.5 w-3.5" />Préparer pour imprimer</button>
    </form>
    {admin && people.length > 0 && (
      <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">Collaborateur</th>
              <th className="px-3 py-2 font-semibold">Arrivée</th>
              <th className="px-3 py-2 font-semibold">Statut</th>
              <th className="px-3 py-2 text-right font-semibold">Sélection</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pagedPeople.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">Aucun collaborateur pour cette recherche.</td></tr>
            ) : pagedPeople.map((p) => {
              const isSelected = person === p.id;
              return (
                <tr key={p.id} className={`transition-colors ${isSelected ? 'bg-primary/[0.06]' : 'hover:bg-muted/30'}`}>
                  <td className="px-3 py-2 font-semibold text-foreground">{p.firstName} {p.lastName}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{p.startDate || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.archived ? 'bg-muted text-muted-foreground' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}`}>
                      {p.archived ? 'Archivé' : 'Actif'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => selectPerson(p.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                      {isSelected ? 'Sélectionné' : 'Sélectionner'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <RhTablePagination
          totalItems={filteredPeople.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          ariaLabel="Pagination des collaborateurs fiches"
        />
      </div>
    )}
    {error&&<p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}{message&&<p role="status" className="text-xs text-primary">{message}</p>}
    {browserUrl&&<div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm"><p className="font-semibold">Fiche prête · lien confidentiel valable 10 minutes</p><div className="flex flex-wrap gap-2"><a href={browserUrl} target="_blank" rel="noopener noreferrer" onClick={e=>void openLink(e)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"><ExternalLink className="h-4 w-4" />Ouvrir dans un navigateur / imprimer</a><button type="button" onClick={()=>void copyLink()} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs"><Copy className="h-4 w-4" />Copier le lien</button></div><input aria-label="Lien PDF à ouvrir dans un navigateur externe" readOnly value={browserUrl} onFocus={e=>e.target.select()} className="w-full rounded-lg border border-border bg-background p-2 text-xs" /><p className="text-xs text-muted-foreground">Dans l’APK, si l’ouverture directe n’est pas proposée, partagez le lien vers Chrome ou copiez-collez-le dans un navigateur. Ne le transmettez pas à une personne non autorisée.</p></div>}
  </section>;
}
