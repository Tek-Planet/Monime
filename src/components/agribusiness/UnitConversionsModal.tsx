import { useState } from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Scale, Plus, Trash2, Sparkles } from "lucide-react";
import { useUnitConversions } from "@/hooks/useUnitConversions";
import { useInventory } from "@/hooks/useInventory";
import { useUserProfile } from "@/hooks/useUserProfile";

interface UnitConversionsModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
}

const BASE_UNIT_OPTIONS = ["kg", "g", "litre", "piece", "unit", "bag", "tonne"];

export function UnitConversionsModal({
  open: controlledOpen,
  onOpenChange,
  trigger,
}: UnitConversionsModalProps = {}) {
  const { business } = useUserProfile();
  const businessId = business?.id;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    if (controlledOpen === undefined) setInternalOpen(next);
  };

  const {
    conversions,
    loading,
    upsertConversion,
    deleteConversion,
    seedStarterConversions,
    isSaving,
  } = useUnitConversions(businessId, { enabled: open });

  const { inventory } = useInventory(businessId);

  const [inventoryItemId, setInventoryItemId] = useState<string>("__global__");
  const [unitName, setUnitName] = useState("");
  const [baseUnit, setBaseUnit] = useState("kg");
  const [factor, setFactor] = useState("");

  const handleSelectItem = (value: string) => {
    setInventoryItemId(value);
    if (value !== "__global__") {
      const matched = inventory.find((i) => i.id === value);
      if (matched?.base_unit) {
        setBaseUnit(matched.base_unit);
      }
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFactor = parseFloat(factor);
    if (!unitName.trim() || !parsedFactor || parsedFactor <= 0) return;

    await upsertConversion({
      inventory_item_id: inventoryItemId === "__global__" ? null : inventoryItemId,
      unit_name: unitName.trim(),
      base_unit: baseUnit.trim() || "kg",
      conversion_to_base: parsedFactor,
    });

    setUnitName("");
    setFactor("");
    setInventoryItemId("__global__");
  };

  const itemNameById = new Map(inventory.map((i) => [i.id, i.name]));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger !== undefined ? (
        trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>
      ) : (
        <DialogTrigger asChild>
          <Button variant="outline">
            <Scale className="h-4 w-4 mr-2" />
            Unit Conversions
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[680px] max-w-[94vw] max-h-[88vh] flex flex-col p-4 sm:p-6">
        <DialogHeader className="flex-shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <Scale className="h-5 w-5 text-primary" />
                Produce Unit Conversions
              </DialogTitle>
              <DialogDescription className="text-left mt-1">
                Configure how bags, crates, and bundles convert into each produce item&apos;s base inventory unit.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => seedStarterConversions()}
              disabled={isSaving}
              className="shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Add Common Agri Units
            </Button>
          </div>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 space-y-5 pr-1">
          {/* Add Conversion Form */}
          <form onSubmit={handleAdd} className="bg-muted/40 border rounded-lg p-3.5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Add New Conversion Rule
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="conv-scope" className="text-xs">Applies To</Label>
                <Select value={inventoryItemId} onValueChange={handleSelectItem}>
                  <SelectTrigger id="conv-scope">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__global__">All Produce (Business-wide)</SelectItem>
                    {inventory.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} ({item.base_unit || "unit"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="conv-unit-name" className="text-xs">Purchase Unit Name *</Label>
                <Input
                  id="conv-unit-name"
                  placeholder="e.g. 62.5kg Bag, Crate, Bunch"
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="conv-factor" className="text-xs">Base Units per Purchase Unit *</Label>
                <Input
                  id="conv-factor"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  placeholder="e.g. 62.5"
                  value={factor}
                  onChange={(e) => setFactor(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div>
                <Label htmlFor="conv-base-unit" className="text-xs">Base Unit *</Label>
                <Select value={baseUnit} onValueChange={setBaseUnit}>
                  <SelectTrigger id="conv-base-unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BASE_UNIT_OPTIONS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-muted-foreground tabular-nums">
                {unitName.trim() && factor
                  ? `Preview: 1 ${unitName.trim()} = ${factor} ${baseUnit}`
                  : "Example: 1 50kg Bag = 50 kg"}
              </span>
              <Button type="submit" size="sm" disabled={isSaving || !unitName.trim() || !factor}>
                <Plus className="h-4 w-4 mr-1" />
                Save Rule
              </Button>
            </div>
          </form>

          {/* Existing Conversions Table */}
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
            </div>
          ) : conversions.length === 0 ? (
            <div className="text-center py-8 border rounded-lg text-muted-foreground">
              <Scale className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium text-foreground">No conversion rules configured yet</p>
              <p className="text-xs mt-1">
                Click &ldquo;Add Common Agri Units&rdquo; above or create your own bag/crate weights.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Unit Name</TableHead>
                  <TableHead>Conversion</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conversions.map((conv) => (
                  <TableRow key={conv.id}>
                    <TableCell className="font-medium">{conv.unit_name}</TableCell>
                    <TableCell className="tabular-nums text-sm">
                      1 {conv.unit_name} = {conv.conversion_to_base} {conv.base_unit}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {conv.inventory_item_id
                        ? itemNameById.get(conv.inventory_item_id) || "Specific Item"
                        : "Business-wide"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteConversion(conv.id)}
                        className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                        aria-label={`Delete ${conv.unit_name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
