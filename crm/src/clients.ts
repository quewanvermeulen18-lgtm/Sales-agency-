import { supabase } from './supabase';
import { useQuery } from './useQuery';
import type { Client } from './types';

export function useClients() {
  return useQuery<Client[]>(() => supabase.from('clients').select('*').order('name'), []);
}
