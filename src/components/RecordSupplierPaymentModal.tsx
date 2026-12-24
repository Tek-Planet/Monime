import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DollarSign, Save } from "lucide-react";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Supplier } from "@/hooks/useSuppliers";
import { type ProducePurchase } from "@/hooks/useProducePurchases";
import { useProduceSettlements } from "@/hooks/useProduceSettlements";
import { useOffline } from "@/contexts/OfflineContext";
import { OfflineFormBanner } from "@/components/OfflineFormBanner";

interface RecordSupplierPaymentModalProps {
  supplier: Supplier;
  targetPurchase?: ProducePurchase | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaymentRecorded?: () => void;
}

export function RecordSupplierPaymentModal({
  supplier,
  targetPurchase,
  open,
  onOpenChange,
  onPaymentRecorded,
}: RecordSupplierPaymentModalProps) {
  const [loading, setLoading] = useState(false);
  const [paymentData, setPaymentData] = useState({
    amount: "",
    advance_amount: "",
    payment_date: new Date().toISOString().split("T")[0],
    payment_method: "cash",
    reference_number: "",
    notes: "",
  });
  const { toast } = useToast();
  const { isOnline } = useOffline();
  const { settlePurchases, isSettling } = useProduceSettlements(supplier.business_id);

  const availableAdvance = Math.max(0, Number(supplier.advance_balance) || 0);
  const maxDue = targetPurchase ? Math.max(0, Number(targetPurchase.balance_due) || 0) : null;

  useEffect(() => {
    if (open) {
      setPaymentData({
        amount: targetPurchase ? String(targetPurchase.balance_due) : "",
        advance_amount: "",
        payment_date: new Date().toISOString().split("T")[0],
        payment_method: "cash",
        reference_number: targetPurchase ? targetPurchase.purchase_number : "",
        notes: "",
      });
    }
  }, [open, targetPurchase]);

  const parsedCash = Math.max(0, parseFloat(paymentData.amount) || 0);
  const parsedAdvance = targetPurchase
    ? Math.min(
        Math.max(0, parseFloat(paymentData.advance_amount) || 0),
        availableAdvance,
        maxDue ?? 0
      )
    : 0;

  const remainingAfter =
    targetPurchase !== undefined && targetPurchase !== null
      ? Math.max(0, Math.round((targetPurchase.balance_due - parsedCash - parsedAdvance) * 100) / 100)
      : null;

  const handleApplyMaxAdvance = () => {
    if (!targetPurchase) return;
    const maxAdv = Math.min(availableAdvance, targetPurchase.balance_due);
    const remainingCash = Math.max(0, Math.round((targetPurchase.balance_due - maxAdv) * 100) / 100);
    setPaymentData((prev) => ({
      ...prev,
      advance_amount: String(maxAdv),
      amount: remainingCash > 0 ? String(remainingCash) : "",
    }));
  };

  const handleSave = async () => {
    // Targeted single-purchase settlement (supports partial payment + advance deduction)
    if (targetPurchase) {
      if (parsedCash + parsedAdvance <= 0) {
        toast({
          title: "Invalid Amount",
          description: "Enter a payment amount or apply an active advance greater than zero.",
          variant: "destructive",
        });
        return;
      }

      if (parsedCash + parsedAdvance > targetPurchase.balance_due + 0.001) {
        toast({
          title: "Exceeds Balance Due",
          description: `Maximum settlement for ${targetPurchase.purchase_number} is Le ${targetPurchase.balance_due.toFixed(2)}.`,
          variant: "destructive",
        });
        return;
      }

      try {
        await settlePurchases({
          supplier_id: supplier.id,
          payment_date: paymentData.payment_date,
          payment_amount: parsedCash,
          advance_amount: parsedAdvance,
          payment_method: paymentData.payment_method,
          reference_number: paymentData.reference_number.trim() || undefined,
          notes: paymentData.notes.trim() || undefined,
          allocations: [
            {
              produce_purchase_id: targetPurchase.id,
              amount: Math.min(targetPurchase.balance_due, parsedCash + parsedAdvance),
            },
          ],
        });

        onOpenChange(false);
        onPaymentRecorded?.();
      } catch {
        // Error toast handled by hook
      }
      return;
    }

    // Standard general supplier payment (unchanged for non-agri / unallocated payments)
    const amount = parseFloat(paymentData.amount);
    if (isNaN(amount) || amount <= 0) {
      toast({
        title: "Invalid Amount",
        description: "Please enter a valid payment amount",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error("You must be logged in to record payments");
      }

      const { error } = await supabase.from("supplier_payments").insert({
        supplier_id: supplier.id,
        business_id: supplier.business_id,
        user_id: user.id,
        amount,
        payment_date: paymentData.payment_date,
        payment_method: paymentData.payment_method,
        reference_number: paymentData.reference_number || null,
        notes: paymentData.notes || null,
      });

      if (error) throw error;

      toast({
        title: "Payment Recorded",
        description: `Payment of Le ${amount.toFixed(2)} recorded successfully`,
      });

      setPaymentData({
        amount: "",
        advance_amount: "",
        payment_date: new Date().toISOString().split("T")[0],
        payment_method: "cash",
        reference_number: "",
        notes: "",
      });

      onOpenChange(false);
      onPaymentRecorded?.();
    } catch (error) {
      console.error("Error recording payment:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to record payment",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || isSettling;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-w-[95vw] max-h-[85vh] flex flex-col p-4 sm:p-6">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <DollarSign className="h-5 w-5" />
            {targetPurchase ? `Settle ${targetPurchase.purchase_number}` : "Record Payment"}
          </DialogTitle>
          <DialogDescription className="text-left">
            {targetPurchase ? (
              <>
                Pay part or all of <span className="font-medium">{targetPurchase.item_name || "produce delivery"}</span> owed to{" "}
                <span className="font-medium">{supplier.name}</span>. No duplicate expense is created.
              </>
            ) : (
              <>
                Record a payment to <span className="font-medium">{supplier.name}</span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 space-y-4 pr-1">
          {targetPurchase && <OfflineFormBanner moduleName="payment" />}

          {/* Current Balance / Target Purchase Summary */}
          <div className="bg-muted p-4 rounded-lg flex items-center justify-between gap-4 tabular-nums">
            <div>
              <div className="text-xs text-muted-foreground">
                {targetPurchase ? "Delivery Balance Due" : "Current Outstanding Balance"}
              </div>
              <div className="text-xl font-bold text-orange-600">
                Le {(targetPurchase ? targetPurchase.balance_due : supplier.current_balance).toFixed(2)}
              </div>
              {targetPurchase && remainingAfter !== null && parsedCash + parsedAdvance > 0 && (
                <div className="text-xs text-muted-foreground mt-0.5">
                  Remaining after: <span className="font-medium text-foreground">Le {remainingAfter.toFixed(2)}</span>{" "}
                  ({remainingAfter === 0 ? "Paid" : "Partial"})
                </div>
              )}
            </div>
            {targetPurchase && availableAdvance > 0 && (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Active Advance</div>
                <div className="text-base font-bold text-primary">
                  Le {availableAdvance.toFixed(2)}
                </div>
              </div>
            )}
          </div>

          {targetPurchase && availableAdvance > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label htmlFor="advance_amount">Apply Active Advance</Label>
                <button
                  type="button"
                  onClick={handleApplyMaxAdvance}
                  className="text-xs text-primary hover:underline"
                >
                  Apply max
                </button>
              </div>
              <Input
                id="advance_amount"
                type="number"
                step="0.01"
                min="0"
                max={Math.min(availableAdvance, targetPurchase.balance_due)}
                value={paymentData.advance_amount}
                onChange={(e) => setPaymentData({ ...paymentData, advance_amount: e.target.value })}
                placeholder="0.00 (optional)"
              />
            </div>
          )}

          <div>
            <Label htmlFor="amount">
              {targetPurchase ? "Cash / External Payment Amount" : "Payment Amount *"}
            </Label>
            <Input
              id="amount"
              type="number"
              step="0.01"
              min="0"
              max={targetPurchase ? targetPurchase.balance_due : undefined}
              value={paymentData.amount}
              onChange={(e) => setPaymentData({ ...paymentData, amount: e.target.value })}
              placeholder={targetPurchase ? "Enter full or partial amount" : "Enter amount"}
            />
          </div>

          <div>
            <Label htmlFor="payment_date">Payment Date *</Label>
            <Input
              id="payment_date"
              type="date"
              value={paymentData.payment_date}
              onChange={(e) => setPaymentData({ ...paymentData, payment_date: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="payment_method">Payment Method</Label>
            <Select
              value={paymentData.payment_method}
              onValueChange={(value) => setPaymentData({ ...paymentData, payment_method: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="mobile_money">Mobile Money</SelectItem>
                <SelectItem value="cheque">Cheque</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="reference_number">Reference Number</Label>
            <Input
              id="reference_number"
              value={paymentData.reference_number}
              onChange={(e) => setPaymentData({ ...paymentData, reference_number: e.target.value })}
              placeholder="Transaction reference (optional)"
            />
          </div>

          <div>
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              value={paymentData.notes}
              onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
              placeholder="Additional notes"
              rows={2}
            />
          </div>

          <div className="flex gap-3 pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              Cancel
            </Button>
            <Button
              variant="gradient"
              onClick={handleSave}
              disabled={
                isBusy ||
                (targetPurchase ? parsedCash + parsedAdvance <= 0 : !paymentData.amount)
              }
              className="flex-1"
            >
              <Save className="h-4 w-4 mr-1" />
              {isBusy
                ? "Saving..."
                : targetPurchase && !isOnline
                  ? "Save (Offline)"
                  : targetPurchase
                    ? "Record Settlement"
                    : "Record Payment"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
