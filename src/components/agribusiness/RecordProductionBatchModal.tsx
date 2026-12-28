import { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, AlertTriangle, Factory, ArrowRight } from 'lucide-react';
import { useInventory } from '@/hooks/useInventory';
import { useBusinessInfo } from '@/hooks/useBusinessInfo';
import type { CreateProductionBatchPayload } from '@/hooks/useProductionBatches';

interface RecordProductionBatchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: CreateProductionBatchPayload) => Promise<boolean>;
  isSubmitting: boolean;
}

interface InputRowState {
  key: string;
  inventory_item_id: string;
  quantity: string;
  unit_cost: string;
}

interface OutputRowState {
  key: string;
  inventory_item_id: string;
  quantity: string;
}

function makeRowKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatMoney(amount: number, currency?: string | null): string {
  const code = (currency || 'SLL').toUpperCase();
  const formatted = amount.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  if (code === 'SLL' || code === 'SLE') return `Le ${formatted}`;
  return `${code} ${formatted}`;
}

export function RecordProductionBatchModal({
  open,
  onOpenChange,
  onSubmit,
  isSubmitting,
}: RecordProductionBatchModalProps) {
  const { inventory: inventoryItems } = useInventory();
  const { businessInfo } = useBusinessInfo();
  const currency = businessInfo?.currency || 'SLL';

  const [title, setTitle] = useState('');
  const [batchDate, setBatchDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [inputs, setInputs] = useState<InputRowState[]>([
    { key: makeRowKey('in'), inventory_item_id: '', quantity: '', unit_cost: '' },
  ]);
  const [outputs, setOutputs] = useState<OutputRowState[]>([
    { key: makeRowKey('out'), inventory_item_id: '', quantity: '' },
  ]);
  const [millingCost, setMillingCost] = useState('');
  const [laborCost, setLaborCost] = useState('');
  const [fuelCost, setFuelCost] = useState('');
  const [packagingCost, setPackagingCost] = useState('');
  const [otherCost, setOtherCost] = useState('');
  const [recordExpense, setRecordExpense] = useState(false);
  const [expensePaymentMethod, setExpensePaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');

  const itemMap = useMemo(
    () => new Map(inventoryItems.map((item) => [item.id, item])),
    [inventoryItems]
  );

  // Prefer raw_produce for inputs and finished_good for outputs, while keeping all items selectable
  const inputOptions = useMemo(() => {
    const raw = inventoryItems.filter((i) => i.item_type === 'raw_produce');
    const rest = inventoryItems.filter((i) => i.item_type !== 'raw_produce');
    return [...raw, ...rest];
  }, [inventoryItems]);

  const outputOptions = useMemo(() => {
    const finished = inventoryItems.filter((i) => i.item_type === 'finished_good');
    const rest = inventoryItems.filter((i) => i.item_type !== 'finished_good');
    return [...finished, ...rest];
  }, [inventoryItems]);

  const resetForm = () => {
    setTitle('');
    setBatchDate(new Date().toISOString().split('T')[0]);
    setInputs([{ key: makeRowKey('in'), inventory_item_id: '', quantity: '', unit_cost: '' }]);
    setOutputs([{ key: makeRowKey('out'), inventory_item_id: '', quantity: '' }]);
    setMillingCost('');
    setLaborCost('');
    setFuelCost('');
    setPackagingCost('');
    setOtherCost('');
    setRecordExpense(false);
    setExpensePaymentMethod('cash');
    setNotes('');
  };

  const preview = useMemo(() => {
    let rawInputCost = 0;
    let totalInputQty = 0;
    const stockWarnings: string[] = [];

    for (const row of inputs) {
      if (!row.inventory_item_id) continue;
      const item = itemMap.get(row.inventory_item_id);
      const qty = Math.max(0, Number(row.quantity) || 0);
      const cost =
        row.unit_cost !== ''
          ? Math.max(0, Number(row.unit_cost) || 0)
          : Math.max(0, Number(item?.cost_price) || 0);

      rawInputCost += qty * cost;
      totalInputQty += qty;

      if (item && qty > Number(item.stock_quantity || 0)) {
        stockWarnings.push(
          `${item.name}: needs ${qty} ${item.base_unit || 'units'}, only ${Number(item.stock_quantity || 0)} available`
        );
      }
    }

    const processingCost =
      Math.max(0, Number(millingCost) || 0) +
      Math.max(0, Number(laborCost) || 0) +
      Math.max(0, Number(fuelCost) || 0) +
      Math.max(0, Number(packagingCost) || 0) +
      Math.max(0, Number(otherCost) || 0);

    const totalBatchCost = rawInputCost + processingCost;
    const totalOutputQty = outputs.reduce((sum, row) => {
      if (!row.inventory_item_id) return sum;
      return sum + Math.max(0, Number(row.quantity) || 0);
    }, 0);

    const yieldPct = totalInputQty > 0 ? (totalOutputQty / totalInputQty) * 100 : 0;

    const outputEstimates = outputs
      .filter((o) => o.inventory_item_id && Number(o.quantity) > 0)
      .map((o) => {
        const item = itemMap.get(o.inventory_item_id);
        const qty = Number(o.quantity);
        const allocatedCost = totalOutputQty > 0 ? totalBatchCost * (qty / totalOutputQty) : 0;
        const unitCost = qty > 0 ? allocatedCost / qty : 0;
        return {
          key: o.key,
          name: item?.name || 'Item',
          unit: item?.base_unit || 'unit',
          qty,
          allocatedCost,
          unitCost,
        };
      });

    return {
      rawInputCost,
      processingCost,
      totalBatchCost,
      totalInputQty,
      totalOutputQty,
      yieldPct,
      stockWarnings,
      outputEstimates,
    };
  }, [fuelCost, inputs, itemMap, laborCost, millingCost, otherCost, outputs, packagingCost]);

  const handleSelectInputItem = (rowKey: string, itemId: string) => {
    const item = itemMap.get(itemId);
    setInputs((prev) =>
      prev.map((row) =>
        row.key === rowKey
          ? {
              ...row,
              inventory_item_id: itemId,
              unit_cost: item?.cost_price != null ? String(item.cost_price) : '',
            }
          : row
      )
    );
  };

  const canSubmit =
    !isSubmitting &&
    title.trim().length > 0 &&
    inputs.some((r) => r.inventory_item_id && Number(r.quantity) > 0) &&
    outputs.some((r) => r.inventory_item_id && Number(r.quantity) > 0) &&
    preview.stockWarnings.length === 0;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const payload: CreateProductionBatchPayload = {
      title: title.trim(),
      batch_date: batchDate,
      inputs: inputs
        .filter((r) => r.inventory_item_id && Number(r.quantity) > 0)
        .map((r) => {
          const item = itemMap.get(r.inventory_item_id);
          return {
            inventory_item_id: r.inventory_item_id,
            item_name: item?.name,
            quantity: Number(r.quantity),
            unit_name: item?.base_unit || 'kg',
            unit_cost: r.unit_cost !== '' ? Number(r.unit_cost) : Number(item?.cost_price) || 0,
          };
        }),
      outputs: outputs
        .filter((r) => r.inventory_item_id && Number(r.quantity) > 0)
        .map((r) => {
          const item = itemMap.get(r.inventory_item_id);
          return {
            inventory_item_id: r.inventory_item_id,
            item_name: item?.name,
            quantity: Number(r.quantity),
            unit_name: item?.base_unit || 'kg',
          };
        }),
      milling_cost: Number(millingCost) || 0,
      labor_cost: Number(laborCost) || 0,
      fuel_cost: Number(fuelCost) || 0,
      packaging_cost: Number(packagingCost) || 0,
      other_cost: Number(otherCost) || 0,
      record_expense: recordExpense,
      expense_payment_method: expensePaymentMethod,
      notes: notes.trim() || null,
    };

    const ok = await onSubmit(payload);
    if (ok) {
      resetForm();
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Factory className="h-5 w-5 text-emerald-600" />
            Record Production / Processing Batch
          </DialogTitle>
          <DialogDescription>
            Convert raw produce into finished goods, track processing costs, and automatically update inventory quantities and unit costs.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleFormSubmit} className="space-y-6">
          {/* Header fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="batch-title">Batch Title *</Label>
              <Input
                id="batch-title"
                placeholder="e.g. Paddy Rice Milling Run #12"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-date">Batch Date *</Label>
              <Input
                id="batch-date"
                type="date"
                value={batchDate}
                onChange={(e) => setBatchDate(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Raw Inputs */}
          <div className="space-y-3 rounded-lg border p-4 bg-muted/20">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Raw Materials Consumed</h3>
                <p className="text-xs text-muted-foreground">Deducted from stock when batch is saved.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setInputs((prev) => [
                    ...prev,
                    { key: makeRowKey('in'), inventory_item_id: '', quantity: '', unit_cost: '' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Input
              </Button>
            </div>

            <div className="space-y-2.5">
              {inputs.map((row) => {
                const selected = row.inventory_item_id ? itemMap.get(row.inventory_item_id) : undefined;
                return (
                  <div key={row.key} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-5 space-y-1">
                      <Label className="text-xs">Item</Label>
                      <Select
                        value={row.inventory_item_id}
                        onValueChange={(val) => handleSelectInputItem(row.key, val)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select raw material" />
                        </SelectTrigger>
                        <SelectContent>
                          {inputOptions.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name} ({Number(item.stock_quantity || 0)} {item.base_unit || 'u'})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-5 sm:col-span-3 space-y-1">
                      <Label className="text-xs">
                        Qty {selected?.base_unit ? `(${selected.base_unit})` : ''}
                      </Label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={row.quantity}
                        onChange={(e) =>
                          setInputs((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, quantity: e.target.value } : r))
                          )
                        }
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-3 space-y-1">
                      <Label className="text-xs">Unit Cost</Label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={row.unit_cost}
                        onChange={(e) =>
                          setInputs((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, unit_cost: e.target.value } : r))
                          )
                        }
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={inputs.length === 1}
                        onClick={() => setInputs((prev) => prev.filter((r) => r.key !== row.key))}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {preview.stockWarnings.length > 0 && (
              <div className="rounded-md bg-destructive/10 border border-destructive/30 p-3 text-xs text-destructive space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-4 w-4" />
                  Insufficient stock
                </div>
                {preview.stockWarnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            )}
          </div>

          {/* Finished Outputs */}
          <div className="space-y-3 rounded-lg border p-4 bg-muted/20">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Finished Goods Produced</h3>
                <p className="text-xs text-muted-foreground">Added to stock with proportional allocated unit cost.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setOutputs((prev) => [
                    ...prev,
                    { key: makeRowKey('out'), inventory_item_id: '', quantity: '' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Output
              </Button>
            </div>

            <div className="space-y-2.5">
              {outputs.map((row) => {
                const selected = row.inventory_item_id ? itemMap.get(row.inventory_item_id) : undefined;
                return (
                  <div key={row.key} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-7 space-y-1">
                      <Label className="text-xs">Finished Item</Label>
                      <Select
                        value={row.inventory_item_id}
                        onValueChange={(val) =>
                          setOutputs((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, inventory_item_id: val } : r))
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select finished product" />
                        </SelectTrigger>
                        <SelectContent>
                          {outputOptions.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name} ({Number(item.stock_quantity || 0)} {item.base_unit || 'u'})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-10 sm:col-span-4 space-y-1">
                      <Label className="text-xs">
                        Output Qty {selected?.base_unit ? `(${selected.base_unit})` : ''}
                      </Label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0"
                        value={row.quantity}
                        onChange={(e) =>
                          setOutputs((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, quantity: e.target.value } : r))
                          )
                        }
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={outputs.length === 1}
                        onClick={() => setOutputs((prev) => prev.filter((r) => r.key !== row.key))}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Processing Costs */}
          <div className="space-y-3 rounded-lg border p-4">
            <h3 className="text-sm font-semibold">Processing Cost Breakdown (optional)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Milling</Label>
                <Input type="number" step="any" min="0" placeholder="0" value={millingCost} onChange={(e) => setMillingCost(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Labor</Label>
                <Input type="number" step="any" min="0" placeholder="0" value={laborCost} onChange={(e) => setLaborCost(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fuel / Power</Label>
                <Input type="number" step="any" min="0" placeholder="0" value={fuelCost} onChange={(e) => setFuelCost(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Packaging</Label>
                <Input type="number" step="any" min="0" placeholder="0" value={packagingCost} onChange={(e) => setPackagingCost(e.target.value)} />
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <Label className="text-xs">Other</Label>
                <Input type="number" step="any" min="0" placeholder="0" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} />
              </div>
            </div>

            {preview.processingCost > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Checkbox
                    checked={recordExpense}
                    onCheckedChange={(checked) => setRecordExpense(checked === true)}
                  />
                  <span>
                    Also record processing cost ({formatMoney(preview.processingCost, currency)}) once in Expenses
                  </span>
                </label>
                {recordExpense && (
                  <Select value={expensePaymentMethod} onValueChange={setExpensePaymentMethod}>
                    <SelectTrigger className="w-full sm:w-40 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="mobile_money">Mobile Money</SelectItem>
                      <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
          </div>

          {/* Live Cost & Yield Summary */}
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>Batch Summary</span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                <Badge variant="outline" className="bg-background">
                  Yield: {preview.yieldPct.toFixed(1)}%
                </Badge>
              </div>
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                Total Cost: {formatMoney(preview.totalBatchCost, currency)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-muted-foreground">Raw Inputs Cost</p>
                <p className="font-semibold">{formatMoney(preview.rawInputCost, currency)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Processing Cost</p>
                <p className="font-semibold">{formatMoney(preview.processingCost, currency)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Total Input Qty</p>
                <p className="font-semibold">{preview.totalInputQty.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Total Output Qty</p>
                <p className="font-semibold">{preview.totalOutputQty.toLocaleString()}</p>
              </div>
            </div>

            {preview.outputEstimates.length > 0 && (
              <div className="pt-2 border-t border-emerald-500/20 space-y-1">
                <p className="text-xs text-muted-foreground font-medium">Estimated Finished Unit Costs</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {preview.outputEstimates.map((est) => (
                    <div key={est.key} className="flex items-center justify-between rounded bg-background/80 px-2.5 py-1.5 border">
                      <span className="truncate font-medium">
                        {est.name} ({est.qty} {est.unit})
                      </span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap ml-2">
                        {formatMoney(est.unitCost, currency)} / {est.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-notes">Notes (optional)</Label>
            <Textarea
              id="batch-notes"
              placeholder="Moisture conditions, operator notes, waste remarks..."
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? 'Saving Batch...' : 'Complete Batch'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
