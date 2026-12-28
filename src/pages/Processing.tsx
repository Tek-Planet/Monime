import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Factory, Plus, Search, Eye, ArrowRight, Scale, Layers, Coins, AlertCircle } from 'lucide-react';
import { useProductionBatches, type ProductionBatch } from '@/hooks/useProductionBatches';
import { useBusinessInfo } from '@/hooks/useBusinessInfo';
import { RecordProductionBatchModal } from '@/components/agribusiness/RecordProductionBatchModal';

function formatMoney(amount: number, currency?: string | null): string {
  const code = (currency || 'SLL').toUpperCase();
  const formatted = Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  if (code === 'SLL' || code === 'SLE') return `Le ${formatted}`;
  return `${code} ${formatted}`;
}

export default function Processing() {
  const { batches, loading, isRecording, migrationPending, recordBatch } = useProductionBatches();
  const { businessInfo } = useBusinessInfo();
  const currency = businessInfo?.currency || 'SLL';

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<ProductionBatch | null>(null);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) => {
      const matchHeader =
        b.batch_number.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q);
      const matchItems =
        b.inputs.some((i) => (i.item_name || '').toLowerCase().includes(q)) ||
        b.outputs.some((o) => (o.item_name || '').toLowerCase().includes(q));
      return matchHeader || matchItems;
    });
  }, [batches, search]);

  const stats = useMemo(() => {
    const totalBatches = batches.length;
    const totalOutputQty = batches.reduce((s, b) => s + Number(b.total_output_qty || 0), 0);
    const totalCost = batches.reduce((s, b) => s + Number(b.total_batch_cost || 0), 0);
    const avgYield =
      totalBatches > 0
        ? batches.reduce((s, b) => s + Number(b.yield_pct || 0), 0) / totalBatches
        : 0;
    return { totalBatches, totalOutputQty, totalCost, avgYield };
  }, [batches]);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Factory className="h-6 w-6 text-emerald-600" />
            Processing & Production
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track raw produce conversion, milling & labor costs, output yields, and finished unit costs.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)} disabled={migrationPending}>
          <Plus className="h-4 w-4 mr-2" />
          New Production Batch
        </Button>
      </div>

      {migrationPending && (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="p-4 flex items-start gap-3 text-sm text-amber-800 dark:text-amber-300">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Database update needed for Production Batches</p>
              <p className="text-xs mt-1">
                Apply the Phase 4 SQL migration (<code>20261228000000_agribusiness_phase4.sql</code>) to enable processing batch tracking.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Batches</CardTitle>
            <Layers className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalBatches}</div>
            <p className="text-xs text-muted-foreground mt-1">Completed processing runs</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Output Qty</CardTitle>
            <Factory className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalOutputQty.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground mt-1">Base units produced</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">Average Yield</CardTitle>
            <Scale className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.avgYield.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground mt-1">Output vs raw input ratio</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Production Cost</CardTitle>
            <Coins className="h-4 w-4 text-teal-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatMoney(stats.totalCost, currency)}</div>
            <p className="text-xs text-muted-foreground mt-1">Raw inputs + processing costs</p>
          </CardContent>
        </Card>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Production Batches</CardTitle>
            <CardDescription>Click a batch to inspect consumed raw inputs, costs, and finished goods.</CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search batch #, title, or item..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading production batches...</div>
          ) : filteredBatches.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Factory className="h-10 w-10 text-muted-foreground/50 mx-auto" />
              <div className="space-y-1">
                <p className="font-medium">No production batches yet</p>
                <p className="text-sm text-muted-foreground">
                  Record your first milling or processing run to track yields and finished unit costs.
                </p>
              </div>
              <Button size="sm" onClick={() => setModalOpen(true)} disabled={migrationPending}>
                <Plus className="h-4 w-4 mr-1" />
                Record First Batch
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Batch</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Conversion</TableHead>
                    <TableHead className="text-right">Yield</TableHead>
                    <TableHead className="text-right">Raw Cost</TableHead>
                    <TableHead className="text-right">Processing</TableHead>
                    <TableHead className="text-right">Total Cost</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBatches.map((batch) => (
                    <TableRow key={batch.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setSelectedBatch(batch)}>
                      <TableCell>
                        <div className="font-medium">{batch.title}</div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span>{batch.batch_number}</span>
                          {batch.is_offline && (
                            <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                              Offline
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{batch.batch_date}</TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{Number(batch.total_input_qty).toLocaleString()} in</span>
                          <ArrowRight className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {Number(batch.total_output_qty).toLocaleString()} out
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="secondary">{Number(batch.yield_pct).toFixed(1)}%</Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap text-sm">
                        {formatMoney(batch.raw_input_cost, currency)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap text-sm">
                        {formatMoney(batch.processing_cost, currency)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap font-semibold text-sm">
                        {formatMoney(batch.total_batch_cost, currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBatch(batch);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Batch Modal */}
      <RecordProductionBatchModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSubmit={recordBatch}
        isSubmitting={isRecording}
      />

      {/* Batch Detail Dialog */}
      <Dialog open={Boolean(selectedBatch)} onOpenChange={(open) => !open && setSelectedBatch(null)}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          {selectedBatch && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedBatch.title}</DialogTitle>
                <DialogDescription>
                  {selectedBatch.batch_number} · {selectedBatch.batch_date} · Yield {Number(selectedBatch.yield_pct).toFixed(1)}%
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                {/* Inputs */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">Raw Materials Consumed</h4>
                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Unit Cost</TableHead>
                          <TableHead className="text-right">Line Cost</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedBatch.inputs.map((inp) => (
                          <TableRow key={inp.id}>
                            <TableCell>{inp.item_name || 'Inventory Item'}</TableCell>
                            <TableCell className="text-right">
                              {Number(inp.quantity).toLocaleString()} {inp.unit_name}
                            </TableCell>
                            <TableCell className="text-right">{formatMoney(inp.unit_cost, currency)}</TableCell>
                            <TableCell className="text-right font-medium">{formatMoney(inp.total_cost, currency)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Outputs */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">Finished Goods Produced</h4>
                  <div className="rounded-md border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Item</TableHead>
                          <TableHead className="text-right">Output Qty</TableHead>
                          <TableHead className="text-right">Allocated Cost</TableHead>
                          <TableHead className="text-right">Unit Cost</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedBatch.outputs.map((out) => (
                          <TableRow key={out.id}>
                            <TableCell>{out.item_name || 'Inventory Item'}</TableCell>
                            <TableCell className="text-right">
                              {Number(out.quantity).toLocaleString()} {out.unit_name}
                            </TableCell>
                            <TableCell className="text-right">{formatMoney(out.allocated_cost, currency)}</TableCell>
                            <TableCell className="text-right font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatMoney(out.unit_cost, currency)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Cost Breakdown */}
                <div className="rounded-lg border p-4 bg-muted/20 space-y-2 text-sm">
                  <h4 className="font-semibold">Cost Breakdown</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>Milling: <span className="font-medium">{formatMoney(selectedBatch.milling_cost, currency)}</span></div>
                    <div>Labor: <span className="font-medium">{formatMoney(selectedBatch.labor_cost, currency)}</span></div>
                    <div>Fuel/Power: <span className="font-medium">{formatMoney(selectedBatch.fuel_cost, currency)}</span></div>
                    <div>Packaging: <span className="font-medium">{formatMoney(selectedBatch.packaging_cost, currency)}</span></div>
                    <div>Other: <span className="font-medium">{formatMoney(selectedBatch.other_cost, currency)}</span></div>
                    <div>Raw Inputs: <span className="font-medium">{formatMoney(selectedBatch.raw_input_cost, currency)}</span></div>
                  </div>
                  <div className="pt-2 border-t flex items-center justify-between font-semibold">
                    <span>Total Batch Cost</span>
                    <span>{formatMoney(selectedBatch.total_batch_cost, currency)}</span>
                  </div>
                  {selectedBatch.expense_id && (
                    <p className="text-xs text-muted-foreground">
                      Processing cost was logged once to Expenses.
                    </p>
                  )}
                </div>

                {selectedBatch.notes && (
                  <div className="text-sm">
                    <span className="font-medium">Notes: </span>
                    <span className="text-muted-foreground">{selectedBatch.notes}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
