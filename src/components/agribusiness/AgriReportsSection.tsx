import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Cell,
} from 'recharts';
import { differenceInDays, endOfDay, format, isAfter, isBefore, startOfDay } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { FileDown, Wheat, Users, Package, Factory, Scale } from 'lucide-react';
import { useProducePurchases } from '@/hooks/useProducePurchases';
import { useFarmerAdvances } from '@/hooks/useFarmerAdvances';
import { useSuppliers } from '@/hooks/useSuppliers';
import { useInventory } from '@/hooks/useInventory';
import { useProductionBatches } from '@/hooks/useProductionBatches';
import { parseLocalDate } from '@/lib/utils';
import {
  addPDFPageFooters,
  createModernPDFDocument,
  renderModernTable,
  type BusinessHeaderInfo,
} from '@/lib/pdfTemplate';
import { toast } from '@/hooks/use-toast';

interface AgriReportsSectionProps {
  businessId?: string;
  dateRange?: DateRange;
  currency?: string | null;
  businessHeader: BusinessHeaderInfo;
}

interface JsPDFWithAutoTable {
  lastAutoTable?: { finalY?: number };
}

const ITEM_TYPE_LABELS: Record<string, string> = {
  raw_produce: 'Raw Produce',
  farm_input: 'Farm Inputs',
  finished_good: 'Finished Goods',
  retail_product: 'Retail Products',
};

const ITEM_TYPE_COLORS: Record<string, string> = {
  raw_produce: '#059669',
  farm_input: '#d97706',
  finished_good: '#2563eb',
  retail_product: '#7c3aed',
};

function formatMoney(amount: number, currency?: string | null): string {
  const code = (currency || 'SLL').toUpperCase();
  const formatted = Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  if (code === 'SLL' || code === 'SLE') return `Le ${formatted}`;
  return `${code} ${formatted}`;
}

export function AgriReportsSection({
  businessId,
  dateRange,
  currency,
  businessHeader,
}: AgriReportsSectionProps) {
  const { purchases, loading: purchasesLoading } = useProducePurchases(businessId);
  const { advances, loading: advancesLoading } = useFarmerAdvances(businessId);
  const { suppliers, loading: suppliersLoading } = useSuppliers(businessId);
  const { inventory, loading: inventoryLoading } = useInventory(businessId);
  const { batches, loading: batchesLoading } = useProductionBatches();

  const [exporting, setExporting] = useState(false);

  const inRange = useMemo(() => {
    const from = dateRange?.from ? startOfDay(dateRange.from) : null;
    const to = dateRange?.to ? endOfDay(dateRange.to) : null;
    return (dateStr?: string | null) => {
      if (!dateStr) return false;
      const d = parseLocalDate(dateStr);
      if (from && isBefore(d, from)) return false;
      if (to && isAfter(d, to)) return false;
      return true;
    };
  }, [dateRange]);

  const filteredPurchases = useMemo(
    () => purchases.filter((p) => inRange(p.purchase_date)),
    [inRange, purchases]
  );

  const filteredBatches = useMemo(
    () => batches.filter((b) => inRange(b.batch_date)),
    [batches, inRange]
  );

  // 1. Purchases by Farmer & Quantities Supplied
  const farmerPurchaseSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        supplierId: string;
        name: string;
        deliveries: number;
        totalBaseQty: number;
        unitCounts: Map<string, number>;
        grossTotal: number;
        netPayable: number;
        paidTotal: number;
        dueTotal: number;
      }
    >();

    const supplierNameMap = new Map(suppliers.map((s) => [s.id, s.name]));

    for (const p of filteredPurchases) {
      const existing = map.get(p.supplier_id) ?? {
        supplierId: p.supplier_id,
        name: p.supplier_name || supplierNameMap.get(p.supplier_id) || 'Unknown Farmer',
        deliveries: 0,
        totalBaseQty: 0,
        unitCounts: new Map<string, number>(),
        grossTotal: 0,
        netPayable: 0,
        paidTotal: 0,
        dueTotal: 0,
      };
      existing.deliveries += 1;
      existing.totalBaseQty += Number(p.base_quantity || 0);
      const uName = p.unit_name || 'unit';
      existing.unitCounts.set(uName, (existing.unitCounts.get(uName) ?? 0) + Number(p.quantity || 0));
      existing.grossTotal += Number(p.gross_amount || 0);
      existing.netPayable += Number(p.net_payable || 0);
      existing.paidTotal += Number(p.amount_paid || 0);
      existing.dueTotal += Number(p.balance_due || 0);
      map.set(p.supplier_id, existing);
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        unitsSummary: Array.from(row.unitCounts.entries())
          .map(([u, q]) => `${q.toLocaleString()} ${u}`)
          .join(', '),
      }))
      .sort((a, b) => b.netPayable - a.netPayable);
  }, [filteredPurchases, suppliers]);

  // 2. Farmer Balances & Advances Aging (uses current open positions)
  const farmerAgingRows = useMemo(() => {
    const today = startOfDay(new Date());
    const owedByFarmer = new Map<string, number>();
    const oldestUnpaidDate = new Map<string, Date>();

    for (const p of purchases) {
      const due = Number(p.balance_due || 0);
      if (due <= 0) continue;
      owedByFarmer.set(p.supplier_id, (owedByFarmer.get(p.supplier_id) ?? 0) + due);
      const d = parseLocalDate(p.purchase_date);
      const prev = oldestUnpaidDate.get(p.supplier_id);
      if (!prev || isBefore(d, prev)) {
        oldestUnpaidDate.set(p.supplier_id, d);
      }
    }

    const advanceByFarmer = new Map<string, number>();
    for (const a of advances) {
      if (a.status === 'voided' || a.status === 'recovered') continue;
      const rem = Number(a.remaining_balance || 0);
      if (rem <= 0) continue;
      advanceByFarmer.set(a.supplier_id, (advanceByFarmer.get(a.supplier_id) ?? 0) + rem);
    }

    const farmerList = suppliers.filter(
      (s) =>
        s.supplier_type === 'farmer' ||
        owedByFarmer.has(s.id) ||
        advanceByFarmer.has(s.id)
    );

    return farmerList
      .map((s) => {
        const owed = owedByFarmer.get(s.id) ?? 0;
        const advance = advanceByFarmer.get(s.id) ?? 0;
        const net = owed - advance;
        const oldest = oldestUnpaidDate.get(s.id);
        const ageDays = oldest ? Math.max(0, differenceInDays(today, oldest)) : 0;
        const bucket = owed <= 0 ? 'Current' : ageDays <= 30 ? '0-30d' : ageDays <= 60 ? '31-60d' : '60+d';
        return {
          supplierId: s.id,
          name: s.name,
          owed,
          advance,
          net,
          ageDays,
          bucket,
        };
      })
      .filter((r) => r.owed > 0 || r.advance > 0)
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  }, [advances, purchases, suppliers]);

  // 3. Stock Valuation by Item Type
  const stockValuation = useMemo(() => {
    const groups = new Map<
      string,
      { type: string; label: string; count: number; qty: number; costValue: number; retailValue: number }
    >();

    for (const item of inventory) {
      const type = item.item_type || 'retail_product';
      const existing = groups.get(type) ?? {
        type,
        label: ITEM_TYPE_LABELS[type] || type,
        count: 0,
        qty: 0,
        costValue: 0,
        retailValue: 0,
      };
      const qty = Math.max(0, Number(item.stock_quantity || 0));
      const cost = Math.max(0, Number(item.cost_price || 0));
      const price = Math.max(0, Number(item.unit_price || 0));
      existing.count += 1;
      existing.qty += qty;
      existing.costValue += qty * cost;
      existing.retailValue += qty * price;
      groups.set(type, existing);
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        potentialMargin: g.retailValue - g.costValue,
        color: ITEM_TYPE_COLORS[g.type] || '#64748b',
      }))
      .sort((a, b) => b.costValue - a.costValue);
  }, [inventory]);

  // 4. Processing Yields, Costs & Margin Snapshot
  const processingStats = useMemo(() => {
    const batchCount = filteredBatches.length;
    const rawCost = filteredBatches.reduce((s, b) => s + Number(b.raw_input_cost || 0), 0);
    const procCost = filteredBatches.reduce((s, b) => s + Number(b.processing_cost || 0), 0);
    const totalCost = filteredBatches.reduce((s, b) => s + Number(b.total_batch_cost || 0), 0);
    const totalInputQty = filteredBatches.reduce((s, b) => s + Number(b.total_input_qty || 0), 0);
    const totalOutputQty = filteredBatches.reduce((s, b) => s + Number(b.total_output_qty || 0), 0);
    const avgYield = batchCount > 0 ? filteredBatches.reduce((s, b) => s + Number(b.yield_pct || 0), 0) / batchCount : 0;

    const invMap = new Map(inventory.map((i) => [i.id, i]));
    const outputMarginMap = new Map<
      string,
      { itemId: string; name: string; qty: number; unit: string; totalAllocCost: number; estRevenue: number }
    >();

    for (const batch of filteredBatches) {
      for (const out of batch.outputs) {
        const inv = invMap.get(out.inventory_item_id);
        const existing = outputMarginMap.get(out.inventory_item_id) ?? {
          itemId: out.inventory_item_id,
          name: out.item_name || inv?.name || 'Finished Good',
          qty: 0,
          unit: out.unit_name || inv?.base_unit || 'unit',
          totalAllocCost: 0,
          estRevenue: 0,
        };
        const qty = Number(out.quantity || 0);
        const sellingPrice = Number(inv?.unit_price || 0);
        existing.qty += qty;
        existing.totalAllocCost += Number(out.allocated_cost || 0);
        existing.estRevenue += qty * sellingPrice;
        outputMarginMap.set(out.inventory_item_id, existing);
      }
    }

    const outputsSummary = Array.from(outputMarginMap.values()).map((row) => ({
      ...row,
      avgUnitCost: row.qty > 0 ? row.totalAllocCost / row.qty : 0,
      estMargin: row.estRevenue - row.totalAllocCost,
    }));

    return {
      batchCount,
      rawCost,
      procCost,
      totalCost,
      totalInputQty,
      totalOutputQty,
      avgYield,
      outputsSummary,
    };
  }, [filteredBatches, inventory]);

  const kpis = useMemo(() => {
    const totalPurchased = farmerPurchaseSummary.reduce((s, r) => s + r.netPayable, 0);
    const totalOwed = farmerAgingRows.reduce((s, r) => s + r.owed, 0);
    const totalAdvances = farmerAgingRows.reduce((s, r) => s + r.advance, 0);
    const totalStockCost = stockValuation.reduce((s, r) => s + r.costValue, 0);
    return { totalPurchased, totalOwed, totalAdvances, totalStockCost };
  }, [farmerAgingRows, farmerPurchaseSummary, stockValuation]);

  const periodLabel = useMemo(() => {
    const from = dateRange?.from ? format(dateRange.from, 'MMM d, yyyy') : 'Start';
    const to = dateRange?.to ? format(dateRange.to, 'MMM d, yyyy') : format(new Date(), 'MMM d, yyyy');
    return `${from} - ${to}`;
  }, [dateRange]);

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const pdfConfig = {
        docType: 'report' as const,
        title: 'AGRIBUSINESS REPORT',
        subtitle: `Harvest, Farmer Balances, Stock Valuation & Processing (${periodLabel})`,
        date: format(new Date(), 'MMM d, yyyy'),
        business: businessHeader,
        summaryCards: [
          { label: 'PRODUCE PURCHASED', value: formatMoney(kpis.totalPurchased, currency) },
          { label: 'FARMER PAYABLES', value: formatMoney(kpis.totalOwed, currency) },
          { label: 'STOCK COST VALUE', value: formatMoney(kpis.totalStockCost, currency) },
          { label: 'AVG YIELD %', value: `${processingStats.avgYield.toFixed(1)}%` },
        ],
      };

      const { doc, startY } = await createModernPDFDocument(pdfConfig);
      let cursorY = startY;

      const getNextY = () => {
        const lastY = (doc as unknown as JsPDFWithAutoTable).lastAutoTable?.finalY;
        return typeof lastY === 'number' ? lastY + 10 : cursorY + 25;
      };

      // Section 1: Purchases by Farmer
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('1. Purchases by Farmer', 14, cursorY);
      renderModernTable(doc, {
        startY: cursorY + 3,
        head: [['Farmer', 'Deliveries', 'Bought Units', 'Base Qty', 'Net Payable', 'Paid', 'Due']],
        body:
          farmerPurchaseSummary.length > 0
            ? farmerPurchaseSummary.map((r) => [
                r.name,
                String(r.deliveries),
                r.unitsSummary || '-',
                r.totalBaseQty.toLocaleString(),
                formatMoney(r.netPayable, currency),
                formatMoney(r.paidTotal, currency),
                formatMoney(r.dueTotal, currency),
              ])
            : [['No produce purchases in selected period', '-', '-', '-', '-', '-', '-']],
      });
      cursorY = getNextY();

      // Section 2: Farmer Balances & Aging
      if (cursorY > 240) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('2. Farmer Balances & Advances Aging', 14, cursorY);
      renderModernTable(doc, {
        startY: cursorY + 3,
        head: [['Farmer', 'Owed Balance', 'Open Advances', 'Net Position', 'Aging Bucket']],
        body:
          farmerAgingRows.length > 0
            ? farmerAgingRows.map((r) => [
                r.name,
                formatMoney(r.owed, currency),
                formatMoney(r.advance, currency),
                formatMoney(r.net, currency),
                r.bucket,
              ])
            : [['No open farmer balances or advances', '-', '-', '-', '-']],
      });
      cursorY = getNextY();

      // Section 3: Stock Valuation
      if (cursorY > 240) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('3. Stock Valuation by Item Type', 14, cursorY);
      renderModernTable(doc, {
        startY: cursorY + 3,
        head: [['Item Type', 'Items', 'Stock Qty', 'Cost Value', 'Retail Value', 'Potential Margin']],
        body:
          stockValuation.length > 0
            ? stockValuation.map((g) => [
                g.label,
                String(g.count),
                g.qty.toLocaleString(),
                formatMoney(g.costValue, currency),
                formatMoney(g.retailValue, currency),
                formatMoney(g.potentialMargin, currency),
              ])
            : [['No inventory items found', '-', '-', '-', '-', '-']],
      });
      cursorY = getNextY();

      // Section 4: Processing Summary
      if (cursorY > 240) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('4. Processing Yields & Finished Unit Costs', 14, cursorY);
      renderModernTable(doc, {
        startY: cursorY + 3,
        head: [['Finished Product', 'Output Qty', 'Allocated Cost', 'Avg Unit Cost', 'Est. Margin']],
        body:
          processingStats.outputsSummary.length > 0
            ? processingStats.outputsSummary.map((o) => [
                o.name,
                `${o.qty.toLocaleString()} ${o.unit}`,
                formatMoney(o.totalAllocCost, currency),
                formatMoney(o.avgUnitCost, currency),
                formatMoney(o.estMargin, currency),
              ])
            : [['No production batches in selected period', '-', '-', '-', '-']],
      });

      addPDFPageFooters(doc, pdfConfig);
      doc.save(`Agribusiness-Report-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
      toast({ title: 'PDF exported', description: 'Agribusiness report downloaded.' });
    } catch (err) {
      toast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Could not export agribusiness PDF.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  const isLoading = purchasesLoading || advancesLoading || suppliersLoading || inventoryLoading || batchesLoading;

  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading agribusiness reports...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Agribusiness Performance</h2>
          <p className="text-xs text-muted-foreground">Period: {periodLabel}</p>
        </div>
        <Button onClick={handleExportPDF} disabled={exporting} size="sm">
          <FileDown className="h-4 w-4 mr-2" />
          {exporting ? 'Generating PDF...' : 'Export Agribusiness PDF'}
        </Button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="professional-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Wheat className="h-4 w-4 text-emerald-600" />
              <span>Produce Purchased</span>
            </div>
            <div className="text-2xl font-bold mt-2">{formatMoney(kpis.totalPurchased, currency)}</div>
            <p className="text-xs text-muted-foreground mt-1">{filteredPurchases.length} deliveries in period</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Users className="h-4 w-4 text-amber-600" />
              <span>Farmer Payables</span>
            </div>
            <div className="text-2xl font-bold mt-2">{formatMoney(kpis.totalOwed, currency)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Advances out: {formatMoney(kpis.totalAdvances, currency)}
            </p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Package className="h-4 w-4 text-blue-600" />
              <span>Stock Valuation (Cost)</span>
            </div>
            <div className="text-2xl font-bold mt-2">{formatMoney(kpis.totalStockCost, currency)}</div>
            <p className="text-xs text-muted-foreground mt-1">{inventory.length} active SKUs</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Scale className="h-4 w-4 text-teal-600" />
              <span>Avg Processing Yield</span>
            </div>
            <div className="text-2xl font-bold mt-2">{processingStats.avgYield.toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground mt-1">{processingStats.batchCount} batches in period</p>
          </CardContent>
        </Card>
      </div>

      {/* 1. Purchases by Farmer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="professional-card lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Purchases by Farmer & Quantities Supplied</CardTitle>
            <CardDescription>Total deliveries, bought units, base quantities, and settlement status.</CardDescription>
          </CardHeader>
          <CardContent>
            {farmerPurchaseSummary.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No produce purchases in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Farmer</TableHead>
                      <TableHead className="text-right">Deliveries</TableHead>
                      <TableHead>Units Supplied</TableHead>
                      <TableHead className="text-right">Base Qty</TableHead>
                      <TableHead className="text-right">Net Payable</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {farmerPurchaseSummary.map((row) => (
                      <TableRow key={row.supplierId}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell className="text-right">{row.deliveries}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{row.unitsSummary || '-'}</TableCell>
                        <TableCell className="text-right">{row.totalBaseQty.toLocaleString()}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{formatMoney(row.netPayable, currency)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                          {formatMoney(row.paidTotal, currency)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap text-amber-700 dark:text-amber-400">
                          {formatMoney(row.dueTotal, currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader>
            <CardTitle className="text-base">Top Farmers by Spend</CardTitle>
            <CardDescription>Net payable in selected period.</CardDescription>
          </CardHeader>
          <CardContent>
            {farmerPurchaseSummary.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No data to chart.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={farmerPurchaseSummary.slice(0, 6)}
                    layout="vertical"
                    margin={{ left: 8, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value: number) => formatMoney(value, currency)} />
                    <Bar dataKey="netPayable" fill="#059669" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 2. Farmer Balances & Advances Aging */}
      <Card className="professional-card">
        <CardHeader>
          <CardTitle className="text-base">Farmer Balances & Advances Aging</CardTitle>
          <CardDescription>Open payables, unrecovered advances, net position, and oldest unpaid delivery age.</CardDescription>
        </CardHeader>
        <CardContent>
          {farmerAgingRows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">All farmer accounts and advances are settled.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Farmer</TableHead>
                    <TableHead className="text-right">Owed Balance</TableHead>
                    <TableHead className="text-right">Open Advances</TableHead>
                    <TableHead className="text-right">Net Position</TableHead>
                    <TableHead className="text-right">Oldest Unpaid</TableHead>
                    <TableHead className="text-right">Bucket</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {farmerAgingRows.map((row) => (
                    <TableRow key={row.supplierId}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">{formatMoney(row.owed, currency)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-blue-700 dark:text-blue-400">
                        {formatMoney(row.advance, currency)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap font-semibold">
                        {formatMoney(row.net, currency)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {row.owed > 0 ? `${row.ageDays}d` : '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={
                            row.bucket === '60+d'
                              ? 'destructive'
                              : row.bucket === '31-60d'
                                ? 'secondary'
                                : 'outline'
                          }
                        >
                          {row.bucket}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Stock Valuation by Item Type */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="professional-card lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Stock Valuation by Item Type</CardTitle>
            <CardDescription>Raw produce, farm inputs, finished goods, and retail inventory value.</CardDescription>
          </CardHeader>
          <CardContent>
            {stockValuation.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No inventory items available.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item Type</TableHead>
                      <TableHead className="text-right">Items</TableHead>
                      <TableHead className="text-right">Stock Qty</TableHead>
                      <TableHead className="text-right">Cost Value</TableHead>
                      <TableHead className="text-right">Retail Value</TableHead>
                      <TableHead className="text-right">Potential Margin</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stockValuation.map((g) => (
                      <TableRow key={g.type}>
                        <TableCell className="font-medium flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full inline-block" style={{ backgroundColor: g.color }} />
                          {g.label}
                        </TableCell>
                        <TableCell className="text-right">{g.count}</TableCell>
                        <TableCell className="text-right">{g.qty.toLocaleString()}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{formatMoney(g.costValue, currency)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{formatMoney(g.retailValue, currency)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatMoney(g.potentialMargin, currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader>
            <CardTitle className="text-base">Inventory Cost Split</CardTitle>
            <CardDescription>Stock capital locked by category.</CardDescription>
          </CardHeader>
          <CardContent>
            {stockValuation.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No stock data.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stockValuation}>
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value: number) => formatMoney(value, currency)} />
                    <Bar dataKey="costValue" radius={[4, 4, 0, 0]}>
                      {stockValuation.map((g) => (
                        <Cell key={g.type} fill={g.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 4. Processing Yields, Costs & Margin Snapshot */}
      <Card className="professional-card">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Factory className="h-4 w-4 text-emerald-600" />
            Processing Yields, Costs & Margin Snapshot
          </CardTitle>
          <CardDescription>
            {processingStats.batchCount} batches · Raw cost {formatMoney(processingStats.rawCost, currency)} · Processing cost {formatMoney(processingStats.procCost, currency)} · Total {formatMoney(processingStats.totalCost, currency)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {processingStats.outputsSummary.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              No processing batches recorded in this period.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Finished Product</TableHead>
                    <TableHead className="text-right">Output Qty</TableHead>
                    <TableHead className="text-right">Allocated Cost</TableHead>
                    <TableHead className="text-right">Avg Unit Cost</TableHead>
                    <TableHead className="text-right">Est. Selling Value</TableHead>
                    <TableHead className="text-right">Est. Margin</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {processingStats.outputsSummary.map((o) => (
                    <TableRow key={o.itemId}>
                      <TableCell className="font-medium">{o.name}</TableCell>
                      <TableCell className="text-right">
                        {o.qty.toLocaleString()} {o.unit}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">{formatMoney(o.totalAllocCost, currency)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap font-medium">
                        {formatMoney(o.avgUnitCost, currency)} / {o.unit}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">{formatMoney(o.estRevenue, currency)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(o.estMargin, currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
