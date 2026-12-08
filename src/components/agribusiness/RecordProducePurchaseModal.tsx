import { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Wheat, Sprout, Package } from "lucide-react";
import { useSuppliers } from "@/hooks/useSuppliers";
import { useInventory } from "@/hooks/useInventory";
import { useUnitConversions } from "@/hooks/useUnitConversions";
import { useProducePurchases } from "@/hooks/useProducePurchases";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useOffline } from "@/contexts/OfflineContext";
import { OfflineFormBanner } from "@/components/OfflineFormBanner";
import { AddSupplierModal } from "@/components/AddSupplierModal";
import { AddInventoryModal } from "@/components/inventory/AddInventoryModal";

interface RecordProducePurchaseModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  preselectedFarmerId?: string;
  onPurchaseRecorded?: () => void;
  trigger?: React.ReactNode;
}

export function RecordProducePurchaseModal({
  open: controlledOpen,
  onOpenChange,
  preselectedFarmerId,
  onPurchaseRecorded,
  trigger,
}: RecordProducePurchaseModalProps = {}) {
  const { business } = useUserProfile();
  const { isOnline } = useOffline();
  const businessId = business?.id;
  const currency = business?.currency || "SLL";
  const currencyPrefix = currency === "SLL" ? "Le" : currency;

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    if (controlledOpen === undefined) setInternalOpen(next);
  };

  const { suppliers } = useSuppliers(businessId);
  const { inventory } = useInventory(businessId);
  const { getUnitsForItem } = useUnitConversions(businessId, { enabled: open });
  const { recordProducePurchase, isRecording } = useProducePurchases(businessId, { enabled: open });

  const [quickAddFarmerOpen, setQuickAddFarmerOpen] = useState(false);
  const [quickAddProduceOpen, setQuickAddProduceOpen] = useState(false);

  const [supplierId, setSupplierId] = useState(preselectedFarmerId || "");
  const [inventoryItemId, setInventoryItemId] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [quantity, setQuantity] = useState("");
  const [unitName, setUnitName] = useState("kg");
  const [customUnitName, setCustomUnitName] = useState("");
  const [conversionFactor, setConversionFactor] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [grade, setGrade] = useState("");
  const [deductionPct, setDeductionPct] = useState("0");
  const [advanceDeducted, setAdvanceDeducted] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("credit");
  const [amountPaid, setAmountPaid] = useState("0");
  const [notes, setNotes] = useState("");
  const [recordExpense, setRecordExpense] = useState(false);

  // Sync preselectedFarmerId when modal opens
  useEffect(() => {
    if (open && preselectedFarmerId) {
      setSupplierId(preselectedFarmerId);
    }
  }, [open, preselectedFarmerId]);

  const sortedSuppliers = useMemo(() => {
    return [...suppliers].sort((a, b) => {
      const aFarmer = a.supplier_type === "farmer" ? 0 : 1;
      const bFarmer = b.supplier_type === "farmer" ? 0 : 1;
      if (aFarmer !== bFarmer) return aFarmer - bFarmer;
      return a.name.localeCompare(b.name);
    });
  }, [suppliers]);

  const sortedInventory = useMemo(() => {
    return [...inventory].sort((a, b) => {
      const aRaw = a.item_type === "raw_produce" ? 0 : 1;
      const bRaw = b.item_type === "raw_produce" ? 0 : 1;
      if (aRaw !== bRaw) return aRaw - bRaw;
      return a.name.localeCompare(b.name);
    });
  }, [inventory]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) || null,
    [suppliers, supplierId]
  );

  const selectedItem = useMemo(
    () => inventory.find((i) => i.id === inventoryItemId) || null,
    [inventory, inventoryItemId]
  );

  const baseUnit = selectedItem?.base_unit || "kg";
  const unitOptions = useMemo(
    () => getUnitsForItem(selectedItem?.id, baseUnit),
    [getUnitsForItem, selectedItem?.id, baseUnit]
  );

  const handleSelectItem = (itemId: string) => {
    setInventoryItemId(itemId);
    const item = inventory.find((i) => i.id === itemId);
    if (item) {
      const itemBase = item.base_unit || "kg";
      setUnitName(itemBase);
      setCustomUnitName("");
      setConversionFactor("1");
      if (item.default_grade && !grade) {
        setGrade(item.default_grade);
      }
      if (item.cost_price && item.cost_price > 0 && !unitPrice) {
        setUnitPrice(String(item.cost_price));
      }
    }
  };

  const handleSelectUnit = (value: string) => {
    setUnitName(value);
    if (value !== "__custom__") {
      const matched = unitOptions.find((u) => u.unit_name === value);
      if (matched) {
        setConversionFactor(String(matched.conversion_to_base));
      }
    }
  };

  // Calculations
  const qtyNum = Math.max(0, parseFloat(quantity) || 0);
  const factorNum = Math.max(0.0001, parseFloat(conversionFactor) || 1);
  const priceNum = Math.max(0, parseFloat(unitPrice) || 0);
  const dedPctNum = Math.min(100, Math.max(0, parseFloat(deductionPct) || 0));
  const baseQty = Math.round(qtyNum * factorNum * 10000) / 10000;
  const effectiveQty = qtyNum * (1 - dedPctNum / 100);
  const grossAmount = Math.round(effectiveQty * priceNum * 100) / 100;

  const availableAdvance = Math.max(0, Number(selectedSupplier?.advance_balance) || 0);
  const maxAdvanceDeduct = Math.min(availableAdvance, grossAmount);
  const advDeductNum = Math.min(
    Math.max(0, parseFloat(advanceDeducted) || 0),
    maxAdvanceDeduct
  );
  const netPayable = Math.max(0, Math.round((grossAmount - advDeductNum) * 100) / 100);

  const paidNum =
    paymentMethod === "credit"
      ? 0
      : Math.min(Math.max(0, parseFloat(amountPaid) || 0), netPayable);
  const balanceDue = Math.max(0, Math.round((netPayable - paidNum) * 100) / 100);

  const handlePaymentMethodChange = (nextMethod: string) => {
    setPaymentMethod(nextMethod);
    if (nextMethod === "credit") {
      setAmountPaid("0");
    } else if (netPayable > 0 && (parseFloat(amountPaid) || 0) === 0) {
      setAmountPaid(String(netPayable));
    }
  };

  const resolvedUnitName =
    unitName === "__custom__" ? customUnitName.trim() || baseUnit : unitName || baseUnit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || !inventoryItemId || qtyNum <= 0 || factorNum <= 0) return;

    await recordProducePurchase({
      supplier_id: supplierId,
      inventory_item_id: inventoryItemId,
      purchase_date: purchaseDate,
      quantity: qtyNum,
      unit_name: resolvedUnitName,
      conversion_factor: factorNum,
      unit_price: priceNum,
      grade: grade.trim() || undefined,
      deduction_pct: dedPctNum,
      advance_deducted: advDeductNum,
      amount_paid: paidNum,
      payment_method: paymentMethod,
      notes: notes.trim() || undefined,
      record_expense: recordExpense,
      supplier_name: selectedSupplier?.name,
      item_name: selectedItem?.name,
      base_unit: baseUnit,
    });

    // Reset form
    setQuantity("");
    setUnitPrice("");
    setGrade("");
    setDeductionPct("0");
    setAdvanceDeducted("0");
    setPaymentMethod("credit");
    setAmountPaid("0");
    setNotes("");
    setRecordExpense(false);
    if (!preselectedFarmerId) setSupplierId("");
    setInventoryItemId("");
    setOpen(false);
    onPurchaseRecorded?.();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {trigger !== undefined ? (
          trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>
        ) : (
          <DialogTrigger asChild>
            <Button variant="gradient">
              <Plus className="h-4 w-4 mr-2" />
              Record Purchase
            </Button>
          </DialogTrigger>
        )}
        <DialogContent className="sm:max-w-[700px] max-w-[94vw] max-h-[90vh] flex flex-col p-4 sm:p-6">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <Wheat className="h-5 w-5 text-primary" />
              Record Produce Purchase
            </DialogTitle>
            <DialogDescription className="text-left">
              Log raw crop intake from a farmer, convert buying units to stock base units, and track payouts.
            </DialogDescription>
          </DialogHeader>

          <OfflineFormBanner moduleName="produce purchase" />

          <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 space-y-4 pr-1">
            {/* Farmer & Produce Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pp-farmer">Farmer / Supplier *</Label>
                  <button
                    type="button"
                    onClick={() => setQuickAddFarmerOpen(true)}
                    className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <Sprout className="h-3 w-3" />+ New Farmer
                  </button>
                </div>
                <Select value={supplierId} onValueChange={setSupplierId}>
                  <SelectTrigger id="pp-farmer">
                    <SelectValue placeholder="Select farmer or supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedSuppliers.map((sup) => (
                      <SelectItem key={sup.id} value={sup.id}>
                        {sup.name}
                        {sup.supplier_type === "farmer" ? " (Farmer)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pp-item">Produce / Crop Item *</Label>
                  <button
                    type="button"
                    onClick={() => setQuickAddProduceOpen(true)}
                    className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <Package className="h-3 w-3" />+ New Produce
                  </button>
                </div>
                <Select value={inventoryItemId} onValueChange={handleSelectItem}>
                  <SelectTrigger id="pp-item">
                    <SelectValue placeholder="Select crop / produce item" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedInventory.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.base_unit || "unit"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Quantity, Unit, Conversion Factor, Price */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pp-qty">Quantity *</Label>
                <Input
                  id="pp-qty"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-unit">Buying Unit *</Label>
                <Select value={unitName} onValueChange={handleSelectUnit}>
                  <SelectTrigger id="pp-unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {unitOptions.map((u) => (
                      <SelectItem key={u.unit_name} value={u.unit_name}>
                        {u.unit_name} ({u.conversion_to_base} {baseUnit})
                      </SelectItem>
                    ))}
                    <SelectItem value="__custom__">Custom Unit...</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-factor">Factor ({baseUnit}/unit)</Label>
                <Input
                  id="pp-factor"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={conversionFactor}
                  onChange={(e) => setConversionFactor(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-price">Price per {resolvedUnitName} *</Label>
                <Input
                  id="pp-price"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            </div>

            {unitName === "__custom__" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pp-custom-unit">Custom Unit Name *</Label>
                  <Input
                    id="pp-custom-unit"
                    placeholder="e.g. Headpan, Basket, 62.5kg Sack"
                    value={customUnitName}
                    onChange={(e) => setCustomUnitName(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            {/* Date, Grade, Moisture/Impurity Deduction, Advance Deduction */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pp-date">Purchase Date</Label>
                <Input
                  id="pp-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-grade">Quality / Grade</Label>
                <Input
                  id="pp-grade"
                  placeholder="Grade A, FAQ..."
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-deduction">Deduction %</Label>
                <Input
                  id="pp-deduction"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={deductionPct}
                  onChange={(e) => setDeductionPct(e.target.value)}
                  className="tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-advance">
                  Deduct Advance
                  {availableAdvance > 0 && (
                    <span className="text-[11px] text-muted-foreground ml-1 tabular-nums">
                      (Max {currencyPrefix} {availableAdvance.toLocaleString()})
                    </span>
                  )}
                </Label>
                <Input
                  id="pp-advance"
                  type="number"
                  step="0.01"
                  min="0"
                  max={availableAdvance}
                  disabled={availableAdvance <= 0}
                  value={advanceDeducted}
                  onChange={(e) => setAdvanceDeducted(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            {/* Live Calculation Summary */}
            <div className="bg-muted/60 rounded-lg p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tabular-nums">
              <div>
                <div className="text-xs text-muted-foreground">Stock Added</div>
                <div className="font-semibold">
                  {baseQty.toLocaleString()} {baseUnit}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Gross Amount</div>
                <div className="font-semibold">
                  {currencyPrefix} {grossAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Net Payable</div>
                <div className="font-semibold text-primary">
                  {currencyPrefix} {netPayable.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Balance Due</div>
                <div className={`font-semibold ${balanceDue > 0 ? "text-orange-600" : "text-foreground"}`}>
                  {currencyPrefix} {balanceDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Payment Mode & Amount Paid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pp-pay-method">Payment Mode</Label>
                <Select value={paymentMethod} onValueChange={handlePaymentMethodChange}>
                  <SelectTrigger id="pp-pay-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="credit">Pay Later (Credit / Farmer Payable)</SelectItem>
                    <SelectItem value="cash">Cash Paid Now</SelectItem>
                    <SelectItem value="mobile_money">Mobile Money Paid Now</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer Paid Now</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pp-paid">Amount Paid Now ({currencyPrefix})</Label>
                <Input
                  id="pp-paid"
                  type="number"
                  step="0.01"
                  min="0"
                  max={netPayable}
                  disabled={paymentMethod === "credit"}
                  value={paymentMethod === "credit" ? "0" : amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pp-notes">Notes (Optional)</Label>
              <Textarea
                id="pp-notes"
                rows={2}
                placeholder="Moisture test remarks, sack count, buying center notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex items-start space-x-2.5 pt-1">
              <Checkbox
                id="pp-record-expense"
                checked={recordExpense}
                onCheckedChange={(checked) => setRecordExpense(Boolean(checked))}
              />
              <div className="leading-tight">
                <Label htmlFor="pp-record-expense" className="text-sm font-medium cursor-pointer">
                  Also log entry on Expenses ledger
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Leave unchecked if you track crop purchases via Inventory &amp; Farmer Payables to avoid double counting expenses.
                </p>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="flex-1">
                Cancel
              </Button>
              <Button
                type="submit"
                variant="gradient"
                disabled={isRecording || !supplierId || !inventoryItemId || qtyNum <= 0}
                className="flex-1"
              >
                {isRecording
                  ? isOnline
                    ? "Recording..."
                    : "Saving Offline..."
                  : !isOnline
                    ? "Save Purchase (Offline)"
                    : "Save Produce Purchase"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Farmer */}
      <AddSupplierModal
        defaultSupplierType="farmer"
        open={quickAddFarmerOpen}
        onOpenChange={setQuickAddFarmerOpen}
        trigger={null}
        onSupplierCreated={(created) => {
          setSupplierId(created.id);
        }}
      />

      {/* Quick Add Produce */}
      <AddInventoryModal
        defaultItemType="raw_produce"
        open={quickAddProduceOpen}
        onOpenChange={setQuickAddProduceOpen}
        onItemCreated={(created) => {
          handleSelectItem(created.id);
        }}
      >
        {null}
      </AddInventoryModal>
    </>
  );
}
