import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useBranchContext } from '@/contexts/BranchContext';
import { offlineDb, type LocalFarmerAdvance } from '@/lib/offlineDb';
import {
  cacheFarmerAdvances,
  recordOfflineFarmerAdvance,
  withNetworkTimeout,
} from '@/lib/offlineSyncEngine';

export interface FarmerAdvance {
  id: string;
  business_id: string;
  branch_id: string | null;
  supplier_id: string;
  advance_number: string;
  advance_date: string;
  amount: number;
  amount_recovered: number;
  remaining_balance: number;
  disbursement_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'cheque' | 'wallet';
  reference_number: string | null;
  purpose: string | null;
  status: 'active' | 'partially_recovered' | 'recovered' | 'voided';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  supplier_name?: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface RecordFarmerAdvanceInput {
  supplier_id: string;
  supplier_name?: string;
  amount: number;
  advance_date?: string;
  disbursement_method?: 'cash' | 'mobile_money' | 'bank_transfer' | 'cheque' | 'wallet';
  reference_number?: string;
  purpose?: string;
  notes?: string;
}

interface RawAdvanceRow {
  id: string;
  business_id: string;
  branch_id: string | null;
  supplier_id: string;
  advance_number: string;
  advance_date: string;
  amount: number;
  amount_recovered: number;
  remaining_balance: number;
  disbursement_method: string;
  reference_number: string | null;
  purpose: string | null;
  status: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  suppliers?: { name?: string } | null;
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed')
  );
}

function normalizeMethod(method?: string): FarmerAdvance['disbursement_method'] {
  if (
    method === 'mobile_money' ||
    method === 'bank_transfer' ||
    method === 'cheque' ||
    method === 'wallet'
  ) {
    return method;
  }
  return 'cash';
}

function normalizeStatus(status?: string): FarmerAdvance['status'] {
  if (status === 'partially_recovered' || status === 'recovered' || status === 'voided') {
    return status;
  }
  return 'active';
}

async function getLocalFarmerAdvances(
  businessId?: string,
  branchId?: string | null,
  supplierId?: string
): Promise<FarmerAdvance[]> {
  if (!businessId) return [];
  try {
    let rows = await offlineDb.farmer_advances.where('business_id').equals(businessId).toArray();
    if (branchId) {
      rows = rows.filter((r) => !r.branch_id || r.branch_id === branchId);
    }
    if (supplierId) {
      rows = rows.filter((r) => r.supplier_id === supplierId);
    }
    rows.sort((a, b) => (b.advance_date || '').localeCompare(a.advance_date || ''));
    return rows.map((r) => ({
      ...r,
      branch_id: r.branch_id ?? null,
      reference_number: r.reference_number ?? null,
      purpose: r.purpose ?? null,
      notes: r.notes ?? null,
      created_by: r.created_by ?? null,
    }));
  } catch {
    return [];
  }
}

export function useFarmerAdvances(
  businessId?: string,
  options?: { enabled?: boolean; supplierId?: string }
) {
  const { toast } = useToast();
  const { selectedBranchId, branchResolved } = useBranchContext();
  const queryClient = useQueryClient();
  const supplierId = options?.supplierId;
  const isEnabled = Boolean(businessId) && branchResolved && (options?.enabled ?? true);
  const queryKey = ['farmer-advances', businessId, selectedBranchId, supplierId ?? null];

  const { data: advances = [], isLoading: loading, error } = useQuery({
    queryKey,
    queryFn: async (): Promise<FarmerAdvance[]> => {
      if (!businessId) return [];
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return getLocalFarmerAdvances(businessId, selectedBranchId, supplierId);
      }

      try {
        let query = supabase
          .from('farmer_advances')
          .select('*, suppliers(name)')
          .eq('business_id', businessId)
          .order('advance_date', { ascending: false })
          .order('created_at', { ascending: false });

        if (selectedBranchId) {
          query = query.eq('branch_id', selectedBranchId);
        }
        if (supplierId) {
          query = query.eq('supplier_id', supplierId);
        }

        const { data, error: fetchError } = await query;
        if (fetchError) {
          if (isMissingRelationError(fetchError)) {
            return getLocalFarmerAdvances(businessId, selectedBranchId, supplierId);
          }
          throw fetchError;
        }

        const mapped: FarmerAdvance[] = ((data || []) as unknown as RawAdvanceRow[]).map((row) => ({
          id: row.id,
          business_id: row.business_id,
          branch_id: row.branch_id,
          supplier_id: row.supplier_id,
          advance_number: row.advance_number,
          advance_date: row.advance_date,
          amount: Number(row.amount) || 0,
          amount_recovered: Number(row.amount_recovered) || 0,
          remaining_balance: Number(row.remaining_balance) || 0,
          disbursement_method: normalizeMethod(row.disbursement_method),
          reference_number: row.reference_number,
          purpose: row.purpose,
          status: normalizeStatus(row.status),
          notes: row.notes,
          created_by: row.created_by,
          created_at: row.created_at,
          updated_at: row.updated_at,
          supplier_name: row.suppliers?.name,
          is_offline: false,
          synced: true,
        }));

        cacheFarmerAdvances(mapped as LocalFarmerAdvance[]).catch(() => {});
        return mapped;
      } catch (err) {
        console.warn('Error fetching farmer advances, using local cache:', err);
        return getLocalFarmerAdvances(businessId, selectedBranchId, supplierId);
      }
    },
    enabled: isEnabled,
    staleTime: 2 * 60 * 1000,
  });

  useEffect(() => {
    if (!isEnabled) return;
    const channel = supabase
      .channel(`farmer-advances-${businessId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'farmer_advances' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['farmer-advances', businessId] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isEnabled, businessId, queryClient]);

  const recordMutation = useMutation({
    mutationFn: async (input: RecordFarmerAdvanceInput): Promise<FarmerAdvance> => {
      if (!businessId) throw new Error('Business not found');

      const offlinePayload = {
        business_id: businessId,
        branch_id: selectedBranchId || null,
        supplier_id: input.supplier_id,
        supplier_name: input.supplier_name,
        amount: input.amount,
        advance_date: input.advance_date,
        disbursement_method: input.disbursement_method || 'cash',
        reference_number: input.reference_number || null,
        purpose: input.purpose || null,
        notes: input.notes || null,
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const local = await recordOfflineFarmerAdvance(offlinePayload);
        return {
          ...local,
          branch_id: local.branch_id ?? null,
          reference_number: local.reference_number ?? null,
          purpose: local.purpose ?? null,
          notes: local.notes ?? null,
          created_by: local.created_by ?? null,
        };
      }

      try {
        const created = await withNetworkTimeout(
          (async () => {
            const { data, error: rpcError } = await supabase.rpc('record_farmer_advance', {
              p_business_id: businessId,
              p_supplier_id: input.supplier_id,
              p_amount: input.amount,
              p_branch_id: selectedBranchId || null,
              p_advance_date: input.advance_date || new Date().toISOString().split('T')[0],
              p_disbursement_method: input.disbursement_method || 'cash',
              p_reference_number: input.reference_number || null,
              p_purpose: input.purpose || null,
              p_notes: input.notes || null,
            });
            if (rpcError) throw rpcError;
            return data;
          })(),
          5000,
          'Timeout recording farmer advance'
        );

        const enriched: FarmerAdvance = {
          ...(created as unknown as FarmerAdvance),
          disbursement_method: normalizeMethod(created.disbursement_method),
          status: normalizeStatus(created.status),
          amount: Number(created.amount) || 0,
          amount_recovered: Number(created.amount_recovered) || 0,
          remaining_balance: Number(created.remaining_balance) || 0,
          supplier_name: input.supplier_name,
          is_offline: false,
          synced: true,
        };

        await cacheFarmerAdvances([enriched as LocalFarmerAdvance]).catch(() => {});
        return enriched;
      } catch (err) {
        if (isNetworkFailure(err)) {
          const local = await recordOfflineFarmerAdvance(offlinePayload);
          return {
            ...local,
            branch_id: local.branch_id ?? null,
            reference_number: local.reference_number ?? null,
            purpose: local.purpose ?? null,
            notes: local.notes ?? null,
            created_by: local.created_by ?? null,
          };
        }
        throw err;
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['farmer-advances', businessId] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      toast({
        title: result.is_offline ? 'Advance Saved Locally (Offline)' : 'Farmer Advance Recorded',
        description: result.is_offline
          ? `${result.advance_number} saved on device and will sync when online.`
          : `${result.advance_number} issued — active advance balance updated.`,
      });
    },
    onError: (err) => {
      toast({
        title: 'Failed to Record Advance',
        description: err instanceof Error ? err.message : 'Please check the advance details.',
        variant: 'destructive',
      });
    },
  });

  return {
    advances,
    loading,
    error: error?.message || null,
    recordAdvance: (input: RecordFarmerAdvanceInput) => recordMutation.mutateAsync(input),
    isRecording: recordMutation.isPending,
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
}
