import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useBranchContext } from '@/contexts/BranchContext';
import { offlineDb, type LocalPurchasePaymentAllocation } from '@/lib/offlineDb';
import {
  cachePaymentAllocations,
  recordOfflineProduceSettlement,
  type SettlementAllocationInput,
  withNetworkTimeout,
} from '@/lib/offlineSyncEngine';

export interface PurchasePaymentAllocation {
  id: string;
  business_id: string;
  supplier_id: string;
  produce_purchase_id: string;
  supplier_payment_id: string | null;
  farmer_advance_id: string | null;
  allocation_type: 'payment' | 'advance_deduction';
  amount: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  payment_method?: string | null;
  payment_date?: string | null;
  reference_number?: string | null;
  advance_number?: string | null;
}

export interface SettleProducePurchasesInput {
  supplier_id: string;
  payment_date?: string;
  payment_amount: number;
  advance_amount?: number;
  payment_method?: string;
  reference_number?: string;
  notes?: string;
  allocations?: SettlementAllocationInput[] | null;
}

export interface SettlementResult {
  payment_id: string | null;
  cash_applied: number;
  advance_applied: number;
  total_applied: number;
  purchases_updated: number;
  is_offline?: boolean;
}

interface RawAllocationRow {
  id: string;
  business_id: string;
  supplier_id: string;
  produce_purchase_id: string;
  supplier_payment_id: string | null;
  farmer_advance_id: string | null;
  allocation_type: string;
  amount: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  supplier_payments?: {
    payment_method?: string | null;
    payment_date?: string | null;
    reference_number?: string | null;
  } | null;
  farmer_advances?: {
    advance_number?: string | null;
  } | null;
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

async function getLocalAllocations(
  businessId?: string,
  purchaseId?: string,
  supplierId?: string
): Promise<PurchasePaymentAllocation[]> {
  if (!businessId) return [];
  try {
    let rows = await offlineDb.purchase_payment_allocations
      .where('business_id')
      .equals(businessId)
      .toArray();
    if (purchaseId) rows = rows.filter((r) => r.produce_purchase_id === purchaseId);
    if (supplierId) rows = rows.filter((r) => r.supplier_id === supplierId);
    rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    return rows.map((r) => ({
      ...r,
      supplier_payment_id: r.supplier_payment_id ?? null,
      farmer_advance_id: r.farmer_advance_id ?? null,
      notes: r.notes ?? null,
      created_by: r.created_by ?? null,
    }));
  } catch {
    return [];
  }
}

export function usePurchaseAllocations(
  businessId?: string,
  options?: { purchaseId?: string; supplierId?: string; enabled?: boolean }
) {
  const purchaseId = options?.purchaseId;
  const supplierId = options?.supplierId;
  const isEnabled =
    Boolean(businessId) &&
    Boolean(purchaseId || supplierId) &&
    (options?.enabled ?? true);

  const { data: allocations = [], isLoading: loading } = useQuery({
    queryKey: ['payment-allocations', businessId, purchaseId ?? null, supplierId ?? null],
    queryFn: async (): Promise<PurchasePaymentAllocation[]> => {
      if (!businessId) return [];
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return getLocalAllocations(businessId, purchaseId, supplierId);
      }

      try {
        let query = supabase
          .from('purchase_payment_allocations')
          .select(
            '*, supplier_payments(payment_method, payment_date, reference_number), farmer_advances(advance_number)'
          )
          .eq('business_id', businessId)
          .order('created_at', { ascending: false });

        if (purchaseId) {
          query = query.eq('produce_purchase_id', purchaseId);
        }
        if (supplierId) {
          query = query.eq('supplier_id', supplierId);
        }

        const { data, error } = await query;
        if (error) {
          if (isMissingRelationError(error)) {
            return getLocalAllocations(businessId, purchaseId, supplierId);
          }
          throw error;
        }

        const mapped: PurchasePaymentAllocation[] = (
          (data || []) as unknown as RawAllocationRow[]
        ).map((row) => ({
          id: row.id,
          business_id: row.business_id,
          supplier_id: row.supplier_id,
          produce_purchase_id: row.produce_purchase_id,
          supplier_payment_id: row.supplier_payment_id,
          farmer_advance_id: row.farmer_advance_id,
          allocation_type:
            row.allocation_type === 'advance_deduction' ? 'advance_deduction' : 'payment',
          amount: Number(row.amount) || 0,
          notes: row.notes,
          created_by: row.created_by,
          created_at: row.created_at,
          payment_method: row.supplier_payments?.payment_method ?? null,
          payment_date: row.supplier_payments?.payment_date ?? null,
          reference_number: row.supplier_payments?.reference_number ?? null,
          advance_number: row.farmer_advances?.advance_number ?? null,
        }));

        cachePaymentAllocations(
          mapped.map((m) => ({
            id: m.id,
            business_id: m.business_id,
            supplier_id: m.supplier_id,
            produce_purchase_id: m.produce_purchase_id,
            supplier_payment_id: m.supplier_payment_id,
            farmer_advance_id: m.farmer_advance_id,
            allocation_type: m.allocation_type,
            amount: m.amount,
            notes: m.notes,
            created_by: m.created_by,
            created_at: m.created_at,
          })) as LocalPurchasePaymentAllocation[]
        ).catch(() => {});

        return mapped;
      } catch (err) {
        console.warn('Error fetching payment allocations, using local cache:', err);
        return getLocalAllocations(businessId, purchaseId, supplierId);
      }
    },
    enabled: isEnabled,
    staleTime: 60 * 1000,
  });

  return { allocations, loading };
}

export function useProduceSettlements(businessId?: string) {
  const { toast } = useToast();
  const { selectedBranchId } = useBranchContext();
  const queryClient = useQueryClient();

  const settleMutation = useMutation({
    mutationFn: async (input: SettleProducePurchasesInput): Promise<SettlementResult> => {
      if (!businessId) throw new Error('Business not found');

      const offlinePayload = {
        business_id: businessId,
        branch_id: selectedBranchId || null,
        supplier_id: input.supplier_id,
        payment_date: input.payment_date,
        payment_amount: input.payment_amount,
        advance_amount: input.advance_amount ?? 0,
        payment_method: input.payment_method || 'cash',
        reference_number: input.reference_number || null,
        notes: input.notes || null,
        allocations: input.allocations || null,
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return recordOfflineProduceSettlement(offlinePayload);
      }

      try {
        const res = await withNetworkTimeout(
          (async () => {
            const { data, error } = await supabase.rpc('settle_produce_purchases', {
              p_business_id: businessId,
              p_supplier_id: input.supplier_id,
              p_branch_id: selectedBranchId || null,
              p_payment_date: input.payment_date || new Date().toISOString().split('T')[0],
              p_payment_amount: input.payment_amount || 0,
              p_advance_amount: input.advance_amount ?? 0,
              p_payment_method: input.payment_method || 'cash',
              p_reference_number: input.reference_number || null,
              p_notes: input.notes || null,
              p_allocations: input.allocations ? (input.allocations as unknown as never) : null,
            });
            if (error) throw error;
            return data as Record<string, unknown>;
          })(),
          6000,
          'Timeout settling produce purchases'
        );

        return {
          payment_id: (res?.payment_id as string) || null,
          cash_applied: Number(res?.cash_applied) || 0,
          advance_applied: Number(res?.advance_applied) || 0,
          total_applied: Number(res?.total_applied) || 0,
          purchases_updated: Number(res?.purchases_updated) || 0,
          is_offline: false,
        };
      } catch (err) {
        if (isNetworkFailure(err)) {
          return recordOfflineProduceSettlement(offlinePayload);
        }
        throw err;
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['produce-purchases', businessId] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['farmer-advances', businessId] });
      queryClient.invalidateQueries({ queryKey: ['payment-allocations', businessId] });

      toast({
        title: result.is_offline ? 'Settlement Saved Locally (Offline)' : 'Settlement Recorded',
        description: result.is_offline
          ? `Allocated across ${result.purchases_updated} ${result.purchases_updated === 1 ? 'delivery' : 'deliveries'} offline. Will sync when online.`
          : `Applied Le ${result.total_applied.toLocaleString()} across ${result.purchases_updated} ${result.purchases_updated === 1 ? 'delivery' : 'deliveries'}.`,
      });
    },
    onError: (err) => {
      toast({
        title: 'Settlement Failed',
        description: err instanceof Error ? err.message : 'Unable to record settlement.',
        variant: 'destructive',
      });
    },
  });

  return {
    settlePurchases: (input: SettleProducePurchasesInput) => settleMutation.mutateAsync(input),
    isSettling: settleMutation.isPending,
  };
}
