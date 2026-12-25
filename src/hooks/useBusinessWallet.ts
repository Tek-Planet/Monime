import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useOffline } from '@/contexts/OfflineContext';

export type WalletProvider = 'monime' | 'flutterwave';
export type WalletTxType =
  | 'funding'
  | 'payout'
  | 'advance_payout'
  | 'refund'
  | 'fee'
  | 'adjustment';
export type WalletTxStatus = 'pending' | 'processing' | 'confirmed' | 'failed' | 'cancelled';
export type WalletChannel = 'mobile_money' | 'bank_transfer';

export interface BusinessWallet {
  id: string;
  business_id: string;
  currency: string;
  available_balance: number;
  pending_balance: number;
  total_funded: number;
  total_paid_out: number;
  default_provider: WalletProvider;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: string;
  wallet_id: string;
  business_id: string;
  branch_id: string | null;
  transaction_type: WalletTxType;
  direction: 'credit' | 'debit';
  amount: number;
  fee_amount: number;
  currency: string;
  provider: WalletProvider | 'internal';
  provider_reference: string | null;
  idempotency_key: string;
  status: WalletTxStatus;
  supplier_id: string | null;
  supplier_payment_id: string | null;
  farmer_advance_id: string | null;
  recipient_name: string | null;
  recipient_channel: WalletChannel | null;
  recipient_account: string | null;
  recipient_network_or_bank: string | null;
  allocation_payload: Array<{ produce_purchase_id: string; amount: number }> | null;
  description: string | null;
  failure_reason: string | null;
  initiated_by: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FundWalletInput {
  amount: number;
  provider: WalletProvider;
  currency?: string;
  description?: string;
}

export interface FundWalletResult {
  success: boolean;
  provider: WalletProvider;
  transaction: WalletTransaction;
  checkout_url: string | null;
  session_id: string | null;
}

export interface WalletPayoutInput {
  supplier_id: string;
  branch_id?: string | null;
  amount: number;
  currency?: string;
  provider: WalletProvider;
  transaction_type: 'payout' | 'advance_payout';
  recipient_name?: string;
  recipient_channel: WalletChannel;
  recipient_account: string;
  recipient_network_or_bank?: string;
  allocations?: Array<{ produce_purchase_id: string; amount: number }>;
  description?: string;
}

export interface WalletPayoutResult {
  success: boolean;
  transaction: WalletTransaction;
  already_dispatched?: boolean;
}

export interface VerifyFundingInput {
  wallet_tx_id: string;
  transaction_id?: string;
}

export interface VerifyFundingResult {
  verified: boolean;
  status: WalletTxStatus;
  already_confirmed?: boolean;
  message?: string;
  transaction: WalletTransaction;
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

async function extractFunctionError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data) {
    const errVal = (data as { error?: unknown }).error;
    if (typeof errVal === 'string' && errVal.trim()) return errVal;
  }
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = (await ctx.json()) as { error?: string; message?: string };
        if (parsed?.error) return parsed.error;
        if (parsed?.message) return parsed.message;
      } catch {
        // ignore JSON parse failure
      }
    }
  }
  if (error instanceof Error) return error.message;
  return 'Request failed. Please try again.';
}

export function useBusinessWallet(businessId?: string, options?: { enabled?: boolean }) {
  const { toast } = useToast();
  const { isOnline } = useOffline();
  const queryClient = useQueryClient();
  const isEnabled = Boolean(businessId) && (options?.enabled ?? true);

  const walletQueryKey = ['business-wallet', businessId];
  const txQueryKey = ['wallet-transactions', businessId];

  const {
    data: wallet = null,
    isLoading: walletLoading,
    error: walletError,
  } = useQuery({
    queryKey: walletQueryKey,
    queryFn: async (): Promise<BusinessWallet | null> => {
      if (!businessId || !isOnline) return null;
      const { data, error } = await supabase
        .from('business_wallets')
        .select('*')
        .eq('business_id', businessId)
        .maybeSingle();

      if (error) {
        if (isMissingRelationError(error)) return null;
        throw error;
      }
      if (!data) return null;

      return {
        ...data,
        available_balance: Number(data.available_balance) || 0,
        pending_balance: Number(data.pending_balance) || 0,
        total_funded: Number(data.total_funded) || 0,
        total_paid_out: Number(data.total_paid_out) || 0,
        default_provider: data.default_provider === 'flutterwave' ? 'flutterwave' : 'monime',
      };
    },
    enabled: isEnabled && isOnline,
    staleTime: 30 * 1000,
  });

  const {
    data: transactions = [],
    isLoading: txLoading,
    error: txError,
  } = useQuery({
    queryKey: txQueryKey,
    queryFn: async (): Promise<WalletTransaction[]> => {
      if (!businessId || !isOnline) return [];
      const { data, error } = await supabase
        .from('wallet_transactions')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) {
        if (isMissingRelationError(error)) return [];
        throw error;
      }

      return (data || []).map((row) => ({
        ...row,
        amount: Number(row.amount) || 0,
        fee_amount: Number(row.fee_amount) || 0,
        transaction_type: row.transaction_type as WalletTxType,
        direction: row.direction === 'credit' ? 'credit' : 'debit',
        provider:
          row.provider === 'flutterwave' || row.provider === 'internal'
            ? row.provider
            : 'monime',
        status: row.status as WalletTxStatus,
        recipient_channel:
          row.recipient_channel === 'bank_transfer' || row.recipient_channel === 'mobile_money'
            ? row.recipient_channel
            : null,
        allocation_payload: Array.isArray(row.allocation_payload)
          ? (row.allocation_payload as Array<{ produce_purchase_id: string; amount: number }>)
          : null,
      }));
    },
    enabled: isEnabled && isOnline,
    staleTime: 30 * 1000,
  });

  useEffect(() => {
    if (!isEnabled || !isOnline) return;
    const channel = supabase
      .channel(`business-wallet-${businessId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'business_wallets', filter: `business_id=eq.${businessId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: walletQueryKey });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallet_transactions', filter: `business_id=eq.${businessId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: txQueryKey });
          queryClient.invalidateQueries({ queryKey: walletQueryKey });
          queryClient.invalidateQueries({ queryKey: ['suppliers'] });
          queryClient.invalidateQueries({ queryKey: ['produce-purchases'] });
          queryClient.invalidateQueries({ queryKey: ['farmer-advances'] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEnabled, isOnline, businessId, queryClient]);

  const fundMutation = useMutation({
    mutationFn: async (input: FundWalletInput): Promise<FundWalletResult> => {
      if (!businessId) throw new Error('Business not found');
      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        throw new Error('Internet connection is required to fund the Business Wallet.');
      }

      const { data, error } = await supabase.functions.invoke('wallet-fund', {
        body: {
          business_id: businessId,
          amount: input.amount,
          provider: input.provider,
          currency: input.currency || wallet?.currency || 'SLE',
          description: input.description,
          idempotency_key: `fund-${businessId}-${crypto.randomUUID()}`,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
      });

      if (error || (data && typeof data === 'object' && 'error' in data)) {
        const msg = await extractFunctionError(error, data);
        throw new Error(msg);
      }

      return data as FundWalletResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: txQueryKey });
      queryClient.invalidateQueries({ queryKey: walletQueryKey });
    },
    onError: (err) => {
      toast({
        title: 'Wallet Funding Failed',
        description: err instanceof Error ? err.message : 'Unable to start top-up session.',
        variant: 'destructive',
      });
    },
  });

  const payoutMutation = useMutation({
    mutationFn: async (input: WalletPayoutInput): Promise<WalletPayoutResult> => {
      if (!businessId) throw new Error('Business not found');
      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        throw new Error('Internet connection is required to send Business Wallet payouts.');
      }

      const { data, error } = await supabase.functions.invoke('wallet-payout', {
        body: {
          business_id: businessId,
          branch_id: input.branch_id || null,
          supplier_id: input.supplier_id,
          amount: input.amount,
          currency: input.currency || wallet?.currency || 'SLE',
          provider: input.provider,
          transaction_type: input.transaction_type,
          recipient_name: input.recipient_name,
          recipient_channel: input.recipient_channel,
          recipient_account: input.recipient_account,
          recipient_network_or_bank: input.recipient_network_or_bank,
          allocations: input.allocations,
          description: input.description,
          idempotency_key: `payout-${businessId}-${crypto.randomUUID()}`,
        },
      });

      if (error || (data && typeof data === 'object' && 'error' in data)) {
        const msg = await extractFunctionError(error, data);
        throw new Error(msg);
      }

      return data as WalletPayoutResult;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: txQueryKey });
      queryClient.invalidateQueries({ queryKey: walletQueryKey });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['produce-purchases'] });
      queryClient.invalidateQueries({ queryKey: ['farmer-advances'] });
      const status = result.transaction?.status;
      toast({
        title: status === 'confirmed' ? 'Payout Confirmed' : 'Payout Submitted',
        description:
          status === 'confirmed'
            ? 'Funds were sent and farmer balances have been updated.'
            : 'Funds are reserved while the payment partner completes this transfer.',
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: txQueryKey });
      queryClient.invalidateQueries({ queryKey: walletQueryKey });
      toast({
        title: 'Payout Failed',
        description: err instanceof Error ? err.message : 'Unable to send payout.',
        variant: 'destructive',
      });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: async (input: VerifyFundingInput): Promise<VerifyFundingResult> => {
      if (!businessId) throw new Error('Business not found');
      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        throw new Error('Internet connection is required to verify payment status.');
      }

      const { data, error } = await supabase.functions.invoke('wallet-verify', {
        body: {
          business_id: businessId,
          wallet_tx_id: input.wallet_tx_id,
          transaction_id: input.transaction_id || undefined,
        },
      });

      if (error || (data && typeof data === 'object' && 'error' in data)) {
        const msg = await extractFunctionError(error, data);
        throw new Error(msg);
      }

      return data as VerifyFundingResult;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: txQueryKey });
      queryClient.invalidateQueries({ queryKey: walletQueryKey });
    },
  });

  return {
    wallet,
    transactions,
    loading: walletLoading || txLoading,
    error: walletError?.message || txError?.message || null,
    isOnline,
    fundWallet: (input: FundWalletInput) => fundMutation.mutateAsync(input),
    isFunding: fundMutation.isPending,
    sendPayout: (input: WalletPayoutInput) => payoutMutation.mutateAsync(input),
    isSendingPayout: payoutMutation.isPending,
    verifyFunding: (input: VerifyFundingInput) => verifyMutation.mutateAsync(input),
    isVerifying: verifyMutation.isPending,
    refetch: () => {
      queryClient.invalidateQueries({ queryKey: walletQueryKey });
      queryClient.invalidateQueries({ queryKey: txQueryKey });
    },
  };
}
