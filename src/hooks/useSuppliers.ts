import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { useToast } from '@/hooks/use-toast'
import { getOrCreateBusinessId } from '@/lib/getOrCreateBusinessId'
import { useEffect } from 'react'
import { useBranchContext } from '@/contexts/BranchContext'
import { fetchAllPages } from '@/lib/fetchAllPages'
import { offlineDb } from '@/lib/offlineDb'
import { cacheSuppliers, recordOfflineSupplier, withNetworkTimeout } from '@/lib/offlineSyncEngine'

export type SupplierType = 'general' | 'farmer'
export type PayoutMethod = 'cash' | 'mobile_money' | 'bank'

export interface GpsCoordinates {
  lat?: number
  lng?: number
}

export interface Supplier {
  id: string
  user_id: string
  business_id: string
  branch_id?: string | null
  name: string
  phone?: string | null
  location?: string | null
  product_category?: string | null
  notes?: string | null
  current_balance: number
  supplier_type?: SupplierType
  farm_location?: string | null
  gps_coordinates?: GpsCoordinates | null
  crops_or_products?: string[]
  payout_method?: PayoutMethod | null
  mobile_money_number?: string | null
  mobile_money_network?: string | null
  bank_name?: string | null
  account_number?: string | null
  account_name?: string | null
  advance_balance?: number
  created_at: string
  updated_at: string
  is_offline?: boolean
  synced?: boolean
}

export interface CreateSupplierData {
  name: string
  phone?: string
  location?: string
  product_category?: string
  notes?: string
  branch_id?: string
  supplier_type?: SupplierType
  farm_location?: string
  gps_coordinates?: GpsCoordinates | null
  crops_or_products?: string[]
  payout_method?: PayoutMethod | null
  mobile_money_number?: string
  mobile_money_network?: string
  bank_name?: string
  account_number?: string
  account_name?: string
}

type MutationContext = {
  previousData: Supplier[] | undefined
}

const getLocalSuppliers = async (businessId?: string, branchId?: string | null): Promise<Supplier[]> => {
  try {
    let localRows = await offlineDb.suppliers.toArray()
    if (businessId) {
      localRows = localRows.filter((s) => s.business_id === businessId)
    }
    if (branchId) {
      localRows = localRows.filter((s) => !s.branch_id || s.branch_id === branchId)
    }
    return localRows.map((s) => ({
      id: s.id,
      user_id: '',
      business_id: s.business_id || '',
      branch_id: s.branch_id || undefined,
      name: s.name,
      phone: s.phone || undefined,
      location: s.location || undefined,
      product_category: s.product_category || undefined,
      notes: s.notes || undefined,
      current_balance: Number(s.current_balance) || 0,
      supplier_type: s.supplier_type || 'general',
      farm_location: s.farm_location || undefined,
      gps_coordinates: s.gps_coordinates || null,
      crops_or_products: s.crops_or_products || [],
      payout_method: s.payout_method || null,
      mobile_money_number: s.mobile_money_number || undefined,
      mobile_money_network: s.mobile_money_network || undefined,
      bank_name: s.bank_name || undefined,
      account_number: s.account_number || undefined,
      account_name: s.account_name || undefined,
      advance_balance: Number(s.advance_balance) || 0,
      created_at: s.created_at || new Date().toISOString(),
      updated_at: s.updated_at || new Date().toISOString(),
    }))
  } catch {
    return []
  }
}

const fetchSuppliersData = async (businessId?: string, branchId?: string | null): Promise<Supplier[]> => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return await getLocalSuppliers(businessId, branchId)
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return await getLocalSuppliers(businessId, branchId)
  }

  try {
    const buildQuery = () => {
      let query = supabase.from('suppliers').select('*')

      if (businessId) {
        query = query.eq('business_id', businessId)
      }

      if (branchId) {
        query = query.eq('branch_id', branchId)
      }

      return query.order('created_at', { ascending: false })
    }

    const remoteSuppliers = await fetchAllPages<Supplier>(buildQuery)

    const normalized: Supplier[] = remoteSuppliers.map((s) => ({
      ...s,
      current_balance: Number(s.current_balance) || 0,
      advance_balance: Number(s.advance_balance) || 0,
      supplier_type: s.supplier_type === 'farmer' ? 'farmer' : 'general',
      crops_or_products: Array.isArray(s.crops_or_products) ? s.crops_or_products : [],
    }))

    // Cache locally
    cacheSuppliers(
      normalized.map((s) => ({
        id: s.id,
        business_id: s.business_id,
        branch_id: s.branch_id || null,
        name: s.name,
        phone: s.phone || null,
        location: s.location || null,
        product_category: s.product_category || null,
        notes: s.notes || null,
        supplier_type: s.supplier_type || 'general',
        farm_location: s.farm_location || null,
        gps_coordinates: s.gps_coordinates || null,
        crops_or_products: s.crops_or_products || [],
        payout_method: s.payout_method || null,
        mobile_money_number: s.mobile_money_number || null,
        mobile_money_network: s.mobile_money_network || null,
        bank_name: s.bank_name || null,
        account_number: s.account_number || null,
        account_name: s.account_name || null,
        current_balance: Number(s.current_balance) || 0,
        advance_balance: Number(s.advance_balance) || 0,
        created_at: s.created_at,
        updated_at: s.updated_at,
      }))
    ).catch(() => {})

    return normalized
  } catch (err) {
    console.warn('Failed to fetch suppliers from network, reading Dexie:', err)
    return await getLocalSuppliers(businessId, branchId)
  }
}

export function useSuppliers(businessId?: string) {
  const { toast } = useToast()
  const { selectedBranchId, branchResolved } = useBranchContext()
  const queryClient = useQueryClient()
  const queryKey = ['suppliers', businessId, selectedBranchId]

  const {
    data: suppliers = [],
    isLoading: loading,
    error,
  } = useQuery({
    queryKey,
    queryFn: () => fetchSuppliersData(businessId, selectedBranchId),
    enabled: branchResolved,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('suppliers-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'suppliers',
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['suppliers'] })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  const buildOfflineFallbackSupplier = async (
    bId: string,
    supplierData: CreateSupplierData
  ): Promise<Supplier> => {
    const localSupplier = await recordOfflineSupplier({
      business_id: bId,
      branch_id: supplierData.branch_id || selectedBranchId || null,
      name: supplierData.name,
      phone: supplierData.phone,
      location: supplierData.location,
      product_category: supplierData.product_category,
      notes: supplierData.notes,
      supplier_type: supplierData.supplier_type || 'general',
      farm_location: supplierData.farm_location,
      gps_coordinates: supplierData.gps_coordinates || null,
      crops_or_products: supplierData.crops_or_products || [],
      payout_method: supplierData.payout_method || null,
      mobile_money_number: supplierData.mobile_money_number,
      mobile_money_network: supplierData.mobile_money_network,
      bank_name: supplierData.bank_name,
      account_number: supplierData.account_number,
      account_name: supplierData.account_name,
    })

    return {
      id: localSupplier.id,
      user_id: '',
      business_id: bId,
      branch_id: supplierData.branch_id || selectedBranchId || null,
      name: localSupplier.name,
      phone: localSupplier.phone || undefined,
      location: supplierData.location,
      product_category: supplierData.product_category,
      notes: supplierData.notes,
      current_balance: 0,
      advance_balance: 0,
      supplier_type: supplierData.supplier_type || 'general',
      farm_location: supplierData.farm_location,
      gps_coordinates: supplierData.gps_coordinates || null,
      crops_or_products: supplierData.crops_or_products || [],
      payout_method: supplierData.payout_method || null,
      mobile_money_number: supplierData.mobile_money_number,
      mobile_money_network: supplierData.mobile_money_network,
      bank_name: supplierData.bank_name,
      account_number: supplierData.account_number,
      account_name: supplierData.account_name,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_offline: true,
      synced: false,
    }
  }

  const createSupplierMutation = useMutation({
    mutationFn: async (supplierData: CreateSupplierData): Promise<Supplier> => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      const bId = businessId || 'local-biz'

      if (isDeviceOffline) {
        return buildOfflineFallbackSupplier(bId, supplierData)
      }

      try {
        const {
          data: { user },
        } = await withNetworkTimeout(supabase.auth.getUser(), 2000, 'Auth check timeout')

        if (!user) {
          throw new Error('You must be logged in to create suppliers')
        }

        const businessIdToUse = businessId || (await getOrCreateBusinessId(user.id))
        if (!businessIdToUse) throw new Error('Failed to get business')

        const supplier = await withNetworkTimeout(
          (async () => {
            const { data: created, error: insertErr } = await supabase
              .from('suppliers')
              .insert({
                user_id: user.id,
                business_id: businessIdToUse,
                branch_id: supplierData.branch_id || selectedBranchId || null,
                name: supplierData.name,
                phone: supplierData.phone || null,
                location: supplierData.location || null,
                product_category: supplierData.product_category || null,
                notes: supplierData.notes || null,
                supplier_type: supplierData.supplier_type || 'general',
                farm_location: supplierData.farm_location || null,
                gps_coordinates: (supplierData.gps_coordinates ?? null) as never,
                crops_or_products: supplierData.crops_or_products || [],
                payout_method: supplierData.payout_method || null,
                mobile_money_number: supplierData.mobile_money_number || null,
                mobile_money_network: supplierData.mobile_money_network || null,
                bank_name: supplierData.bank_name || null,
                account_number: supplierData.account_number || null,
                account_name: supplierData.account_name || null,
              })
              .select()
              .single()

            if (insertErr) throw insertErr
            return created
          })(),
          3500,
          'Network timeout creating supplier'
        )

        return {
          ...(supplier as unknown as Supplier),
          current_balance: Number(supplier.current_balance) || 0,
          advance_balance: Number(supplier.advance_balance) || 0,
          supplier_type: supplier.supplier_type === 'farmer' ? 'farmer' : 'general',
          crops_or_products: Array.isArray(supplier.crops_or_products)
            ? supplier.crops_or_products
            : [],
        }
      } catch (err) {
        console.warn('Network call failed, saving supplier offline:', err)
        return buildOfflineFallbackSupplier(bId, supplierData)
      }
    },
    onMutate: async (newSupplier): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey })
      const previousData = queryClient.getQueryData<Supplier[]>(queryKey)

      queryClient.setQueryData<Supplier[]>(queryKey, (old = []) => [
        {
          id: 'temp-' + Date.now(),
          user_id: '',
          business_id: businessId || '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          current_balance: 0,
          advance_balance: 0,
          supplier_type: newSupplier.supplier_type || 'general',
          ...newSupplier,
        } as Supplier,
        ...old,
      ])

      return { previousData }
    },
    onError: (err, _newSupplier, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData)
      }
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to create supplier',
        variant: 'destructive',
      })
    },
    onSuccess: (result) => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      const label = result?.supplier_type === 'farmer' ? 'Farmer' : 'Supplier'
      if (isDeviceOffline || result?.is_offline || result?.synced === false) {
        toast({
          title: `${label} Saved Locally (Offline)`,
          description: `${label} stored securely on device. Will automatically sync to server when online.`,
        })
      } else {
        toast({
          title: 'Success',
          description: `${label} created successfully`,
        })
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
  })

  const updateSupplierMutation = useMutation({
    mutationFn: async ({
      supplierId,
      updates,
    }: {
      supplierId: string
      updates: Partial<Supplier>
    }) => {
      const cleanUpdates = {
        ...updates,
        gps_coordinates: updates.gps_coordinates as never,
      }
      const { error: updateErr } = await supabase
        .from('suppliers')
        .update(cleanUpdates)
        .eq('id', supplierId)

      if (updateErr) throw updateErr
    },
    onMutate: async ({ supplierId, updates }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey })
      const previousData = queryClient.getQueryData<Supplier[]>(queryKey)

      queryClient.setQueryData<Supplier[]>(queryKey, (old = []) =>
        old.map((supplier) =>
          supplier.id === supplierId
            ? { ...supplier, ...updates, updated_at: new Date().toISOString() }
            : supplier
        )
      )

      return { previousData }
    },
    onError: (err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData)
      }
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update supplier',
        variant: 'destructive',
      })
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Supplier updated successfully',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
  })

  const deleteSupplierMutation = useMutation({
    mutationFn: async (supplierId: string) => {
      const { error: deleteErr } = await supabase.from('suppliers').delete().eq('id', supplierId)

      if (deleteErr) throw deleteErr
    },
    onMutate: async (supplierId): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey })
      const previousData = queryClient.getQueryData<Supplier[]>(queryKey)

      queryClient.setQueryData<Supplier[]>(queryKey, (old = []) =>
        old.filter((supplier) => supplier.id !== supplierId)
      )

      return { previousData }
    },
    onError: (err, _supplierId, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData)
      }
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to delete supplier',
        variant: 'destructive',
      })
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Supplier deleted successfully',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
  })

  return {
    suppliers,
    loading,
    error: error?.message || null,
    createSupplier: (data: CreateSupplierData) => createSupplierMutation.mutateAsync(data),
    updateSupplier: (supplierId: string, updates: Partial<Supplier>) =>
      updateSupplierMutation.mutateAsync({ supplierId, updates }),
    deleteSupplier: (supplierId: string) => deleteSupplierMutation.mutateAsync(supplierId),
    refetch: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  }
}
