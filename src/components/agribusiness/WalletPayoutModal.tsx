import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Send, ShieldCheck, WifiOff, AlertTriangle } from 'lucide-react';
import {
  useBusinessWallet,
  type WalletChannel,
  type WalletProvider,
} from '@/hooks/useBusinessWallet';
import { useSuppliers, type Supplier } from '@/hooks/useSuppliers';
import { useProducePurchases, type ProducePurchase } from '@/hooks/useProducePurchases';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useBranchContext } from '@/contexts/BranchContext';
import { usePinLock } from '@/contexts/PinLockContext';
import { useToast } from '@/hooks/use-toast';

interface WalletPayoutModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  supplier?: Supplier | null;
  targetPurchase?: ProducePurchase | null;
  defaultType?: 'payout' | 'advance_payout';
  onSubmitted?: () => void;
}

export function WalletPayoutModal({
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  supplier: propSupplier = null,
  targetPurchase = null,
  defaultType = 'payout',
  onSubmitted,
}: WalletPayoutModalProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = controlledOnOpenChange ?? setUncontrolledOpen;

  const { business } = useUserProfile();
  const { selectedBranchId } = useBranchContext();
  const { pinEnabled, verifyPin } = usePinLock();
  const { toast } = useToast();

  const businessId = business?.id;
  const currency = business?.currency || 'SLE';
  const currencyPrefix = currency === 'SLL' || currency === 'SLE' ? 'Le' : currency;

  const { wallet, sendPayout, isSendingPayout, isOnline } = useBusinessWallet(businessId, {
    enabled: Boolean(businessId && open),
  });
  const { suppliers } = useSuppliers(businessId);
  const { purchases } = useProducePurchases(businessId, { enabled: Boolean(businessId && open) });

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(propSupplier?.id || '');
  const [txType, setTxType] = useState<'payout' | 'advance_payout'>(defaultType);
  const [provider, setProvider] = useState<WalletProvider>('monime');
  const [channel, setChannel] = useState<WalletChannel>('mobile_money');
  const [recipientAccount, setRecipientAccount] = useState('');
  const [recipientNetworkOrBank, setRecipientNetworkOrBank] = useState('Orange Money');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState<string[]>([]);
  const [pin, setPin] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);

  const activeSupplier = useMemo(
    () => propSupplier || suppliers.find((s) => s.id === selectedSupplierId) || null,
    [propSupplier, suppliers, selectedSupplierId],
  );

  const unpaidPurchases = useMemo(() => {
    if (!activeSupplier) return [];
    return purchases
      .filter((p) => p.supplier_id === activeSupplier.id && p.balance_due > 0)
      .sort((a, b) => (a.purchase_date || '').localeCompare(b.purchase_date || ''));
  }, [purchases, activeSupplier]);

  useEffect(() => {
    if (!open) return;
    setTxType(targetPurchase ? 'payout' : defaultType);
    if (propSupplier) {
      setSelectedSupplierId(propSupplier.id);
    } else if (targetPurchase) {
      setSelectedSupplierId(targetPurchase.supplier_id);
    }
    if (wallet?.default_provider) {
      setProvider(wallet.default_provider);
    }
    setPin('');
  }, [open, propSupplier, targetPurchase, defaultType, wallet?.default_provider]);

  // Auto-populate payout channel & account from selected farmer/supplier
  useEffect(() => {
    if (!activeSupplier) return;
    if (activeSupplier.payout_method === 'bank' && activeSupplier.account_number) {
      setChannel('bank_transfer');
      setRecipientAccount(activeSupplier.account_number);
      setRecipientNetworkOrBank(activeSupplier.bank_name || '');
    } else {
      setChannel('mobile_money');
      setRecipientAccount(activeSupplier.mobile_money_number || activeSupplier.phone || '');
      setRecipientNetworkOrBank(activeSupplier.mobile_money_network || 'Orange Money');
    }

    if (targetPurchase) {
      setSelectedPurchaseIds([targetPurchase.id]);
      setAmount(String(targetPurchase.balance_due));
      setDescription(`Settlement for ${targetPurchase.purchase_number}`);
    } else if (txType === 'payout') {
      const due = Number(activeSupplier.current_balance) || 0;
      if (due > 0 && !amount) {
        setAmount(String(due));
      }
      if (!description) {
        setDescription(`Payout to ${activeSupplier.name}`);
      }
    } else {
      setSelectedPurchaseIds([]);
      if (!description) {
        setDescription(`Farmer advance to ${activeSupplier.name}`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSupplier?.id, targetPurchase?.id]);

  const numericAmount = Number(amount) || 0;
  const availableBalance = Number(wallet?.available_balance) || 0;
  const insufficientBalance = numericAmount > 0 && numericAmount > availableBalance;

  const togglePurchase = (id: string) => {
    setSelectedPurchaseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const buildAllocations = (): Array<{ produce_purchase_id: string; amount: number }> => {
    if (txType !== 'payout') return [];
    if (targetPurchase) {
      return [
        {
          produce_purchase_id: targetPurchase.id,
          amount: Math.min(numericAmount, Number(targetPurchase.balance_due) || numericAmount),
        },
      ];
    }
    if (selectedPurchaseIds.length === 0) {
      // Leave empty so server RPC allocates oldest unpaid deliveries first (FIFO)
      return [];
    }
    let remaining = numericAmount;
    const list: Array<{ produce_purchase_id: string; amount: number }> = [];
    for (const p of unpaidPurchases) {
      if (!selectedPurchaseIds.includes(p.id) || remaining <= 0) continue;
      const apply = Math.min(remaining, Number(p.balance_due) || 0);
      if (apply > 0) {
        list.push({ produce_purchase_id: p.id, amount: Math.round(apply * 100) / 100 });
        remaining -= apply;
      }
    }
    return list;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupplier) {
      toast({
        title: 'Select a farmer or supplier',
        description: 'Choose who should receive this payout.',
        variant: 'destructive',
      });
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        title: 'Invalid amount',
        description: 'Enter a payout amount greater than zero.',
        variant: 'destructive',
      });
      return;
    }
    if (insufficientBalance) {
      toast({
        title: 'Insufficient wallet balance',
        description: `Available balance is ${currencyPrefix} ${availableBalance.toLocaleString()}. Please fund your wallet first.`,
        variant: 'destructive',
      });
      return;
    }
    if (!recipientAccount.trim() || recipientAccount.trim().length < 6) {
      toast({
        title: 'Missing recipient account',
        description: 'Enter a valid mobile money number or bank account number.',
        variant: 'destructive',
      });
      return;
    }

    if (pinEnabled) {
      if (!pin.trim()) {
        toast({
          title: 'PIN required',
          description: 'Enter your MiBuks security PIN to confirm this payout.',
          variant: 'destructive',
        });
        return;
      }
      setVerifyingPin(true);
      const valid = await verifyPin(pin.trim());
      setVerifyingPin(false);
      if (!valid) {
        toast({
          title: 'Incorrect PIN',
          description: 'The PIN you entered did not match.',
          variant: 'destructive',
        });
        return;
      }
    }

    try {
      await sendPayout({
        supplier_id: activeSupplier.id,
        branch_id: selectedBranchId || null,
        amount: numericAmount,
        currency: currency === 'SLL' ? 'SLE' : currency,
        provider,
        transaction_type: txType,
        recipient_name: activeSupplier.name,
        recipient_channel: channel,
        recipient_account: recipientAccount.trim(),
        recipient_network_or_bank: recipientNetworkOrBank.trim() || undefined,
        allocations: buildAllocations(),
        description:
          description.trim() ||
          (txType === 'advance_payout'
            ? `Advance payout to ${activeSupplier.name}`
            : `Payout to ${activeSupplier.name}`),
      });

      setAmount('');
      setPin('');
      setSelectedPurchaseIds([]);
      setOpen(false);
      onSubmitted?.();
    } catch {
      // handled by hook toast
    }
  };

  const busy = isSendingPayout || verifyingPin;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-5 w-5 text-primary" />
            Send Wallet Payout
          </DialogTitle>
          <DialogDescription>
            Disburse funds from your Business Wallet directly to a farmer or supplier. Balances and deliveries update automatically once confirmed.
          </DialogDescription>
        </DialogHeader>

        {!isOnline && (
          <Alert variant="destructive">
            <WifiOff className="h-4 w-4" />
            <AlertDescription>
              Live payouts require an internet connection. You can still record Cash/External payments offline.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Available Wallet Balance</span>
          <span className="font-semibold tabular-nums">
            {currencyPrefix} {availableBalance.toLocaleString()}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Payout Type</Label>
              <Select
                value={txType}
                onValueChange={(v) => setTxType(v === 'advance_payout' ? 'advance_payout' : 'payout')}
                disabled={Boolean(targetPurchase)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="payout">Settle Balance / Deliveries</SelectItem>
                  <SelectItem value="advance_payout">Farmer Advance</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Payment Partner</Label>
              <Select
                value={provider}
                onValueChange={(v) => setProvider(v === 'flutterwave' ? 'flutterwave' : 'monime')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monime">Monime</SelectItem>
                  <SelectItem value="flutterwave">Flutterwave</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Farmer / Supplier</Label>
            <Select
              value={activeSupplier?.id || ''}
              onValueChange={setSelectedSupplierId}
              disabled={Boolean(propSupplier || targetPurchase)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select farmer or supplier" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                    {s.current_balance > 0
                      ? ` (Owed ${currencyPrefix} ${Number(s.current_balance).toLocaleString()})`
                      : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Channel</Label>
              <Select
                value={channel}
                onValueChange={(v) => setChannel(v === 'bank_transfer' ? 'bank_transfer' : 'mobile_money')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mobile_money">Mobile Money</SelectItem>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="payout-network">
                {channel === 'bank_transfer' ? 'Bank Code / Name' : 'Mobile Network'}
              </Label>
              <Input
                id="payout-network"
                value={recipientNetworkOrBank}
                onChange={(e) => setRecipientNetworkOrBank(e.target.value)}
                placeholder={channel === 'bank_transfer' ? 'e.g. Rokel Bank' : 'e.g. Orange Money / Afrimoney'}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="payout-account">
                {channel === 'bank_transfer' ? 'Account Number' : 'Mobile Money Number'}
              </Label>
              <Input
                id="payout-account"
                value={recipientAccount}
                onChange={(e) => setRecipientAccount(e.target.value)}
                placeholder={channel === 'bank_transfer' ? 'Account number' : '+232 7X XXX XXX'}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="payout-amount">Amount ({currencyPrefix})</Label>
              <Input
                id="payout-amount"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
          </div>

          {insufficientBalance && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Amount exceeds your available wallet balance ({currencyPrefix} {availableBalance.toLocaleString()}).
              </AlertDescription>
            </Alert>
          )}

          {txType === 'payout' && !targetPurchase && unpaidPurchases.length > 0 && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Optional: select specific deliveries (leave unchecked to settle oldest first)
              </Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border divide-y">
                {unpaidPurchases.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Checkbox
                        checked={selectedPurchaseIds.includes(p.id)}
                        onCheckedChange={() => togglePurchase(p.id)}
                      />
                      <span className="font-medium truncate">{p.purchase_number}</span>
                      <span className="text-muted-foreground truncate">{p.item_name}</span>
                    </div>
                    <span className="font-semibold tabular-nums shrink-0">
                      {currencyPrefix} {Number(p.balance_due).toLocaleString()}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="payout-desc">Description / Reference Note</Label>
            <Input
              id="payout-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
              placeholder="e.g. Cocoa delivery settlement"
            />
          </div>

          {pinEnabled && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <Label htmlFor="payout-pin" className="flex items-center gap-1.5 text-sm">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Confirm with Security PIN
              </Label>
              <Input
                id="payout-pin"
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="Enter your PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                required
              />
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gradient"
              disabled={busy || !isOnline || insufficientBalance || !activeSupplier}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send {numericAmount > 0 ? `${currencyPrefix} ${numericAmount.toLocaleString()}` : 'Payout'}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
