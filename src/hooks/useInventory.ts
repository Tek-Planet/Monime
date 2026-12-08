import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useUserProfile } from './useUserProfile'
import { toast } from '@/hooks/use-toast'
import { useEffect, useMemo } from 'react'
import { useBranchContext } from '@/contexts/BranchContext'
import { fetchAllPages } from '@/lib/fetchAllPages'
import { offlineDb } from '@/lib/offlineDb'
import {
  cacheInventoryItems,
  recordOfflineInventory,
  recordOfflineStockAdjustment,
  withNetworkTimeout,
} from '@/lib/offlineSyncEngine'

export type InventoryItemType = 'raw_produce' | 'finished_good' | 'farm_input' | 'retail_product'

export interface InventoryItem {
  id: string
  name: string
  category?: string
  item_type?: InventoryItemType
  base_unit?: string
  default_grade?: string
  sku?: string
  barcode?: string
  description?: string
  unit_price: number
  cost_price?: number
  stock_quantity: number
  min_stock_level?: number
  supplier?: string
  location?: string
  is_active?: boolean
  branch_id?: string
  created_at: string
  updated_at: string
  is_offline?: boolean
  synced?: boolean
}

export interface InventoryFormData {
  name: string
  category?: string
  item_type?: InventoryItemType
  base_unit?: string
  default_grade?: string
  sku?: string
  barcode?: string
  description?: string
  unit_price: number
  cost_price?: number
  stock_quantity: number
  min_stock_level?: number
  supplier?: string
  location?: string
  is_active?: boolean
  branch_id?: string
}

type MutationContext = {
  previousData: InventoryItem[] | undefined
}

const VALID_ITEM_TYPES = new Set<InventoryItemType>([
  'raw_produce',
  'finished_good',
  'farm_input',
  'retail_product',
])

function normalizeItemType(val?: string | null): InventoryItemType {
  if (val && VALID_ITEM_TYPES.has(val as InventoryItemType)) {
    return val as InventoryItemType
  }
  return 'retail_product'
}

const getLocalInventory = async (businessId?: string, branchId?: string | null): Promise<InventoryItem[]> => {
  try {
    let localRows = await offlineDb.inventory.toArray()
    if (businessId) {
      localRows = localRows.filter((i) => i.business_id === businessId)
    }
    if (branchId) {
      localRows = localRows.filter((i) => i.branch_id === branchId || !i.branch_id)
    }

    return localRows.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category || undefined,
      item_type: normalizeItemType(i.item_type),
      base_unit: i.base_unit || 'unit',
      default_grade: i.default_grade || undefined,
      unit_price: i.unit_price,
      cost_price: i.cost_price || undefined,
      stock_quantity: i.stock_quantity,
      min_stock_level: i.min_stock_level || undefined,
      supplier: i.supplier || undefined,
      location: i.location || undefined,
      is_active: i.is_active,
      branch_id: i.branch_id || undefined,
      created_at: i.updated_at || new Date().toISOString(),
      updated_at: i.updated_at || new Date().toISOString(),
    }))
  } catch (err) {
    console.warn('Error reading local Dexie inventory:', err)
    return []
  }
}

export function useInventory(businessId?: string) {
  const { user } = useAuth()
  const { business } = useUserProfile()
  const { selectedBranchId, branchResolved } = useBranchContext()
  const queryClient = useQueryClient()
  const QUERY_KEY = ['inventory', businessId, selectedBranchId]

  const { data: inventory = [], isLoading: loading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<InventoryItem[]> => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      const bId = businessId || business?.id

      if (isDeviceOffline) {
        return await getLocalInventory(bId, selectedBranchId)
      }

      if (!user) return []

      try {
        const buildQuery = () => {
          let query = supabase.from('inventory').select('*')

          if (businessId) {
            query = query.eq('business_id', businessId)
          }

          if (selectedBranchId) {
            query = query.eq('branch_id', selectedBranchId)
          }

          return query.order('created_at', { ascending: false })
        }

        const remoteInventory = await fetchAllPages<InventoryItem>(buildQuery)

        const normalized: InventoryItem[] = remoteInventory.map((item) => ({
          ...item,
          item_type: normalizeItemType(item.item_type),
          base_unit: item.base_unit || 'unit',
          default_grade: item.default_grade || undefined,
          stock_quantity: Number(item.stock_quantity) || 0,
          unit_price: Number(item.unit_price) || 0,
          cost_price: item.cost_price !== null && item.cost_price !== undefined ? Number(item.cost_price) : undefined,
        }))

        // Cache remote items in Dexie for offline use
        cacheInventoryItems(
          normalized.map((item) => ({
            id: item.id,
            business_id: businessId || business?.id,
            branch_id: item.branch_id || null,
            name: item.name,
            category: item.category || null,
            item_type: item.item_type || 'retail_product',
            base_unit: item.base_unit || 'unit',
            default_grade: item.default_grade || null,
            unit_price: item.unit_price,
            cost_price: item.cost_price || null,
            stock_quantity: item.stock_quantity,
            min_stock_level: item.min_stock_level || null,
            supplier: item.supplier || null,
            location: item.location || null,
            is_active: item.is_active,
            updated_at: item.updated_at,
          }))
        ).catch(() => {})

        return normalized
      } catch (err) {
        console.warn('Error fetching inventory from network, reading local Dexie:', err)
        return await getLocalInventory(bId, selectedBranchId)
      }
    },
    enabled: !!user && branchResolved,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('inventory-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory',
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['inventory'] })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  const addInventoryItemMutation = useMutation({
    mutationFn: async (itemData: InventoryFormData): Promise<InventoryItem> => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      const bId = business?.id || businessId || 'local-biz'

      const saveLocally = async (): Promise<InventoryItem> => {
        const localItem = await recordOfflineInventory({
          business_id: bId,
          branch_id: itemData.branch_id || selectedBranchId || null,
          user_id: user?.id,
          name: itemData.name,
          category: itemData.category || null,
          item_type: itemData.item_type || 'retail_product',
          base_unit: itemData.base_unit || 'unit',
          default_grade: itemData.default_grade || null,
          unit_price: itemData.unit_price,
          cost_price: itemData.cost_price || null,
          stock_quantity: itemData.stock_quantity,
          min_stock_level: itemData.min_stock_level || null,
          supplier: itemData.supplier || null,
          location: itemData.location || null,
          is_active: itemData.is_active ?? true,
        })
        return {
          ...localItem,
          category: localItem.category || undefined,
          item_type: localItem.item_type,
          base_unit: localItem.base_unit || 'unit',
          default_grade: localItem.default_grade || undefined,
          cost_price: localItem.cost_price || undefined,
          min_stock_level: localItem.min_stock_level || undefined,
          supplier: localItem.supplier || undefined,
          location: localItem.location || undefined,
          branch_id: localItem.branch_id || undefined,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          is_offline: true,
          synced: false,
        }
      }

      if (isDeviceOffline || !user) {
        return saveLocally()
      }

      try {
        const data = await withNetworkTimeout(
          (async () => {
            const { data: inserted, error } = await supabase
              .from('inventory')
              .insert({
                ...itemData,
                item_type: itemData.item_type || 'retail_product',
                base_unit: itemData.base_unit || 'unit',
                default_grade: itemData.default_grade || null,
                user_id: user.id,
                business_id: bId,
                branch_id: itemData.branch_id || selectedBranchId || null,
              })
              .select()
              .single()

            if (error) throw error
            return inserted
          })(),
          3500,
          'Network timeout creating product'
        )

        return {
          ...(data as unknown as InventoryItem),
          item_type: normalizeItemType(data.item_type),
          base_unit: data.base_unit || 'unit',
          default_grade: data.default_grade || undefined,
        }
      } catch (err) {
        console.warn('Network call failed, saving product offline:', err)
        return saveLocally()
      }
    },
    onMutate: async (newItem): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY })
      const previousData = queryClient.getQueryData<InventoryItem[]>(QUERY_KEY)

      queryClient.setQueryData<InventoryItem[]>(QUERY_KEY, (old = []) => [
        {
          id: 'temp-' + Date.now(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...newItem,
        },
        ...old,
      ])

      return { previousData }
    },
    onError: (error, _newItem, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(QUERY_KEY, context.previousData)
      }
      console.error('Error adding inventory item:', error)
      toast({
        title: 'Error',
        description: 'Failed to add inventory item',
        variant: 'destructive',
      })
    },
    onSuccess: (result) => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      if (isDeviceOffline || result?.is_offline || result?.synced === false) {
        toast({
          title: 'Product Saved Locally (Offline)',
          description: 'Product stored on device and will sync to server once connected.',
        })
      } else {
        toast({
          title: 'Success',
          description: 'Inventory item added successfully',
        })
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })

  const updateInventoryItemMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<InventoryFormData> }) => {
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      const updateLocally = async () => {
        await offlineDb.inventory.update(id, {
          ...updates,
          updated_at: new Date().toISOString(),
        })
        if (typeof updates.stock_quantity === 'number') {
          await recordOfflineStockAdjustment(id, updates.stock_quantity)
        }
        const updated = await offlineDb.inventory.get(id)
        return { ...(updated as unknown as InventoryItem), is_offline: true, synced: false }
      }

      if (isDeviceOffline || !user) {
        return updateLocally()
      }

      try {
        const data = await withNetworkTimeout(
          (async () => {
            const { data: updated, error } = await supabase
              .from('inventory')
              .update(updates)
              .eq('id', id)
              .select()
              .single()

            if (error) throw error
            return updated
          })(),
          3500,
          'Network timeout updating inventory'
        )

        return data
      } catch (err) {
        console.warn('Network call failed, updating inventory offline:', err)
        return updateLocally()
      }
    },
    onMutate: async ({ id, updates }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY })
      const previousData = queryClient.getQueryData<InventoryItem[]>(QUERY_KEY)

      queryClient.setQueryData<InventoryItem[]>(QUERY_KEY, (old = []) =>
        old.map((item) =>
          item.id === id ? { ...item, ...updates, updated_at: new Date().toISOString() } : item
        )
      )

      return { previousData }
    },
    onError: (error, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(QUERY_KEY, context.previousData)
      }
      console.error('Error updating inventory item:', error)
      toast({
        title: 'Error',
        description: 'Failed to update inventory item',
        variant: 'destructive',
      })
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Inventory item updated successfully',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })

  const deleteInventoryItemMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error('User not found')

      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      if (isDeviceOffline) {
        await offlineDb.inventory.delete(id)
        return
      }

      const { error } = await supabase.from('inventory').delete().eq('id', id)

      if (error) throw error
    },
    onMutate: async (id): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY })
      const previousData = queryClient.getQueryData<InventoryItem[]>(QUERY_KEY)

      queryClient.setQueryData<InventoryItem[]>(QUERY_KEY, (old = []) =>
        old.filter((item) => item.id !== id)
      )

      return { previousData }
    },
    onError: (error, _id, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(QUERY_KEY, context.previousData)
      }
      console.error('Error deleting inventory item:', error)
      toast({
        title: 'Error',
        description: 'Failed to delete inventory item',
        variant: 'destructive',
      })
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Inventory item deleted successfully',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })

  const adjustStockMutation = useMutation({
    mutationFn: async ({
      id,
      quantity,
      type,
    }: {
      id: string
      quantity: number
      type: 'add' | 'subtract'
    }) => {
      if (!user) throw new Error('User not found')

      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      if (isDeviceOffline) {
        const item = await offlineDb.inventory.get(id)
        if (item) {
          const newQty =
            type === 'add' ? item.stock_quantity + quantity : Math.max(0, item.stock_quantity - quantity)
          await recordOfflineStockAdjustment(id, newQty, type, quantity)
        }
        return
      }

      const { data: item } = await supabase.from('inventory').select('stock_quantity').eq('id', id).single()

      if (!item) throw new Error('Item not found')

      const newQuantity =
        type === 'add' ? item.stock_quantity + quantity : Math.max(0, item.stock_quantity - quantity)

      const { error } = await supabase.from('inventory').update({ stock_quantity: newQuantity }).eq('id', id)

      if (error) throw error
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Stock quantity updated successfully',
      })
    },
    onError: (error) => {
      console.error('Error adjusting stock:', error)
      toast({
        title: 'Error',
        description: 'Failed to update stock quantity',
        variant: 'destructive',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })

  // Compute inventory metrics and stock statuses
  const getStockStatus = (item: InventoryItem): 'good' | 'low' | 'critical' | 'out' => {
    const qty = Number(item.stock_quantity) || 0
    if (qty <= 0) return 'out'
    const minLevel = Number(item.min_stock_level) || 10
    if (qty <= Math.ceil(minLevel / 2)) return 'critical'
    if (qty <= minLevel) return 'low'
    return 'good'
  }

  const { criticalItems, lowItems, outOfStockItems, totalValue, totalCostValue } = useMemo(() => {
    let critical = 0
    let low = 0
    let out = 0
    let val = 0
    let cost = 0

    for (const item of inventory) {
      const qty = Number(item.stock_quantity) || 0
      const price = Number(item.unit_price) || 0
      const costPrice = Number(item.cost_price) || 0

      val += qty * price
      cost += qty * costPrice

      const status = getStockStatus(item)
      if (status === 'out') out++
      else if (status === 'critical') critical++
      else if (status === 'low') low++
    }

    return {
      criticalItems: critical,
      lowItems: low,
      outOfStockItems: out,
      totalValue: val,
      totalCostValue: cost,
    }
  }, [inventory])

  const updateStockMutation = useMutation({
    mutationFn: async ({ id, newQuantity }: { id: string; newQuantity: number }) => {
      if (!user) throw new Error('User not found')
      const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine
      if (isDeviceOffline) {
        await recordOfflineStockAdjustment(id, newQuantity)
        return
      }

      const { error } = await supabase
        .from('inventory')
        .update({ stock_quantity: newQuantity, updated_at: new Date().toISOString() })
        .eq('id', id)

      if (error) throw error
    },
    onMutate: async ({ id, newQuantity }): Promise<MutationContext> => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY })
      const previousData = queryClient.getQueryData<InventoryItem[]>(QUERY_KEY)

      queryClient.setQueryData<InventoryItem[]>(QUERY_KEY, (old = []) =>
        old.map((item) =>
          item.id === id ? { ...item, stock_quantity: newQuantity, updated_at: new Date().toISOString() } : item
        )
      )

      return { previousData }
    },
    onError: (error, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(QUERY_KEY, context.previousData)
      }
      console.error('Error updating stock quantity:', error)
      toast({
        title: 'Error',
        description: 'Failed to update stock quantity',
        variant: 'destructive',
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })

  return {
    inventory,
    loading,
    criticalItems,
    lowItems,
    outOfStockItems,
    totalValue,
    totalCostValue,
    getStockStatus,
    addInventoryItem: (data: InventoryFormData) => addInventoryItemMutation.mutateAsync(data),
    updateInventoryItem: (id: string, updates: Partial<InventoryFormData>) =>
      updateInventoryItemMutation.mutateAsync({ id, updates }),
    deleteInventoryItem: (id: string) => deleteInventoryItemMutation.mutateAsync(id),
    updateStock: (id: string, newQuantity: number) => updateStockMutation.mutateAsync({ id, newQuantity }),
    adjustStock: (id: string, quantity: number, type: 'add' | 'subtract') =>
      adjustStockMutation.mutateAsync({ id, quantity, type }),
    fetchInventory: () => queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    refetch: () => queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  }
}
