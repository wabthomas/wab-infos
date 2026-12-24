'use client';

import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

/** Vérifie si tous les mots saisis correspondent aux champs concaténés (insensible aux accents et à la casse). */
export function matchesSearchQuery(query: string, fields: Array<string | number | null | undefined>): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const haystack = normalizeSearchText(fields.filter((v) => v !== null && v !== undefined && v !== '').join(' '));
  return normalizedQuery.split(/\s+/).every((token) => haystack.includes(token));
}

export function RhTableSearch({
  value,
  onChange,
  placeholder = 'Rechercher…',
  ariaLabel = 'Rechercher dans le tableau',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-8 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Effacer la recherche"
          className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function RhTablePagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  ariaLabel = 'Pagination du tableau',
}: {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (next: number) => void;
  onPageSizeChange: (next: number) => void;
  ariaLabel?: string;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);
  const pageButtons = Array.from(
    { length: Math.min(5, totalPages) },
    (_, index) => Math.max(1, Math.min(safePage - 2, totalPages - 4)) + index,
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-3 py-2 text-xs">
      <div className="flex items-center gap-3 text-muted-foreground">
        <span className="tabular-nums">
          {start}–{end} sur {totalItems}
        </span>
        <label className="inline-flex items-center gap-1.5">
          Lignes
          <select
            aria-label="Lignes par page"
            value={pageSize}
            onChange={(event) => {
              onPageSizeChange(Number(event.target.value));
              onPageChange(1);
            }}
            className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
          >
            <option value={15}>15</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </label>
      </div>
      {totalPages > 1 && (
        <nav aria-label={ariaLabel} className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label="Page précédente"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Précédent
          </button>
          {pageButtons.map((number) => (
            <button
              key={number}
              type="button"
              aria-current={safePage === number ? 'page' : undefined}
              onClick={() => onPageChange(number)}
              className={`rounded-md border px-2.5 py-1 font-semibold tabular-nums ${
                safePage === number
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background hover:bg-muted'
              }`}
            >
              {number}
            </button>
          ))}
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            aria-label="Page suivante"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-medium disabled:opacity-40"
          >
            Suivant <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </nav>
      )}
    </div>
  );
}
