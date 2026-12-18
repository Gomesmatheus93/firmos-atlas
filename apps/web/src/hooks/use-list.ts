import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import type { Paginated } from '@/lib/types';

export interface ListState {
  page: number;
  pageSize: number;
  search: string;
  q: string;
  sort?: string;
  dir: 'asc' | 'desc';
  filters: Record<string, string | undefined>;
  setPage: (p: number) => void;
  setPageSize: (n: number) => void;
  setSearch: (s: string) => void;
  toggleSort: (key: string) => void;
  setFilter: (k: string, v: string | undefined) => void;
  clearFilters: () => void;
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useListState(initial?: { sort?: string; dir?: 'asc' | 'desc'; filters?: Record<string, string | undefined>; pageSize?: number; search?: string }): ListState {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initial?.pageSize ?? 20);
  const [search, setSearchRaw] = useState(initial?.search ?? '');
  const q = useDebounced(search);
  const [sort, setSort] = useState<string | undefined>(initial?.sort);
  const [dir, setDir] = useState<'asc' | 'desc'>(initial?.dir ?? 'desc');
  const [filters, setFilters] = useState<Record<string, string | undefined>>(initial?.filters ?? {});

  useEffect(() => setPage(1), [q]);

  return {
    page,
    pageSize,
    search,
    q,
    sort,
    dir,
    filters,
    setPage,
    setPageSize: (n) => {
      setPageSize(n);
      setPage(1);
    },
    setSearch: setSearchRaw,
    toggleSort: (key) => {
      if (sort === key) setDir(dir === 'asc' ? 'desc' : 'asc');
      else {
        setSort(key);
        setDir('asc');
      }
    },
    setFilter: (k, v) => {
      setFilters((f) => ({ ...f, [k]: v }));
      setPage(1);
    },
    clearFilters: () => {
      setFilters(initial?.filters ?? {});
      setPage(1);
    },
  };
}

/** Consulta paginada padrão: GET path?page&pageSize&q&sort&dir&filtros */
export function useList<T>(key: string, path: string, s: ListState, extra?: Record<string, unknown>, enabled = true) {
  const params = { page: s.page, pageSize: s.pageSize, q: s.q, sort: s.sort, dir: s.sort ? s.dir : undefined, ...s.filters, ...extra };
  return useQuery({
    queryKey: [key, params],
    queryFn: () => get<Paginated<T>>(path, params),
    placeholderData: keepPreviousData,
    enabled,
  });
}
