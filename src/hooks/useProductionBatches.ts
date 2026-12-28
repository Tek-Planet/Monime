import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useBranchContext } from '@/contexts/BranchContext';
import { useOffline } from '@/contexts/OfflineContext';
import { useToast } from '@/hooks/use-toast';
import {
  offlineDb,
  type LocalProductionBatch,
  type LocalProductionInput,
  type LocalProductionOutput,
} from '@/lib/offlineDb';
import {
  cacheProductionBatches,
  recordOfflineProductionBatch,
  type OfflineProductionBatchInput,
} from '@/lib/offlineSyncEngine';
import type { Json } from '@/integrations/supabase/types';

export interface ProductionBatchInputRow extends LocalProductionInput {
  item_name?: string;
}

export interface ProductionBatchOutputRow extends LocalProductionOutput {
  item_name?: string;
}

export interface ProductionBatch extends LocalProductionBatch {
  inputs: ProductionBatchInputRow[];
  outputs: ProductionBatchOutputRow[];
}

export interface CreateProductionBatchPayload {
  title: string;
  batch_date: string;
  inputs: Array<{
    inventory_item_id: string;
    item_name?: string;
    quantity: number;
    unit_name: string;
    unit_cost?: number;
  }>;
  outputs: Array<{
    inventory_item_id: string;
    item_name?: string;
    quantity: number;
    unit_name: string;
  }>;
  milling_cost?: number;
  labor_cost?: number;
  fuel_cost?: number;
  packaging_cost?: number;
  other_cost?: number;
  record_expense?: boolean;
  expense_payment_method?: string;
  notes?: string | null;
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === 'PGRST202' ||
    Boolean(err.message?.includes('does not exist')) ||
    Boolean(err.message?.includes('schema cache'))
  );
}

export function useProductionBatches() {
  const { user } = useAuth();
  const { business } = useUserProfile();
  const { selectedBranchId } = useBranchContext();
  const { isOnline, refreshPendingCount } = useOffline();
  const { toast } = useToast();

  const [batches, setBatches] = useState<ProductionBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);

  const loadFromDexie = useCallback(async (businessId: string): Promise<ProductionBatch[]> => {
    const localBatches = await offlineDb.production_batches
      .where('business_id')
      .equals(businessId)
      .reverse()
      .sortBy('batch_date');

    const filtered = selectedBranchId
      ? localBatches.filter((b) => !b.branch_id || b.branch_id === selectedBranchId)
      : localBatches;

    const allInputs = await offlineDb.production_inputs
      .where('business_id')
      .equals(businessId)
      .toArray();
    const allOutputs = await offlineDb.production_outputs
      .where('business_id')
      .equals(businessId)
      .toArray();
    const invItems = await offlineDb.inventory
      .where('business_id')
      .equals(businessId)
      .toArray();
    const nameMap = new Map(invItems.map((i) => [i.id, i.name]));

    const inputsByBatch = new Map<string, ProductionBatchInputRow[]>();
    for (const inp of allInputs) {
      const list = inputsByBatch.get(inp.batch_id) ?? [];
      list.push({ ...inp, item_name: inp.item_name ?? nameMap.get(inp.inventory_item_id) });
      inputsByBatch.set(inp.batch_id, list);
    }

    const outputsByBatch = new Map<string, ProductionBatchOutputRow[]>();
    for (const out of allOutputs) {
      const list = outputsByBatch.get(out.batch_id) ?? [];
      list.push({ ...out, item_name: out.item_name ?? nameMap.get(out.inventory_item_id) });
      outputsByBatch.set(out.batch_id, list);
    }

    return filtered
      .sort((a, b) => (b.batch_date || '').localeCompare(a.batch_date || '') || (b.created_at || '').localeCompare(a.created_at || ''))
      .map((b) => ({
        ...b,
        inputs: inputsByBatch.get(b.id) ?? [],
        outputs: outputsByBatch.get(b.id) ?? [],
      }));
  }, [selectedBranchId]);

  const fetchBatches = useCallback(async () => {
    if (!business?.id) {
      setBatches([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      if (!isOnline) {
        const local = await loadFromDexie(business.id);
        setBatches(local);
        return;
      }

      let batchQuery = supabase
        .from('production_batches')
        .select('*')
        .eq('business_id', business.id)
        .order('batch_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (selectedBranchId) {
        batchQuery = batchQuery.or(`branch_id.eq.${selectedBranchId},branch_id.is.null`);
      }

      const { data: batchRows, error: batchError } = await batchQuery;

      if (batchError) {
        if (isMissingTableError(batchError)) {
          setMigrationPending(true);
          setBatches([]);
          return;
        }
        throw batchError;
      }

      setMigrationPending(false);

      const safeBatches = (batchRows ?? []) as LocalProductionBatch[];
      if (safeBatches.length === 0) {
        const offlineOnly = (await loadFromDexie(business.id)).filter((b) => b.is_offline);
        setBatches(offlineOnly);
        return;
      }

      const batchIds = safeBatches.map((b) => b.id);
      const [inputsRes, outputsRes, invRes] = await Promise.all([
        supabase
          .from('production_inputs')
          .select('*')
          .eq('business_id', business.id)
          .in('batch_id', batchIds),
        supabase
          .from('production_outputs')
          .select('*')
          .eq('business_id', business.id)
          .in('batch_id', batchIds),
        supabase
          .from('inventory')
          .select('id, name')
          .eq('business_id', business.id),
      ]);

      const nameMap = new Map((invRes.data ?? []).map((i) => [i.id, i.name]));
      const inputRows: LocalProductionInput[] = (inputsRes.data ?? []).map((inp) => ({
        ...inp,
        item_name: nameMap.get(inp.inventory_item_id),
      }));
      const outputRows: LocalProductionOutput[] = (outputsRes.data ?? []).map((out) => ({
        ...out,
        item_name: nameMap.get(out.inventory_item_id),
      }));

      await cacheProductionBatches(safeBatches, inputRows, outputRows);

      const inputsByBatch = new Map<string, ProductionBatchInputRow[]>();
      for (const inp of inputRows) {
        const list = inputsByBatch.get(inp.batch_id) ?? [];
        list.push(inp);
        inputsByBatch.set(inp.batch_id, list);
      }

      const outputsByBatch = new Map<string, ProductionBatchOutputRow[]>();
      for (const out of outputRows) {
        const list = outputsByBatch.get(out.batch_id) ?? [];
        list.push(out);
        outputsByBatch.set(out.batch_id, list);
      }

      const merged: ProductionBatch[] = safeBatches.map((b) => ({
        ...b,
        status: b.status === 'cancelled' ? 'cancelled' : 'completed',
        inputs: inputsByBatch.get(b.id) ?? [],
        outputs: outputsByBatch.get(b.id) ?? [],
      }));

      // Keep any unsynced offline batches visible on top
      const remoteIds = new Set(merged.map((b) => b.id));
      const unsyncedLocal = (await loadFromDexie(business.id)).filter(
        (b) => b.is_offline && !remoteIds.has(b.id)
      );

      setBatches([...unsyncedLocal, ...merged]);
    } catch (err) {
      console.warn('Error loading production batches, falling back to Dexie:', err);
      const local = await loadFromDexie(business.id);
      setBatches(local);
    } finally {
      setLoading(false);
    }
  }, [business?.id, isOnline, loadFromDexie, selectedBranchId]);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  useEffect(() => {
    if (!business?.id || !isOnline || migrationPending) return;
    const channel = supabase
      .channel(`production_batches_${business.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'production_batches',
          filter: `business_id=eq.${business.id}`,
        },
        () => {
          void fetchBatches();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [business?.id, fetchBatches, isOnline, migrationPending]);

  const recordBatch = useCallback(
    async (payload: CreateProductionBatchPayload): Promise<boolean> => {
      if (!business?.id || !user?.id) {
        toast({
          title: 'Sign in required',
          description: 'You must be signed in to record a production batch.',
          variant: 'destructive',
        });
        return false;
      }

      if (!payload.title.trim()) {
        toast({ title: 'Batch title required', description: 'Enter a name for this batch.', variant: 'destructive' });
        return false;
      }
      if (payload.inputs.length === 0 || payload.outputs.length === 0) {
        toast({
          title: 'Inputs and outputs required',
          description: 'Add at least one raw input and one finished output.',
          variant: 'destructive',
        });
        return false;
      }

      setIsRecording(true);
      try {
        if (!isOnline) {
          const offlineInput: OfflineProductionBatchInput = {
            business_id: business.id,
            branch_id: selectedBranchId || null,
            title: payload.title,
            batch_date: payload.batch_date,
            inputs: payload.inputs,
            outputs: payload.outputs,
            milling_cost: payload.milling_cost,
            labor_cost: payload.labor_cost,
            fuel_cost: payload.fuel_cost,
            packaging_cost: payload.packaging_cost,
            other_cost: payload.other_cost,
            record_expense: payload.record_expense,
            expense_payment_method: payload.expense_payment_method,
            notes: payload.notes,
          };
          await recordOfflineProductionBatch(offlineInput);
          await refreshPendingCount();
          await fetchBatches();
          toast({
            title: 'Batch saved offline',
            description: 'Inventory was updated locally and will sync when you reconnect.',
          });
          return true;
        }

        const { error } = await supabase.rpc('record_production_batch', {
          p_business_id: business.id,
          p_branch_id: selectedBranchId || null,
          p_title: payload.title.trim(),
          p_batch_date: payload.batch_date,
          p_inputs: payload.inputs.map((inp) => ({
            inventory_item_id: inp.inventory_item_id,
            quantity: Number(inp.quantity),
            unit_name: inp.unit_name,
            unit_cost: inp.unit_cost,
          })) as unknown as Json,
          p_outputs: payload.outputs.map((out) => ({
            inventory_item_id: out.inventory_item_id,
            quantity: Number(out.quantity),
            unit_name: out.unit_name,
          })) as unknown as Json,
          p_milling_cost: Number(payload.milling_cost) || 0,
          p_labor_cost: Number(payload.labor_cost) || 0,
          p_fuel_cost: Number(payload.fuel_cost) || 0,
          p_packaging_cost: Number(payload.packaging_cost) || 0,
          p_other_cost: Number(payload.other_cost) || 0,
          p_record_expense: Boolean(payload.record_expense),
          p_expense_payment_method: payload.expense_payment_method || 'cash',
          p_notes: payload.notes?.trim() || null,
        });

        if (error) {
          throw error;
        }

        await fetchBatches();
        toast({
          title: 'Production batch recorded',
          description: 'Raw material stock deducted and finished goods updated with unit cost.',
        });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to record production batch.';
        toast({
          title: 'Could not record batch',
          description: message,
          variant: 'destructive',
        });
        return false;
      } finally {
        setIsRecording(false);
      }
    },
    [business?.id, fetchBatches, isOnline, refreshPendingCount, selectedBranchId, toast, user?.id]
  );

  return {
    batches,
    loading,
    isRecording,
    migrationPending,
    recordBatch,
    refetch: fetchBatches,
  };
}
