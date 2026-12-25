import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Wallet as WalletIcon,
  Plus,
  Send,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  WifiOff,
  Search,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useBusinessWallet, type WalletTransaction } from '@/hooks/useBusinessWallet';
import { useToast } from '@/hooks/use-toast';
import { WalletFundModal } from '@/components/agribusiness/WalletFundModal';
import { WalletPayoutModal } from '@/components/agribusiness/WalletPayoutModal';

type LedgerFilter = 'all' | 'funding' | 'payout' | 'advance_payout' | 'pending' | 'failed';

const FILTER_OPTIONS: Array<{ key: LedgerFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'funding', label: 'Funding' },
  { key: 'payout', label: 'Payouts' },
  { key: 'advance_payout', label: 'Advances' },
  { key: 'pending', label: 'Pending' },
  { key: 'failed', label: 'Failed' },
];

export default function WalletPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { business, loading: bizLoading } = useUserProfile();
  const { toast } = useToast();

  const businessId = business?.id;
  const currency = business?.currency || 'SLE';
  const currencyPrefix = currency === 'SLL' || currency === 'SLE' ? 'Le' : currency;

  const { wallet, transactions, loading, isOnline, refetch, verifyFunding, isVerifying } =
    useBusinessWallet(businessId);

  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [fundOpen, setFundOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [verifyingTxId, setVerifyingTxId] = useState<string | null>(null);
  const handledRedirectRef = useRef(false);

  const handleVerifyFunding = async (walletTxId: string, providerTxId?: string) => {
    try {
      setVerifyingTxId(walletTxId);
      const res = await verifyFunding({
        wallet_tx_id: walletTxId,
        transaction_id: providerTxId,
      });

      if (res.verified || res.status === 'confirmed') {
        const amt = Number(res.transaction?.amount) || 0;
        toast({
          title: 'Wallet funded',
          description: amt
            ? `${currencyPrefix} ${amt.toLocaleString()} has been added to your Business Wallet.`
            : 'Your top-up is confirmed and your balance has been updated.',
        });
      } else if (res.status === 'cancelled' || res.status === 'failed') {
        toast({
          title: res.status === 'cancelled' ? 'Top-up cancelled' : 'Top-up failed',
          description: res.message || 'No funds were added to your Business Wallet.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Still awaiting confirmation',
          description: res.message || 'Payment partner has not confirmed this top-up yet. Please check again shortly.',
        });
      }
    } catch (err) {
      toast({
        title: 'Verification failed',
        description: err instanceof Error ? err.message : 'Unable to verify payment status right now.',
        variant: 'destructive',
      });
    } finally {
      setVerifyingTxId(null);
    }
  };

  // Handle redirect return from Monime / Flutterwave checkout
  useEffect(() => {
    const fundState = searchParams.get('fund');
    const refId = searchParams.get('ref') || searchParams.get('tx_ref');
    const flwTxId = searchParams.get('transaction_id') || undefined;
    const providerStatus = (searchParams.get('status') || '').toLowerCase();

    if (!fundState && !flwTxId) return;
    if (!businessId || !isOnline || handledRedirectRef.current) return;

    handledRedirectRef.current = true;

    const clearParams = () => {
      searchParams.delete('fund');
      searchParams.delete('ref');
      searchParams.delete('tx_ref');
      searchParams.delete('transaction_id');
      searchParams.delete('status');
      setSearchParams(searchParams, { replace: true });
    };

    if (refId) {
      clearParams();
      void handleVerifyFunding(refId, flwTxId);
      return;
    }

    if (fundState === 'cancelled' || providerStatus === 'cancelled') {
      toast({
        title: 'Top-up cancelled',
        description: 'No funds were added to your Business Wallet.',
        variant: 'destructive',
      });
      clearParams();
      return;
    }

    toast({
      title: 'Top-up payment submitted',
      description: 'Your wallet balance will update as soon as the payment partner confirms the transfer.',
    });
    clearParams();
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, businessId, isOnline]);

  const filteredTx = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === 'funding' && tx.transaction_type !== 'funding') return false;
      if (filter === 'payout' && tx.transaction_type !== 'payout') return false;
      if (filter === 'advance_payout' && tx.transaction_type !== 'advance_payout') return false;
      if (filter === 'pending' && tx.status !== 'pending' && tx.status !== 'processing') return false;
      if (filter === 'failed' && tx.status !== 'failed' && tx.status !== 'cancelled') return false;
      if (q) {
        const hay = [
          tx.recipient_name || '',
          tx.recipient_account || '',
          tx.provider_reference || '',
          tx.description || '',
          tx.provider,
          tx.transaction_type,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filter, searchQuery]);

  const renderStatusBadge = (status: WalletTransaction['status']) => {
    switch (status) {
      case 'confirmed':
        return (
          <Badge variant="default" className="gap-1">
            <CheckCircle2 className="h-3 w-3" />
            Confirmed
          </Badge>
        );
      case 'processing':
      case 'pending':
        return (
          <Badge variant="secondary" className="gap-1">
            <Clock className="h-3 w-3" />
            {status === 'processing' ? 'Processing' : 'Pending'}
          </Badge>
        );
      case 'failed':
      case 'cancelled':
        return (
          <Badge variant="destructive" className="gap-1">
            <XCircle className="h-3 w-3" />
            {status === 'cancelled' ? 'Cancelled' : 'Failed'}
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const formatTxType = (type: WalletTransaction['transaction_type']) => {
    if (type === 'advance_payout') return 'Farmer Advance';
    if (type === 'funding') return 'Wallet Top-Up';
    if (type === 'payout') return 'Payout';
    return type.replace('_', ' ');
  };

  if (bizLoading || (loading && isOnline && transactions.length === 0)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        <p className="text-muted-foreground text-sm">Loading Business Wallet...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Business Wallet</h1>
          <p className="text-muted-foreground">
            Fund your wallet and send direct mobile money or bank payouts to farmers and suppliers
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Button variant="outline" onClick={refetch} disabled={!isOnline}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <WalletPayoutModal
            open={payoutOpen}
            onOpenChange={setPayoutOpen}
            trigger={
              <Button variant="outline" disabled={!isOnline}>
                <Send className="h-4 w-4 mr-2" />
                Send Payout
              </Button>
            }
          />
          <WalletFundModal
            open={fundOpen}
            onOpenChange={setFundOpen}
            defaultProvider={wallet?.default_provider || 'monime'}
            trigger={
              <Button variant="gradient" disabled={!isOnline}>
                <Plus className="h-4 w-4 mr-2" />
                Fund Wallet
              </Button>
            }
          />
        </div>
      </div>

      {!isOnline && (
        <Alert variant="destructive">
          <WifiOff className="h-4 w-4" />
          <AlertTitle>Offline Mode</AlertTitle>
          <AlertDescription>
            Business Wallet top-ups and live payouts require an active internet connection. Cash and external payments can still be recorded offline from Produce Purchases and Suppliers.
          </AlertDescription>
        </Alert>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Available Balance</CardTitle>
            <WalletIcon className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {(wallet?.available_balance || 0).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">Ready for farmer payouts</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Reserved / Pending</CardTitle>
            <Clock className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {(wallet?.pending_balance || 0).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">In-flight transfers</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Funded</CardTitle>
            <ArrowDownLeft className="h-4 w-4 text-prosperity-green" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {(wallet?.total_funded || 0).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">Confirmed top-ups</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Paid Out</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {(wallet?.total_paid_out || 0).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">Confirmed disbursements</p>
          </CardContent>
        </Card>
      </div>

      {/* Ledger */}
      <Card className="professional-card">
        <CardHeader className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <CardTitle>Wallet Ledger</CardTitle>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search recipient, ref, note..."
                className="pl-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {FILTER_OPTIONS.map((opt) => (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={filter === opt.key ? 'default' : 'outline'}
                onClick={() => setFilter(opt.key)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {filteredTx.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <WalletIcon className="h-10 w-10 text-muted-foreground/50 mx-auto" />
              <p className="font-medium text-foreground">No wallet transactions yet</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Fund your Business Wallet with Monime or Flutterwave to send tracked mobile money or bank payouts directly to farmers.
              </p>
              {isOnline && (
                <Button variant="outline" size="sm" onClick={() => setFundOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Fund Wallet
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Recipient / Note</TableHead>
                    <TableHead>Partner</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTx.map((tx) => {
                    const isCredit = tx.direction === 'credit';
                    return (
                      <TableRow key={tx.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {format(new Date(tx.created_at), 'dd MMM yyyy, HH:mm')}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-medium text-sm">
                          {formatTxType(tx.transaction_type)}
                        </TableCell>
                        <TableCell className="min-w-[180px]">
                          <div className="text-sm font-medium">
                            {tx.recipient_name || tx.description || '—'}
                          </div>
                          {tx.recipient_account && (
                            <div className="text-xs text-muted-foreground">
                              {tx.recipient_network_or_bank ? `${tx.recipient_network_or_bank} • ` : ''}
                              {tx.recipient_account}
                            </div>
                          )}
                          {tx.failure_reason && (
                            <div className="text-xs text-destructive mt-0.5">{tx.failure_reason}</div>
                          )}
                        </TableCell>
                        <TableCell className="capitalize text-xs text-muted-foreground">
                          {tx.provider}
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground whitespace-nowrap">
                          {tx.provider_reference ? tx.provider_reference.slice(0, 14) : '—'}
                        </TableCell>
                        <TableCell
                          className={`text-right font-semibold tabular-nums whitespace-nowrap ${
                            isCredit ? 'text-prosperity-green' : 'text-foreground'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {currencyPrefix} {Number(tx.amount).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {renderStatusBadge(tx.status)}
                            {tx.transaction_type === 'funding' &&
                              (tx.status === 'pending' || tx.status === 'processing') &&
                              isOnline && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  disabled={isVerifying || verifyingTxId === tx.id}
                                  onClick={() => void handleVerifyFunding(tx.id)}
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 mr-1 ${
                                      verifyingTxId === tx.id ? 'animate-spin' : ''
                                    }`}
                                  />
                                  Verify
                                </Button>
                              )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
