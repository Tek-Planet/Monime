import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useCallback } from 'react';
import { offlineDb, type LocalUnitConversion } from '@/lib/offlineDb';
import { cacheUnitConversions, generateUUID, withNetworkTimeout } from '@/lib/offlineSyncEngine';

export interface UnitConversion {
  id: string;
  business_id: string;
  inventory_item_id: string | null;
  unit_name: string;
  base_unit: string;
  conversion_to_base: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UnitOption {
  unit_name: string;
  conversion_to_base: number;
  is_base: boolean;
  source: 'base' | 'item' | 'business';
}

export interface UpsertUnitConversionInput {
  id?: string;
  inventory_item_id?: string | null;
  unit_name: string;
  base_unit: string;
  conversion_to_base: number;
}

const STARTER_AGRI_UNITS: Array<{ unit_name: string; base_unit: string; conversion_to_base: number }> = [
  { unit_name: '50kg Bag', base_unit: 'kg', conversion_to_base: 50 },
  { unit_name: '100kg Bag', base_unit: 'kg', conversion_to_base: 100 },
  { unit_name: 'Tonne', base_unit: 'kg', conversion_to_base: 1000 },
  { unit_name: 'Crate', base_unit: 'kg', conversion_to_base: 25 },
];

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

async function getLocalConversions(businessId?: string): Promise<UnitConversion[]> {
  if (!businessId) return [];
  try {
    const rows = await offlineDb.unit_conversions
      .where('business_id')
      .equals(businessId)
      .toArray();
    return rows
      .filter((r) => r.is_active !== false)
      .map((r) => ({
        id: r.id,
        business_id: r.business_id,
        inventory_item_id: r.inventory_item_id ?? null,
        unit_name: r.unit_name,
        base_unit: r.base_unit || 'kg',
        conversion_to_base: Number(r.conversion_to_base) || 1,
        is_active: r.is_active ?? true,
        created_at: r.created_at || new Date().toISOString(),
        updated_at: r.updated_at || new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function useUnitConversions(businessId?: string, options?: { enabled?: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ['unit-conversions', businessId];
  const isEnabled = Boolean(businessId) && (options?.enabled ?? true);

  const { data: conversions = [], isLoading: loading } = useQuery({
    queryKey,
    queryFn: async (): Promise<UnitConversion[]> => {
      if (!businessId) return [];
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return getLocalConversions(businessId);
      }

      try {
        const { data, error } = await supabase
          .from('unit_conversions')
          .select('*')
          .eq('business_id', businessId)
          .eq('is_active', true)
          .order('unit_name', { ascending: true });

        if (error) {
          if (isMissingRelationError(error)) {
            return getLocalConversions(businessId);
          }
          throw error;
        }

        const rows = (data || []) as UnitConversion[];
        cacheUnitConversions(rows as LocalUnitConversion[]).catch(() => {});
        return rows;
      } catch (err) {
        console.warn('Failed to fetch unit conversions, reading local Dexie:', err);
        return getLocalConversions(businessId);
      }
    },
    enabled: isEnabled,
    staleTime: 5 * 60 * 1000,
  });

  const getUnitsForItem = useCallback(
    (inventoryItemId?: string | null, baseUnit = 'kg'): UnitOption[] => {
      const normalizedBase = (baseUnit || 'kg').trim() || 'kg';
      const byName = new Map<string, UnitOption>();

      // 1. Always include base unit at factor 1
      byName.set(normalizedBase.toLowerCase(), {
        unit_name: normalizedBase,
        conversion_to_base: 1,
        is_base: true,
        source: 'base',
      });

      // 2. Business-wide conversions matching this item's base_unit
      for (const conv of conversions) {
        if (
          !conv.inventory_item_id &&
          conv.base_unit.trim().toLowerCase() === normalizedBase.toLowerCase()
        ) {
          const key = conv.unit_name.trim().toLowerCase();
          if (!byName.has(key)) {
            byName.set(key, {
              unit_name: conv.unit_name,
              conversion_to_base: Number(conv.conversion_to_base) || 1,
              is_base: false,
              source: 'business',
            });
          }
        }
      }

      // 3. Item-specific conversions override business-wide rules
      if (inventoryItemId) {
        for (const conv of conversions) {
          if (conv.inventory_item_id === inventoryItemId) {
            const key = conv.unit_name.trim().toLowerCase();
            byName.set(key, {
              unit_name: conv.unit_name,
              conversion_to_base: Number(conv.conversion_to_base) || 1,
              is_base: false,
              source: 'item',
            });
          }
        }
      }

      return Array.from(byName.values());
    },
    [conversions]
  );

  const upsertMutation = useMutation({
    mutationFn: async (input: UpsertUnitConversionInput) => {
      if (!businessId) throw new Error('Business not found');
      const now = new Date().toISOString();
      const id = input.id || generateUUID();

      const row = {
        id,
        business_id: businessId,
        inventory_item_id: input.inventory_item_id || null,
        unit_name: input.unit_name.trim(),
        base_unit: (input.base_unit || 'kg').trim(),
        conversion_to_base: Number(input.conversion_to_base),
        is_active: true,
        updated_at: now,
      };

      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isOffline) {
        await offlineDb.unit_conversions.put({ ...row, created_at: now });
        await offlineDb.outbox.add({
          id,
          entity_type: 'unit_conversion',
          action: 'INSERT',
          payload: { ...row, created_at: now },
          created_at: now,
          status: 'pending',
          retry_count: 0,
        });
        return { ...row, created_at: now } as UnitConversion;
      }

      const data = await withNetworkTimeout(
        (async () => {
          if (input.id) {
            const { data: updated, error } = await supabase
              .from('unit_conversions')
              .update({
                inventory_item_id: row.inventory_item_id,
                unit_name: row.unit_name,
                base_unit: row.base_unit,
                conversion_to_base: row.conversion_to_base,
              })
              .eq('id', input.id)
              .select()
              .single();
            if (error) throw error;
            return updated as UnitConversion;
          }
          const { data: inserted, error } = await supabase
            .from('unit_conversions')
            .insert(row)
            .select()
            .single();
          if (error) throw error;
          return inserted as UnitConversion;
        })(),
        4000,
        'Timeout saving unit conversion'
      );

      await offlineDb.unit_conversions.put(data as LocalUnitConversion).catch(() => {});
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: 'Unit Conversion Saved',
        description: 'Measurement conversion rule updated.',
      });
    },
    onError: (err) => {
      toast({
        title: 'Could Not Save Conversion',
        description: err instanceof Error ? err.message : 'Please check your input.',
        variant: 'destructive',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await offlineDb.unit_conversions.delete(id);
        return;
      }
      const { error } = await supabase.from('unit_conversions').delete().eq('id', id);
      if (error) throw error;
      await offlineDb.unit_conversions.delete(id).catch(() => {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: 'Conversion Removed',
        description: 'Unit conversion rule deleted.',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to delete conversion',
        variant: 'destructive',
      });
    },
  });

  const seedStarterMutation = useMutation({
    mutationFn: async () => {
      if (!businessId) throw new Error('Business not found');
      const existingNames = new Set(
        conversions
          .filter((c) => !c.inventory_item_id)
          .map((c) => c.unit_name.trim().toLowerCase())
      );

      const toInsert = STARTER_AGRI_UNITS.filter(
        (u) => !existingNames.has(u.unit_name.toLowerCase())
      ).map((u) => ({
        business_id: businessId,
        inventory_item_id: null,
        unit_name: u.unit_name,
        base_unit: u.base_unit,
        conversion_to_base: u.conversion_to_base,
        is_active: true,
      }));

      if (toInsert.length === 0) return 0;

      const { data, error } = await supabase
        .from('unit_conversions')
        .insert(toInsert)
        .select();

      if (error) throw error;
      const inserted = (data || []) as UnitConversion[];
      await cacheUnitConversions(inserted as LocalUnitConversion[]);
      return inserted.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: count > 0 ? 'Starter Units Added' : 'Already Configured',
        description:
          count > 0
            ? `Added ${count} common agribusiness unit conversion(s).`
            : 'Common agribusiness unit conversions are already present.',
      });
    },
    onError: (err) => {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to seed starter conversions',
        variant: 'destructive',
      });
    },
  });

  return {
    conversions,
    loading,
    getUnitsForItem,
    upsertConversion: (data: UpsertUnitConversionInput) => upsertMutation.mutateAsync(data),
    deleteConversion: (id: string) => deleteMutation.mutateAsync(id),
    seedStarterConversions: () => seedStarterMutation.mutateAsync(),
    isSaving: upsertMutation.isPending || seedStarterMutation.isPending,
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
}
