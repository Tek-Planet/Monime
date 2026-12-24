import { useState } from 'react';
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
import { ArrowUpRight, Loader2, Wallet, WifiOff } from 'lucide-react';
import { useBusinessWallet, type WalletProvider } from '@/hooks/useBusinessWallet';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useToast } from '@/hooks/use-toast';

interface WalletFundModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  defaultProvider?: WalletProvider;
}

export function WalletFundModal({
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  defaultProvider = 'monime',
}: WalletFundModalProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = controlledOnOpenChange ?? setUncontrolledOpen;

  const { business } = useUserProfile();
  const { toast } = useToast();
  const currency = business?.currency || 'SLE';
  const currencyPrefix = currency === 'SLL' || currency === 'SLE' ? 'Le' : currency;

  const { fundWallet, isFunding, isOnline } = useBusinessWallet(business?.id, {
    enabled: Boolean(business?.id && open),
  });

  const [provider, setProvider] = useState<WalletProvider>(defaultProvider);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('Business wallet top-up');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({
        title: 'Invalid amount',
        description: 'Enter a funding amount greater than zero.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const result = await fundWallet({
        amount: numericAmount,
        provider,
        currency: currency === 'SLL' ? 'SLE' : currency,
        description: description.trim() || 'Business wallet top-up',
      });

      if (result.checkout_url) {
        window.location.assign(result.checkout_url);
      } else {
        toast({
          title: 'Top-up initiated',
          description: 'Your wallet top-up session has been created and is awaiting confirmation.',
        });
        setAmount('');
        setOpen(false);
      }
    } catch {
      // error toast handled by hook
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            Fund Business Wallet
          </DialogTitle>
          <DialogDescription>
            Add money via Monime or Flutterwave. Your wallet balance updates automatically after payment confirmation.
          </DialogDescription>
        </DialogHeader>

        {!isOnline && (
          <Alert variant="destructive">
            <WifiOff className="h-4 w-4" />
            <AlertDescription>
              You are offline. Reconnect to the internet to fund your Business Wallet.
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fund-provider">Payment Partner</Label>
            <Select
              value={provider}
              onValueChange={(v) => setProvider(v === 'flutterwave' ? 'flutterwave' : 'monime')}
            >
              <SelectTrigger id="fund-provider">
                <SelectValue placeholder="Choose payment partner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monime">Monime (Orange Money / Afrimoney SL)</SelectItem>
                <SelectItem value="flutterwave">Flutterwave (Card / Mobile Money)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fund-amount">Amount ({currencyPrefix})</Label>
            <Input
              id="fund-amount"
              type="number"
              min="1"
              step="0.01"
              inputMode="decimal"
              placeholder="e.g. 5000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="fund-desc">Note (optional)</Label>
            <Input
              id="fund-desc"
              type="text"
              maxLength={200}
              placeholder="Business wallet top-up"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isFunding}>
              Cancel
            </Button>
            <Button type="submit" variant="gradient" disabled={isFunding || !isOnline}>
              {isFunding ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Starting checkout...
                </>
              ) : (
                <>
                  Continue to {provider === 'monime' ? 'Monime' : 'Flutterwave'}
                  <ArrowUpRight className="h-4 w-4 ml-1.5" />
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
