import { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Wheat, Search, Eye, DollarSign, Scale, Package, CreditCard, Plus, Wallet, Layers, Send } from "lucide-react";
import { format } from "date-fns";
import { useProducePurchases, type ProducePurchase } from "@/hooks/useProducePurchases";
import { usePurchaseAllocations } from "@/hooks/useProduceSettlements";
import { useSuppliers, type Supplier } from "@/hooks/useSuppliers";
import { useUserProfile } from "@/hooks/useUserProfile";
import { usePageAccess } from "@/hooks/usePageAccess";
import { RecordProducePurchaseModal } from "@/components/agribusiness/RecordProducePurchaseModal";
import { UnitConversionsModal } from "@/components/agribusiness/UnitConversionsModal";
import { RecordFarmerAdvanceModal } from "@/components/agribusiness/RecordFarmerAdvanceModal";
import { BatchSettleFarmerModal } from "@/components/agribusiness/BatchSettleFarmerModal";
import { WalletPayoutModal } from "@/components/agribusiness/WalletPayoutModal";
import { RecordSupplierPaymentModal } from "@/components/RecordSupplierPaymentModal";

const ITEMS_PER_PAGE = 12;

export default function ProducePurchases() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFarmerId = searchParams.get("farmerId") || "";

  const { business, loading: businessLoading } = useUserProfile();
  const businessId = business?.id;
  const currency = business?.currency || "SLL";
  const currencyPrefix = currency === "SLL" ? "Le" : currency;

  const { purchases, loading, refetch } = useProducePurchases(businessId);
  const { suppliers, refetch: refetchSuppliers } = useSuppliers(businessId);
  const { hasPageAccess } = usePageAccess();
  const canUseWallet = hasPageAccess("wallet");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [farmerFilter, setFarmerFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  const [recordOpen, setRecordOpen] = useState(Boolean(initialFarmerId));
  const [preselectedFarmerId, setPreselectedFarmerId] = useState(initialFarmerId);
  const [viewingPurchase, setViewingPurchase] = useState<ProducePurchase | null>(null);
  const [settlingSupplier, setSettlingSupplier] = useState<Supplier | null>(null);
  const [settlingPurchase, setSettlingPurchase] = useState<ProducePurchase | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [walletPayoutPurchase, setWalletPayoutPurchase] = useState<ProducePurchase | null>(null);
  const [walletPayoutOpen, setWalletPayoutOpen] = useState(false);

  const { allocations: receiptAllocations, loading: loadingAllocations } = usePurchaseAllocations(
    businessId,
    {
      purchaseId: viewingPurchase?.id,
      enabled: Boolean(viewingPurchase),
    }
  );

  useEffect(() => {
    const paramFarmerId = searchParams.get("farmerId");
    if (paramFarmerId) {
      setPreselectedFarmerId(paramFarmerId);
      setRecordOpen(true);
      searchParams.delete("farmerId");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchases.filter((p) => {
      if (statusFilter !== "all" && p.payment_status !== statusFilter) return false;
      if (farmerFilter !== "all" && p.supplier_id !== farmerFilter) return false;
      if (q) {
        const haystack = [
          p.purchase_number,
          p.supplier_name || "",
          p.item_name || "",
          p.grade || "",
          p.unit_name,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [purchases, statusFilter, farmerFilter, searchQuery]);

  const totalPages = Math.ceil(filteredPurchases.length / ITEMS_PER_PAGE);
  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPurchases.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredPurchases, currentPage]);

  const getPageNumbers = () => {
    const pages: (number | "ellipsis")[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 2) pages.push("ellipsis");
      if (currentPage !== 1 && currentPage !== totalPages) pages.push(currentPage);
      if (currentPage < totalPages - 1) pages.push("ellipsis");
      pages.push(totalPages);
    }
    return pages;
  };

  // Summary metrics
  const totalGross = purchases.reduce((sum, p) => sum + (Number(p.gross_amount) || 0), 0);
  const totalBaseVolume = purchases.reduce((sum, p) => sum + (Number(p.base_quantity) || 0), 0);
  const totalPaid = purchases.reduce((sum, p) => sum + (Number(p.amount_paid) || 0), 0);
  const totalDue = purchases.reduce((sum, p) => sum + (Number(p.balance_due) || 0), 0);
  const unpaidCount = purchases.filter((p) => p.payment_status !== "paid").length;

  const openSettleForPurchase = (purchase: ProducePurchase) => {
    const matched = suppliers.find((s) => s.id === purchase.supplier_id);
    if (matched) {
      setSettlingSupplier(matched);
      setSettlingPurchase(purchase);
      setPaymentModalOpen(true);
    }
  };

  const getStatusBadgeVariant = (status: ProducePurchase["payment_status"]) => {
    if (status === "paid") return "default" as const;
    if (status === "partial") return "secondary" as const;
    return "outline" as const;
  };

  if (loading || businessLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <p className="text-muted-foreground text-sm">Loading produce purchases...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Produce Purchases</h1>
          <p className="text-muted-foreground">
            Record farmer harvest intake with unit conversions, deductions, and payout tracking
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <UnitConversionsModal />
          <RecordFarmerAdvanceModal
            onAdvanceRecorded={() => {
              refetchSuppliers();
            }}
            trigger={
              <Button variant="outline">
                <Wallet className="h-4 w-4 mr-2" />
                Give Advance
              </Button>
            }
          />
          <BatchSettleFarmerModal
            supplier={
              farmerFilter !== "all"
                ? suppliers.find((s) => s.id === farmerFilter) || null
                : null
            }
            onSettled={() => {
              refetch();
              refetchSuppliers();
            }}
            trigger={
              <Button variant="outline">
                <Layers className="h-4 w-4 mr-2" />
                Batch Settle
              </Button>
            }
          />
          <RecordProducePurchaseModal
            open={recordOpen}
            onOpenChange={(next) => {
              setRecordOpen(next);
              if (!next) setPreselectedFarmerId("");
            }}
            preselectedFarmerId={preselectedFarmerId}
            trigger={
              <Button variant="gradient" onClick={() => setRecordOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Record Purchase
              </Button>
            }
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Purchases</CardTitle>
            <Wheat className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {totalGross.toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {purchases.length} {purchases.length === 1 ? "delivery" : "deliveries"} logged
            </p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Base Volume</CardTitle>
            <Scale className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{totalBaseVolume.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">Converted base stock units</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Paid to Farmers</CardTitle>
            <DollarSign className="h-4 w-4 text-prosperity-green" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {currencyPrefix} {totalPaid.toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">Settled at intake</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unpaid / Partial Due</CardTitle>
            <CreditCard className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold tabular-nums ${totalDue > 0 ? "text-orange-600" : ""}`}>
              {currencyPrefix} {totalDue.toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">{unpaidCount} pending settlement</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="inline-flex rounded-lg border bg-muted/40 p-1 w-fit">
          {(["all", "unpaid", "partial", "paid"] as const).map((status) => (
            <Button
              key={status}
              type="button"
              size="sm"
              variant={statusFilter === status ? "default" : "ghost"}
              onClick={() => {
                setStatusFilter(status);
                setCurrentPage(1);
              }}
              className="h-7 px-3 text-xs capitalize"
            >
              {status}
            </Button>
          ))}
        </div>

        <Select
          value={farmerFilter}
          onValueChange={(value) => {
            setFarmerFilter(value);
            setCurrentPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-[210px]">
            <SelectValue placeholder="All Farmers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Farmers &amp; Suppliers</SelectItem>
            {suppliers.map((sup) => (
              <SelectItem key={sup.id} value={sup.id}>
                {sup.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search ref, farmer, crop, grade..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="pl-9"
          />
        </div>
      </div>

      {/* Ledger Table & Mobile Cards */}
      <Card className="professional-card">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Purchase Ledger</span>
            <span className="text-sm font-normal text-muted-foreground tabular-nums">
              {filteredPurchases.length} records
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {paginatedPurchases.length === 0 ? (
            <div className="text-center py-10">
              <Wheat className="h-12 w-12 mx-auto text-muted-foreground mb-3 opacity-60" />
              <h3 className="text-lg font-medium mb-1">No produce purchases yet</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {searchQuery || statusFilter !== "all" || farmerFilter !== "all"
                  ? "Adjust your filters to see matching records."
                  : "Record your first farmer harvest delivery to automatically update stock and farmer balances."}
              </p>
              {!searchQuery && statusFilter === "all" && farmerFilter === "all" && (
                <Button variant="gradient" onClick={() => setRecordOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Record First Purchase
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {paginatedPurchases.map((p) => (
                  <Card key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium">{p.supplier_name || "Farmer"}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {p.purchase_number} · {format(new Date(p.purchase_date), "MMM d, yyyy")}
                        </div>
                        <div className="text-sm mt-1">
                          {p.item_name || "Produce"}
                          {p.grade ? ` · ${p.grade}` : ""}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {p.quantity} {p.unit_name} ({p.base_quantity} {p.base_unit || "kg"})
                        </div>
                      </div>
                      <Badge variant={getStatusBadgeVariant(p.payment_status)} className="capitalize text-xs">
                        {p.payment_status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between mt-3 pt-3 border-t tabular-nums">
                      <div>
                        <div className="text-sm font-semibold">
                          {currencyPrefix} {p.net_payable.toLocaleString()}
                        </div>
                        {p.balance_due > 0 && (
                          <div className="text-xs text-orange-600">
                            Due: {currencyPrefix} {p.balance_due.toLocaleString()}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {p.balance_due > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openSettleForPurchase(p)}
                            className="h-8 px-2 text-xs"
                          >
                            <DollarSign className="h-3.5 w-3.5 mr-1" />
                            Pay
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setViewingPurchase(p)}
                          className="h-8 w-8 p-0"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date / Ref</TableHead>
                      <TableHead>Farmer</TableHead>
                      <TableHead>Produce</TableHead>
                      <TableHead className="text-right">Quantity / Base</TableHead>
                      <TableHead className="text-right">Gross / Net</TableHead>
                      <TableHead className="text-right">Paid / Due</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedPurchases.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="text-sm">{format(new Date(p.purchase_date), "MMM d, yyyy")}</div>
                          <div className="text-xs text-muted-foreground tabular-nums">{p.purchase_number}</div>
                        </TableCell>
                        <TableCell className="font-medium">{p.supplier_name || "Farmer"}</TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{p.item_name || "Produce"}</div>
                          {(p.grade || p.deduction_pct > 0) && (
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {[p.grade, p.deduction_pct > 0 ? `-${p.deduction_pct}% ded.` : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="text-sm">
                            {p.quantity} {p.unit_name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {p.base_quantity} {p.base_unit || "kg"}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="text-sm font-medium">
                            {currencyPrefix} {p.net_payable.toLocaleString()}
                          </div>
                          {p.advance_deducted > 0 && (
                            <div className="text-xs text-muted-foreground">
                              Adv: -{currencyPrefix} {p.advance_deducted.toLocaleString()}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="text-sm text-prosperity-green">
                            {currencyPrefix} {p.amount_paid.toLocaleString()}
                          </div>
                          {p.balance_due > 0 && (
                            <div className="text-xs text-orange-600">
                              Due: {currencyPrefix} {p.balance_due.toLocaleString()}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getStatusBadgeVariant(p.payment_status)} className="capitalize text-xs">
                            {p.payment_status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {p.balance_due > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openSettleForPurchase(p)}
                                className="h-8 px-2 text-xs"
                              >
                                Pay
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setViewingPurchase(p)}
                              className="h-8 w-8 p-0"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col lg:flex-row items-center justify-between gap-4 mt-6 pt-4 border-t border-border">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} -{" "}
                    {Math.min(currentPage * ITEMS_PER_PAGE, filteredPurchases.length)} of{" "}
                    {filteredPurchases.length} records
                  </p>
                  <Pagination>
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        />
                      </PaginationItem>
                      <div className="hidden md:flex">
                        {getPageNumbers().map((page, index) =>
                          page === "ellipsis" ? (
                            <PaginationItem key={`ellipsis-${index}`}>
                              <PaginationEllipsis />
                            </PaginationItem>
                          ) : (
                            <PaginationItem key={page}>
                              <PaginationLink
                                onClick={() => setCurrentPage(page)}
                                isActive={currentPage === page}
                                className="cursor-pointer"
                              >
                                {page}
                              </PaginationLink>
                            </PaginationItem>
                          )
                        )}
                      </div>
                      <PaginationItem className="md:hidden">
                        {currentPage} of {totalPages}
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationNext
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* View Receipt Dialog */}
      <Dialog open={!!viewingPurchase} onOpenChange={(open) => !open && setViewingPurchase(null)}>
        <DialogContent className="sm:max-w-[520px] max-w-[92vw]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              Purchase Receipt · {viewingPurchase?.purchase_number}
            </DialogTitle>
            <DialogDescription>
              {viewingPurchase ? format(new Date(viewingPurchase.purchase_date), "PPPP") : ""}
            </DialogDescription>
          </DialogHeader>
          {viewingPurchase && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 bg-muted/50 rounded-lg p-3.5">
                <div>
                  <div className="text-xs text-muted-foreground">Farmer</div>
                  <div className="font-medium">{viewingPurchase.supplier_name || "Farmer"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Produce</div>
                  <div className="font-medium">
                    {viewingPurchase.item_name || "Produce"}
                    {viewingPurchase.grade ? ` · ${viewingPurchase.grade}` : ""}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Measured Quantity</div>
                  <div className="font-medium tabular-nums">
                    {viewingPurchase.quantity} {viewingPurchase.unit_name} (×{viewingPurchase.conversion_factor})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Stock Added</div>
                  <div className="font-medium tabular-nums">
                    {viewingPurchase.base_quantity} {viewingPurchase.base_unit || "kg"}
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t pt-3 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Unit Price</span>
                  <span>
                    {currencyPrefix} {viewingPurchase.unit_price.toLocaleString()} / {viewingPurchase.unit_name}
                  </span>
                </div>
                {viewingPurchase.deduction_pct > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Quality / Moisture Deduction</span>
                    <span>-{viewingPurchase.deduction_pct}%</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gross Amount</span>
                  <span>
                    {currencyPrefix} {viewingPurchase.gross_amount.toLocaleString()}
                  </span>
                </div>
                {viewingPurchase.advance_deducted > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Advance Deducted</span>
                    <span>
                      -{currencyPrefix} {viewingPurchase.advance_deducted.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-semibold border-t pt-2">
                  <span>Net Payable</span>
                  <span>
                    {currencyPrefix} {viewingPurchase.net_payable.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-prosperity-green">
                  <span>Amount Paid</span>
                  <span>
                    {currencyPrefix} {viewingPurchase.amount_paid.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-orange-600">
                  <span>Balance Due</span>
                  <span>
                    {currencyPrefix} {viewingPurchase.balance_due.toLocaleString()}
                  </span>
                </div>
              </div>

              {viewingPurchase.notes && (
                <div className="bg-muted/40 rounded-lg p-3 text-xs text-muted-foreground">
                  {viewingPurchase.notes}
                </div>
              )}

              {/* Payment & Advance Allocations Audit Trail */}
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-medium text-muted-foreground">
                  Payment &amp; Advance Allocations
                </div>
                {loadingAllocations ? (
                  <div className="text-xs text-muted-foreground py-1">Loading allocations...</div>
                ) : receiptAllocations.length === 0 ? (
                  <div className="text-xs text-muted-foreground py-1">
                    No individual settlement allocations recorded yet.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                    {receiptAllocations.map((alloc) => (
                      <div
                        key={alloc.id}
                        className="flex items-center justify-between text-xs bg-muted/40 rounded px-2.5 py-1.5 tabular-nums"
                      >
                        <div>
                          <div className="font-medium capitalize">
                            {alloc.allocation_type === "advance_deduction"
                              ? `Advance${alloc.advance_number ? ` · ${alloc.advance_number}` : ""}`
                              : `Payment${alloc.payment_method ? ` · ${alloc.payment_method.replace("_", " ")}` : ""}`}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {format(new Date(alloc.payment_date || alloc.created_at), "MMM d, yyyy")}
                            {alloc.reference_number ? ` · ${alloc.reference_number}` : ""}
                          </div>
                        </div>
                        <span className="font-semibold text-prosperity-green">
                          -{currencyPrefix} {alloc.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="outline" className="flex-1" onClick={() => setViewingPurchase(null)}>
                  Close
                </Button>
                {viewingPurchase.balance_due > 0 && canUseWallet && (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      const target = viewingPurchase;
                      setViewingPurchase(null);
                      setWalletPayoutPurchase(target);
                      setWalletPayoutOpen(true);
                    }}
                  >
                    <Send className="h-4 w-4 mr-1" />
                    Pay via Wallet
                  </Button>
                )}
                {viewingPurchase.balance_due > 0 && (
                  <Button
                    variant="gradient"
                    className="flex-1"
                    onClick={() => {
                      const target = viewingPurchase;
                      setViewingPurchase(null);
                      openSettleForPurchase(target);
                    }}
                  >
                    <DollarSign className="h-4 w-4 mr-1" />
                    Record Payment
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Settle Single Delivery / Farmer Balance Modal */}
      {settlingSupplier && (
        <RecordSupplierPaymentModal
          supplier={settlingSupplier}
          targetPurchase={settlingPurchase}
          open={paymentModalOpen}
          onOpenChange={(open) => {
            setPaymentModalOpen(open);
            if (!open) {
              setSettlingSupplier(null);
              setSettlingPurchase(null);
            }
          }}
          onPaymentRecorded={() => {
            refetch();
            refetchSuppliers();
          }}
        />
      )}

      {/* Direct Wallet Payout Modal */}
      {canUseWallet && walletPayoutPurchase && (
        <WalletPayoutModal
          open={walletPayoutOpen}
          onOpenChange={(next) => {
            setWalletPayoutOpen(next);
            if (!next) setWalletPayoutPurchase(null);
          }}
          targetPurchase={walletPayoutPurchase}
          onSubmitted={() => {
            refetch();
            refetchSuppliers();
          }}
        />
      )}
    </div>
  );
}
