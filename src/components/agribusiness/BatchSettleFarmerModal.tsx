import { useState, useMemo, useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Layers, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";
import { useSuppliers, type Supplier } from "@/hooks/useSuppliers";
import { useProducePurchases } from "@/hooks/useProducePurchases";
import { useProduceSettlements } from "@/hooks/useProduceSettlements";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useToast } from "@/hooks/use-toast";
import { useOffline } from "@/contexts/OfflineContext";
import { OfflineFormBanner } from "@/components/OfflineFormBanner";

interface BatchSettleFarmerModalProps {
  supplier?: Supplier | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  onSettled?: () => void;
}

export function BatchSettleFarmerModal({
  supplier: fixedSupplier,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  onSettled,
}: BatchSettleFarmerModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  const { business } = useUserProfile();
  const businessId = business?.id;
  const currencyPrefix = (business?.currency || "SLL") === "SLL" ? "Le" : business?.currency || "Le";
  const { isOnline } = useOffline();
  const { toast } = useToast();

  const { suppliers } = useSuppliers(businessId);
  const { purchases } = useProducePurchases(businessId, { enabled: open });
  const { settlePurchases, isSettling } = useProduceSettlements(businessId);

  const [selectedSupplierId, setSelectedSupplierId] = useState(fixedSupplier?.id || "");
  const [allocationMode, setAllocationMode] = useState<"fifo" | "manual">("fifo");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [advanceToApply, setAdvanceToApply] = useState("");
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open && fixedSupplier?.id) {
      setSelectedSupplierId(fixedSupplier.id);
    }
  }, [open, fixedSupplier?.id]);

  // Farmers that currently have unpaid/partial produce deliveries
  const suppliersWithUnpaid = useMemo(() => {
    const unpaidIds = new Set(
      purchases.filter((p) => p.balance_due > 0).map((p) => p.supplier_id)
    );
    return suppliers.filter((s) => unpaidIds.has(s.id));
  }, [purchases, suppliers]);

  const activeSupplier =
    fixedSupplier || suppliers.find((s) => s.id === selectedSupplierId) || null;

  // Ordered oldest-first for FIFO allocation
  const unpaidDeliveries = useMemo(() => {
    if (!selectedSupplierId) return [];
    return purchases
      .filter((p) => p.supplier_id === selectedSupplierId && p.balance_due > 0)
      .sort(
        (a, b) =>
          (a.purchase_date || "").localeCompare(b.purchase_date || "") ||
          a.created_at.localeCompare(b.created_at)
      );
  }, [purchases, selectedSupplierId]);

  const totalDue = useMemo(
    () => unpaidDeliveries.reduce((sum, p) => sum + (Number(p.balance_due) || 0), 0),
    [unpaidDeliveries]
  );

  const availableAdvance = Math.max(0, Number(activeSupplier?.advance_balance) || 0);
  const parsedCash = Math.max(0, parseFloat(cashAmount) || 0);
  const parsedAdvance = Math.min(
    Math.max(0, parseFloat(advanceToApply) || 0),
    availableAdvance,
    totalDue
  );

  // Manual total allocated
  const manualTotal = useMemo(() => {
    return unpaidDeliveries.reduce((sum, p) => {
      const val = Math.min(p.balance_due, Math.max(0, parseFloat(manualAmounts[p.id] || "0") || 0));
      return sum + val;
    }, 0);
  }, [unpaidDeliveries, manualAmounts]);

  // Live allocation preview per delivery
  const previewRows = useMemo(() => {
    let remainingPool = parsedAdvance + parsedCash;
    return unpaidDeliveries.map((p) => {
      const applied =
        allocationMode === "manual"
          ? Math.min(p.balance_due, Math.max(0, parseFloat(manualAmounts[p.id] || "0") || 0))
          : Math.min(p.balance_due, Math.max(0, remainingPool));

      if (allocationMode === "fifo") {
        remainingPool = Math.max(0, Math.round((remainingPool - applied) * 100) / 100);
      }

      const remainingAfter = Math.max(0, Math.round((p.balance_due - applied) * 100) / 100);
      const nextStatus =
        remainingAfter === 0 ? "paid" : applied > 0 || p.amount_paid > 0 || p.advance_deducted > 0 ? "partial" : "unpaid";

      return { purchase: p, applied: Math.round(applied * 100) / 100, remainingAfter, nextStatus };
    });
  }, [unpaidDeliveries, allocationMode, parsedAdvance, parsedCash, manualAmounts]);

  const totalAppliedPreview = previewRows.reduce((s, r) => s + r.applied, 0);

  const handleToggleManualDelivery = (purchaseId: string, balanceDue: number, checked: boolean) => {
    setManualAmounts((prev) => ({
      ...prev,
      [purchaseId]: checked ? String(balanceDue) : "",
    }));
  };

  const handleFillFullDue = () => {
    const remainingAfterAdv = Math.max(0, Math.round((totalDue - parsedAdvance) * 100) / 100);
    setCashAmount(String(remainingAfterAdv));
  };

  const handleApplyMaxAdvance = () => {
    const maxAdv = Math.min(availableAdvance, totalDue);
    setAdvanceToApply(String(maxAdv));
  };

  const handleSyncManualToCash = () => {
    const neededCash = Math.max(0, Math.round((manualTotal - parsedAdvance) * 100) / 100);
    setCashAmount(String(neededCash));
  };

  const resetForm = () => {
    if (!fixedSupplier) setSelectedSupplierId("");
    setAllocationMode("fifo");
    setCashAmount("");
    setAdvanceToApply("");
    setManualAmounts({});
    setReferenceNumber("");
    setNotes("");
    setPaymentMethod("cash");
    setPaymentDate(new Date().toISOString().split("T")[0]);
  };

  const handleSubmit = async () => {
    if (!selectedSupplierId) {
      toast({
        title: "Select a Farmer",
        description: "Choose a farmer with unpaid deliveries.",
        variant: "destructive",
      });
      return;
    }

    if (unpaidDeliveries.length === 0) {
      toast({
        title: "No Unpaid Deliveries",
        description: "This farmer has no pending produce purchase balances.",
        variant: "destructive",
      });
      return;
    }

    let finalAllocations: { produce_purchase_id: string; amount: number }[] | null = null;
    let finalCash = parsedCash;
    let finalAdvance = parsedAdvance;

    if (allocationMode === "manual") {
      const entries = unpaidDeliveries
        .map((p) => ({
          produce_purchase_id: p.id,
          amount: Math.min(p.balance_due, Math.max(0, parseFloat(manualAmounts[p.id] || "0") || 0)),
        }))
        .filter((e) => e.amount > 0);

      if (entries.length === 0) {
        toast({
          title: "Select Deliveries",
          description: "Enter an allocation amount for at least one delivery.",
          variant: "destructive",
        });
        return;
      }

      finalAllocations = entries;
      const targetSum = entries.reduce((s, e) => s + e.amount, 0);
      if (finalAdvance + finalCash <= 0) {
        // Auto-match cash to manual total if user didn't type a separate cash number
        finalCash = Math.round(targetSum * 100) / 100;
      } else if (finalAdvance + finalCash > targetSum) {
        // Cap cash so we never overpay beyond allocated deliveries
        finalAdvance = Math.min(finalAdvance, targetSum);
        finalCash = Math.max(0, Math.round((targetSum - finalAdvance) * 100) / 100);
      }
    }

    if (finalCash + finalAdvance <= 0) {
      toast({
        title: "Enter Settlement Amount",
        description: "Enter a cash/external payment or apply an active advance.",
        variant: "destructive",
      });
      return;
    }

    try {
      await settlePurchases({
        supplier_id: selectedSupplierId,
        payment_date: paymentDate,
        payment_amount: finalCash,
        advance_amount: finalAdvance,
        payment_method: paymentMethod,
        reference_number: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        allocations: finalAllocations,
      });

      resetForm();
      setOpen(false);
      onSettled?.();
    } catch {
      // Error toast handled by hook
    }
  };

  const content = (
    <DialogContent className="sm:max-w-[680px] max-w-[95vw] max-h-[88vh] flex flex-col p-4 sm:p-6">
      <DialogHeader className="flex-shrink-0">
        <DialogTitle className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-primary" />
          Batch Settle Farmer Deliveries
        </DialogTitle>
        <DialogDescription className="text-left">
          Pay multiple unpaid or partial produce deliveries in one settlement using cash, mobile money, bank transfer, and/or active farmer advances. No duplicate expenses are created.
        </DialogDescription>
      </DialogHeader>

      <div className="overflow-y-auto flex-1 space-y-4 pr-1">
        <OfflineFormBanner moduleName="settlement" />

        {/* Farmer selector */}
        {!fixedSupplier ? (
          <div>
            <Label htmlFor="batch-farmer">Farmer / Supplier *</Label>
            <Select
              value={selectedSupplierId}
              onValueChange={(val) => {
                setSelectedSupplierId(val);
                setManualAmounts({});
                setAdvanceToApply("");
                setCashAmount("");
              }}
            >
              <SelectTrigger id="batch-farmer">
                <SelectValue
                  placeholder={
                    suppliersWithUnpaid.length === 0
                      ? "No farmers with unpaid deliveries"
                      : "Select farmer to settle"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {suppliersWithUnpaid.map((sup) => (
                  <SelectItem key={sup.id} value={sup.id}>
                    {sup.name} · Owed {currencyPrefix} {sup.current_balance.toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="bg-muted/60 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-muted-foreground">Farmer</div>
              <div className="font-semibold">{fixedSupplier.name}</div>
            </div>
            <div className="flex items-center gap-5 tabular-nums">
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Unpaid Deliveries Due</div>
                <div className="font-bold text-orange-600">
                  {currencyPrefix} {totalDue.toLocaleString()}
                </div>
              </div>
              {availableAdvance > 0 && (
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">Active Advance</div>
                  <div className="font-bold text-primary">
                    {currencyPrefix} {availableAdvance.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeSupplier && unpaidDeliveries.length > 0 && (
          <>
            {/* Summary strip when farmer chosen via dropdown */}
            {!fixedSupplier && (
              <div className="bg-muted/60 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-sm tabular-nums">
                <span>
                  <span className="text-muted-foreground">Unpaid Deliveries:</span>{" "}
                  <strong>{unpaidDeliveries.length}</strong>
                </span>
                <span>
                  <span className="text-muted-foreground">Total Due:</span>{" "}
                  <strong className="text-orange-600">
                    {currencyPrefix} {totalDue.toLocaleString()}
                  </strong>
                </span>
                {availableAdvance > 0 && (
                  <span>
                    <span className="text-muted-foreground">Active Advance:</span>{" "}
                    <strong className="text-primary">
                      {currencyPrefix} {availableAdvance.toLocaleString()}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium">Allocation Mode</Label>
              <div className="inline-flex rounded-lg border bg-muted/40 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={allocationMode === "fifo" ? "default" : "ghost"}
                  onClick={() => setAllocationMode("fifo")}
                  className="h-7 px-3 text-xs"
                >
                  Auto (Oldest First / FIFO)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={allocationMode === "manual" ? "default" : "ghost"}
                  onClick={() => setAllocationMode("manual")}
                  className="h-7 px-3 text-xs"
                >
                  Manual Selection
                </Button>
              </div>
            </div>

            {/* Funding Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label htmlFor="batch-cash">Cash / External Payment</Label>
                  <button
                    type="button"
                    onClick={allocationMode === "manual" && manualTotal > 0 ? handleSyncManualToCash : handleFillFullDue}
                    className="text-xs text-primary hover:underline"
                  >
                    {allocationMode === "manual" && manualTotal > 0 ? "Match selected" : "Fill full due"}
                  </button>
                </div>
                <Input
                  id="batch-cash"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  placeholder="0.00"
                />
              </div>

              {availableAdvance > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label htmlFor="batch-advance">Apply Active Advance</Label>
                    <button
                      type="button"
                      onClick={handleApplyMaxAdvance}
                      className="text-xs text-primary hover:underline"
                    >
                      Apply max
                    </button>
                  </div>
                  <Input
                    id="batch-advance"
                    type="number"
                    step="0.01"
                    min="0"
                    max={Math.min(availableAdvance, totalDue)}
                    value={advanceToApply}
                    onChange={(e) => setAdvanceToApply(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor="batch-date">Payment Date</Label>
                <Input
                  id="batch-date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="batch-method">Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger id="batch-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="mobile_money">Mobile Money</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="batch-ref">Reference</Label>
                <Input
                  id="batch-ref"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Optional ref"
                />
              </div>
            </div>

            {/* Deliveries Preview / Manual Allocation List */}
            <div className="border rounded-lg divide-y">
              <div className="px-3 py-2 bg-muted/40 flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Unpaid / Partial Deliveries ({unpaidDeliveries.length})</span>
                <span className="tabular-nums">
                  Allocating: {currencyPrefix} {totalAppliedPreview.toLocaleString()}
                </span>
              </div>
              <div className="max-h-[220px] overflow-y-auto divide-y">
                {previewRows.map(({ purchase, applied, remainingAfter, nextStatus }) => {
                  const isChecked = (parseFloat(manualAmounts[purchase.id] || "0") || 0) > 0;
                  return (
                    <div
                      key={purchase.id}
                      className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {allocationMode === "manual" && (
                          <Checkbox
                            className="mt-1"
                            checked={isChecked}
                            onCheckedChange={(checked) =>
                              handleToggleManualDelivery(
                                purchase.id,
                                purchase.balance_due,
                                Boolean(checked)
                              )
                            }
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium flex items-center gap-2 flex-wrap">
                            <span className="tabular-nums">{purchase.purchase_number}</span>
                            <span className="text-xs text-muted-foreground font-normal">
                              {format(new Date(purchase.purchase_date), "MMM d, yyyy")}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {purchase.item_name || "Produce"} · Due{" "}
                            <span className="tabular-nums font-medium text-orange-600">
                              {currencyPrefix} {purchase.balance_due.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:justify-end tabular-nums">
                        {allocationMode === "manual" ? (
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            max={purchase.balance_due}
                            value={manualAmounts[purchase.id] || ""}
                            onChange={(e) =>
                              setManualAmounts((prev) => ({
                                ...prev,
                                [purchase.id]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            className="h-8 w-28 text-right text-xs"
                          />
                        ) : (
                          <span className="text-xs font-medium text-prosperity-green">
                            {applied > 0 ? `-${currencyPrefix} ${applied.toLocaleString()}` : "—"}
                          </span>
                        )}
                        <Badge
                          variant={
                            nextStatus === "paid"
                              ? "default"
                              : nextStatus === "partial"
                                ? "secondary"
                                : "outline"
                          }
                          className="capitalize text-[11px] min-w-[54px] justify-center"
                        >
                          {nextStatus}
                        </Badge>
                        {applied > 0 && remainingAfter > 0 && (
                          <span className="text-[11px] text-muted-foreground">
                            left {currencyPrefix} {remainingAfter.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <Label htmlFor="batch-notes">Notes</Label>
              <Textarea
                id="batch-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Settlement notes (optional)"
                rows={2}
              />
            </div>
          </>
        )}

        {activeSupplier && unpaidDeliveries.length === 0 && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-prosperity-green opacity-80" />
            All produce deliveries for {activeSupplier.name} are fully settled.
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="outline" onClick={() => setOpen(false)} className="flex-1">
            Cancel
          </Button>
          <Button
            variant="gradient"
            onClick={handleSubmit}
            disabled={
              isSettling ||
              !selectedSupplierId ||
              unpaidDeliveries.length === 0 ||
              (allocationMode === "fifo" && parsedCash + parsedAdvance <= 0) ||
              (allocationMode === "manual" && manualTotal <= 0)
            }
            className="flex-1"
          >
            <CheckCircle2 className="h-4 w-4 mr-1" />
            {isSettling
              ? "Settling..."
              : !isOnline
                ? "Save Settlement (Offline)"
                : "Confirm Settlement"}
          </Button>
        </div>
      </div>
    </DialogContent>
  );

  if (trigger) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        {content}
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {content}
    </Dialog>
  );
}
