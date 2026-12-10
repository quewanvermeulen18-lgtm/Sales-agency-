import { useCallback, useEffect, useState } from 'react';

/** Tiny data loader: runs `fn`, exposes data/error and a reload function. */
export function useQuery<T>(fn: () => PromiseLike<{ data: T | null; error: { message: string } | null }>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    setLoading(true);
    const res = await fn();
    setData(res.data);
    setError(res.error?.message ?? null);
    setLoading(false);
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load };
}
