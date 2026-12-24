import { useState, useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Wallet, Save } from "lucide-react";
import { useSuppliers, type Supplier } from "@/hooks/useSuppliers";
import { useFarmerAdvances } from "@/hooks/useFarmerAdvances";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useToast } from "@/hooks/use-toast";
import { useOffline } from "@/contexts/OfflineContext";
import { OfflineFormBanner } from "@/components/OfflineFormBanner";

interface RecordFarmerAdvanceModalProps {
  supplier?: Supplier | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  onAdvanceRecorded?: () => void;
}

export function RecordFarmerAdvanceModal({
  supplier: fixedSupplier,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  onAdvanceRecorded,
}: RecordFarmerAdvanceModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  const { business } = useUserProfile();
  const businessId = business?.id;
  const currencyPrefix = (business?.currency || "SLL") === "SLL" ? "Le" : business?.currency || "Le";
  const { isOnline } = useOffline();
  const { toast } = useToast();

  const { suppliers } = useSuppliers(businessId);
  const { recordAdvance, isRecording } = useFarmerAdvances(businessId);

  const [selectedSupplierId, setSelectedSupplierId] = useState(fixedSupplier?.id || "");
  const [amount, setAmount] = useState("");
  const [advanceDate, setAdvanceDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [method, setMethod] = useState<"cash" | "mobile_money" | "bank_transfer" | "cheque">("cash");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [purpose, setPurpose] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (open && fixedSupplier?.id) {
      setSelectedSupplierId(fixedSupplier.id);
    }
  }, [open, fixedSupplier?.id]);

  const activeSupplier =
    fixedSupplier || suppliers.find((s) => s.id === selectedSupplierId) || null;

  const farmerChoices = suppliers.filter((s) => s.supplier_type === "farmer");
  const selectableSuppliers = farmerChoices.length > 0 ? farmerChoices : suppliers;

  const resetForm = () => {
    if (!fixedSupplier) setSelectedSupplierId("");
    setAmount("");
    setAdvanceDate(new Date().toISOString().split("T")[0]);
    setMethod("cash");
    setReferenceNumber("");
    setPurpose("");
    setNotes("");
  };

  const handleSave = async () => {
    const parsedAmount = parseFloat(amount);
    if (!selectedSupplierId) {
      toast({
        title: "Select a Farmer",
        description: "Choose the farmer or supplier receiving this advance.",
        variant: "destructive",
      });
      return;
    }
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast({
        title: "Invalid Amount",
        description: "Enter an advance amount greater than zero.",
        variant: "destructive",
      });
      return;
    }

    try {
      await recordAdvance({
        supplier_id: selectedSupplierId,
        supplier_name: activeSupplier?.name,
        amount: parsedAmount,
        advance_date: advanceDate,
        disbursement_method: method,
        reference_number: referenceNumber.trim() || undefined,
        purpose: purpose.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      resetForm();
      setOpen(false);
      onAdvanceRecorded?.();
    } catch {
      // Toast handled by hook
    }
  };

  const content = (
    <DialogContent className="sm:max-w-[500px] max-w-[95vw] max-h-[85vh] flex flex-col p-4 sm:p-6">
      <DialogHeader className="flex-shrink-0">
        <DialogTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" />
          Issue Farmer Advance
        </DialogTitle>
        <DialogDescription className="text-left">
          Record pre-harvest cash or mobile money issued to a farmer. Advances are tracked separately from expenses and can be deducted during produce deliveries or settlements.
        </DialogDescription>
      </DialogHeader>

      <div className="overflow-y-auto flex-1 space-y-4 pr-1">
        <OfflineFormBanner moduleName="farmer advance" />

        {!fixedSupplier ? (
          <div>
            <Label htmlFor="advance-farmer">Farmer / Supplier *</Label>
            <Select value={selectedSupplierId} onValueChange={setSelectedSupplierId}>
              <SelectTrigger id="advance-farmer">
                <SelectValue placeholder="Select farmer" />
              </SelectTrigger>
              <SelectContent>
                {selectableSuppliers.map((sup) => (
                  <SelectItem key={sup.id} value={sup.id}>
                    {sup.name}
                    {(sup.advance_balance || 0) > 0
                      ? ` (Adv: ${currencyPrefix} ${(sup.advance_balance || 0).toLocaleString()})`
                      : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="bg-muted/60 rounded-lg p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground">Farmer</div>
              <div className="font-semibold">{fixedSupplier.name}</div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-xs text-muted-foreground">Current Active Advance</div>
              <div className="font-bold text-primary">
                {currencyPrefix} {(fixedSupplier.advance_balance || 0).toLocaleString()}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="advance-amount">Advance Amount *</Label>
            <Input
              id="advance-amount"
              type="number"
              step="0.01"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <div>
            <Label htmlFor="advance-date">Date *</Label>
            <Input
              id="advance-date"
              type="date"
              value={advanceDate}
              onChange={(e) => setAdvanceDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="advance-method">Disbursement Channel</Label>
            <Select
              value={method}
              onValueChange={(v) =>
                setMethod(v as "cash" | "mobile_money" | "bank_transfer" | "cheque")
              }
            >
              <SelectTrigger id="advance-method">
                <SelectValue placeholder="Select channel" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="mobile_money">Mobile Money (External)</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer (External)</SelectItem>
                <SelectItem value="cheque">Cheque</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="advance-ref">Reference Number</Label>
            <Input
              id="advance-ref"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="Optional txn ID"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="advance-purpose">Purpose</Label>
          <Input
            id="advance-purpose"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="e.g. Seeds, farm labor, harvest transport"
          />
        </div>

        <div>
          <Label htmlFor="advance-notes">Notes</Label>
          <Textarea
            id="advance-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Additional details or repayment terms"
            rows={2}
          />
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="outline" onClick={() => setOpen(false)} className="flex-1">
            Cancel
          </Button>
          <Button
            variant="gradient"
            onClick={handleSave}
            disabled={isRecording || !selectedSupplierId || !amount}
            className="flex-1"
          >
            <Save className="h-4 w-4 mr-1" />
            {isRecording
              ? "Saving..."
              : !isOnline
                ? "Save Advance (Offline)"
                : "Issue Advance"}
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
