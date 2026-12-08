import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useBranchContext } from '@/contexts/BranchContext';
import { useEffect } from 'react';
import { offlineDb, type LocalProducePurchase } from '@/lib/offlineDb';
import {
  cacheProducePurchases,
  recordOfflineProducePurchase,
  withNetworkTimeout,
} from '@/lib/offlineSyncEngine';

export interface ProducePurchase {
  id: string;
  business_id: string;
  branch_id: string | null;
  supplier_id: string;
  inventory_item_id: string;
  purchase_number: string;
  purchase_date: string;
  quantity: number;
  unit_name: string;
  conversion_factor: number;
  base_quantity: number;
  unit_price: number;
  grade: string | null;
  deduction_pct: number;
  gross_amount: number;
  advance_deducted: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  payment_method: string | null;
  expense_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  supplier_name?: string;
  supplier_phone?: string | null;
  item_name?: string;
  base_unit?: string;
  is_offline?: boolean;
  synced?: boolean;
}

export interface RecordProducePurchaseInput {
  supplier_id: string;
  inventory_item_id: string;
  purchase_date?: string;
  quantity: number;
  unit_name: string;
  conversion_factor: number;
  unit_price: number;
  grade?: string;
  deduction_pct?: number;
  advance_deducted?: number;
  amount_paid?: number;
  payment_method?: string;
  notes?: string;
  record_expense?: boolean;
  supplier_name?: string;
  item_name?: string;
  base_unit?: string;
}

interface RawJoinedPurchaseRow {
  id: string;
  business_id: string;
  branch_id: string | null;
  supplier_id: string;
  inventory_item_id: string;
  purchase_number: string;
  purchase_date: string;
  quantity: number;
  unit_name: string;
  conversion_factor: number;
  base_quantity: number;
  unit_price: number;
  grade: string | null;
  deduction_pct: number;
  gross_amount: number;
  advance_deducted: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_status: string;
  payment_method: string | null;
  expense_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  suppliers?: { name?: string; phone?: string | null } | null;
  inventory?: { name?: string; base_unit?: string | null } | null;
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

async function getLocalProducePurchases(
  businessId?: string,
  branchId?: string | null,
  supplierId?: string
): Promise<ProducePurchase[]> {
  if (!businessId) return [];
  try {
    let rows = await offlineDb.produce_purchases.where('business_id').equals(businessId).toArray();
    if (branchId) {
      rows = rows.filter((r) => !r.branch_id || r.branch_id === branchId);
    }
    if (supplierId) {
      rows = rows.filter((r) => r.supplier_id === supplierId);
    }
    rows.sort((a, b) => (b.purchase_date || '').localeCompare(a.purchase_date || ''));
    return rows.map((r) => ({
      ...r,
      branch_id: r.branch_id ?? null,
      grade: r.grade ?? null,
      payment_method: r.payment_method ?? null,
      expense_id: r.expense_id ?? null,
      notes: r.notes ?? null,
      created_by: r.created_by ?? null,
    }));
  } catch {
    return [];
  }
}

export function useProducePurchases(
  businessId?: string,
  options?: { enabled?: boolean; supplierId?: string }
) {
  const { toast } = useToast();
  const { selectedBranchId, branchResolved } = useBranchContext();
  const queryClient = useQueryClient();
  const supplierId = options?.supplierId;
  const isEnabled = Boolean(businessId) && branchResolved && (options?.enabled ?? true);
  const queryKey = ['produce-purchases', businessId, selectedBranchId, supplierId ?? null];

  const { data: purchases = [], isLoading: loading, error } = useQuery({
    queryKey,
    queryFn: async (): Promise<ProducePurchase[]> => {
      if (!businessId) return [];
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return getLocalProducePurchases(businessId, selectedBranchId, supplierId);
      }

      try {
        let query = supabase
          .from('produce_purchases')
          .select('*, suppliers(name, phone), inventory(name, base_unit)')
          .eq('business_id', businessId)
          .order('purchase_date', { ascending: false })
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
            return getLocalProducePurchases(businessId, selectedBranchId, supplierId);
          }
          throw fetchError;
        }

        const mapped: ProducePurchase[] = ((data || []) as unknown as RawJoinedPurchaseRow[]).map(
          (row) => ({
            id: row.id,
            business_id: row.business_id,
            branch_id: row.branch_id,
            supplier_id: row.supplier_id,
            inventory_item_id: row.inventory_item_id,
            purchase_number: row.purchase_number,
            purchase_date: row.purchase_date,
            quantity: Number(row.quantity) || 0,
            unit_name: row.unit_name,
            conversion_factor: Number(row.conversion_factor) || 1,
            base_quantity: Number(row.base_quantity) || 0,
            unit_price: Number(row.unit_price) || 0,
            grade: row.grade,
            deduction_pct: Number(row.deduction_pct) || 0,
            gross_amount: Number(row.gross_amount) || 0,
            advance_deducted: Number(row.advance_deducted) || 0,
            net_payable: Number(row.net_payable) || 0,
            amount_paid: Number(row.amount_paid) || 0,
            balance_due: Number(row.balance_due) || 0,
            payment_status:
              row.payment_status === 'paid' || row.payment_status === 'partial'
                ? row.payment_status
                : 'unpaid',
            payment_method: row.payment_method,
            expense_id: row.expense_id,
            notes: row.notes,
            created_by: row.created_by,
            created_at: row.created_at,
            updated_at: row.updated_at,
            supplier_name: row.suppliers?.name,
            supplier_phone: row.suppliers?.phone ?? null,
            item_name: row.inventory?.name,
            base_unit: row.inventory?.base_unit || 'kg',
            is_offline: false,
            synced: true,
          })
        );

        cacheProducePurchases(mapped as LocalProducePurchase[]).catch(() => {});
        return mapped;
      } catch (err) {
        console.warn('Error fetching produce purchases, using local Dexie cache:', err);
        return getLocalProducePurchases(businessId, selectedBranchId, supplierId);
      }
    },
    enabled: isEnabled,
    staleTime: 2 * 60 * 1000,
  });

  useEffect(() => {
    if (!isEnabled) return;
    const channel = supabase
      .channel(`produce-purchases-${businessId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'produce_purchases' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['produce-purchases', businessId] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isEnabled, businessId, queryClient]);

  const recordMutation = useMutation({
    mutationFn: async (input: RecordProducePurchaseInput): Promise<ProducePurchase> => {
      if (!businessId) throw new Error('Business not found');

      const offlinePayload = {
        business_id: businessId,
        branch_id: selectedBranchId || null,
        supplier_id: input.supplier_id,
        inventory_item_id: input.inventory_item_id,
        purchase_date: input.purchase_date,
        quantity: input.quantity,
        unit_name: input.unit_name,
        conversion_factor: input.conversion_factor,
        unit_price: input.unit_price,
        grade: input.grade || null,
        deduction_pct: input.deduction_pct ?? 0,
        advance_deducted: input.advance_deducted ?? 0,
        amount_paid: input.amount_paid ?? 0,
        payment_method: input.payment_method || null,
        notes: input.notes || null,
        record_expense: Boolean(input.record_expense),
        supplier_name: input.supplier_name,
        item_name: input.item_name,
        base_unit: input.base_unit,
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const localRow = await recordOfflineProducePurchase(offlinePayload);
        return {
          ...localRow,
          branch_id: localRow.branch_id ?? null,
          grade: localRow.grade ?? null,
          payment_method: localRow.payment_method ?? null,
          expense_id: localRow.expense_id ?? null,
          notes: localRow.notes ?? null,
          created_by: localRow.created_by ?? null,
        };
      }

      try {
        const created = await withNetworkTimeout(
          (async () => {
            const { data, error: rpcError } = await supabase.rpc('record_produce_purchase', {
              p_business_id: businessId,
              p_supplier_id: input.supplier_id,
              p_inventory_item_id: input.inventory_item_id,
              p_quantity: input.quantity,
              p_unit_name: input.unit_name,
              p_conversion_factor: input.conversion_factor,
              p_unit_price: input.unit_price,
              p_branch_id: selectedBranchId || null,
              p_purchase_date: input.purchase_date || new Date().toISOString().split('T')[0],
              p_grade: input.grade || null,
              p_deduction_pct: input.deduction_pct ?? 0,
              p_advance_deducted: input.advance_deducted ?? 0,
              p_amount_paid: input.amount_paid ?? 0,
              p_payment_method: input.payment_method || 'credit',
              p_notes: input.notes || null,
              p_record_expense: Boolean(input.record_expense),
            });

            if (rpcError) throw rpcError;
            return data;
          })(),
          5000,
          'Timeout recording produce purchase'
        );

        const enriched: ProducePurchase = {
          ...(created as unknown as ProducePurchase),
          payment_status:
            created.payment_status === 'paid' || created.payment_status === 'partial'
              ? created.payment_status
              : 'unpaid',
          supplier_name: input.supplier_name,
          item_name: input.item_name,
          base_unit: input.base_unit,
          is_offline: false,
          synced: true,
        };
        await cacheProducePurchases([enriched as LocalProducePurchase]).catch(() => {});
        return enriched;
      } catch (err) {
        if (isNetworkFailure(err)) {
          const localRow = await recordOfflineProducePurchase(offlinePayload);
          return {
            ...localRow,
            branch_id: localRow.branch_id ?? null,
            grade: localRow.grade ?? null,
            payment_method: localRow.payment_method ?? null,
            expense_id: localRow.expense_id ?? null,
            notes: localRow.notes ?? null,
            created_by: localRow.created_by ?? null,
          };
        }
        throw err;
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['produce-purchases', businessId] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      if (result.expense_id) {
        queryClient.invalidateQueries({ queryKey: ['expenses'] });
      }
      toast({
        title: result.is_offline ? 'Purchase Saved Locally (Offline)' : 'Produce Purchase Recorded',
        description: result.is_offline
          ? `${result.purchase_number} saved on device and will sync when online.`
          : `${result.purchase_number} logged — ${result.base_quantity} ${result.base_unit || 'kg'} added to stock.`,
      });
    },
    onError: (err) => {
      toast({
        title: 'Failed to Record Purchase',
        description: err instanceof Error ? err.message : 'Please check your purchase details.',
        variant: 'destructive',
      });
    },
  });

  return {
    purchases,
    loading,
    error: error?.message || null,
    recordProducePurchase: (input: RecordProducePurchaseInput) => recordMutation.mutateAsync(input),
    isRecording: recordMutation.isPending,
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
}
