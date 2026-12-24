import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Truck,
  Phone,
  MapPin,
  Package,
  MessageSquare,
  Calendar,
  DollarSign,
  MessageCircle,
  Receipt,
  CreditCard,
  Sprout,
  Wheat,
  Wallet,
  Layers,
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Supplier } from "@/hooks/useSuppliers";
import { useProducePurchases, type ProducePurchase } from "@/hooks/useProducePurchases";
import { useFarmerAdvances } from "@/hooks/useFarmerAdvances";
import { RecordSupplierPaymentModal } from "@/components/RecordSupplierPaymentModal";
import { RecordFarmerAdvanceModal } from "@/components/agribusiness/RecordFarmerAdvanceModal";
import { BatchSettleFarmerModal } from "@/components/agribusiness/BatchSettleFarmerModal";
import { formatCategory } from "@/lib/formatCategory";
import { useLanguage } from "@/contexts/LanguageContext";

interface SupplierPayment {
  id: string;
  amount: number;
  payment_date: string;
  payment_method: string | null;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
}

interface LinkedExpense {
  id: string;
  description: string;
  amount: number;
  expense_date: string;
  category: string | null;
  payment_method: string | null;
}

interface ViewSupplierModalProps {
  supplier: Supplier;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClose: () => void;
  onPaymentRecorded?: () => void;
}

export function ViewSupplierModal({
  supplier,
  open,
  onOpenChange,
  onClose: _onClose,
  onPaymentRecorded,
}: ViewSupplierModalProps) {
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [expenses, setExpenses] = useState<LinkedExpense[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [targetPurchase, setTargetPurchase] = useState<ProducePurchase | null>(null);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [batchSettleOpen, setBatchSettleOpen] = useState(false);
  const { t } = useLanguage();

  const isFarmer = supplier.supplier_type === "farmer";

  const { purchases: deliveries, loading: loadingDeliveries, refetch: refetchDeliveries } = useProducePurchases(
    supplier.business_id,
    {
      supplierId: supplier.id,
      enabled: open && Boolean(supplier.business_id),
    }
  );

  const { advances, loading: loadingAdvances, refetch: refetchAdvances } = useFarmerAdvances(
    supplier.business_id,
    {
      supplierId: supplier.id,
      enabled: open && Boolean(supplier.business_id),
    }
  );

  const unpaidDeliveriesCount = deliveries.filter((d) => d.balance_due > 0).length;

  const handleCallSupplier = () => {
    if (supplier.phone) {
      window.open(`tel:${supplier.phone}`);
    }
  };

  const handleWhatsAppSupplier = () => {
    if (supplier.phone) {
      const cleanPhone = supplier.phone.replace(/[^\d]/g, "");
      window.open(`https://wa.me/${cleanPhone}`);
    }
  };

  const fetchPayments = async () => {
    setLoadingPayments(true);
    try {
      const { data, error } = await supabase
        .from("supplier_payments")
        .select("*")
        .eq("supplier_id", supplier.id)
        .order("payment_date", { ascending: false })
        .limit(20);

      if (error) throw error;
      setPayments(data || []);
    } catch (error) {
      console.error("Error fetching payments:", error);
    } finally {
      setLoadingPayments(false);
    }
  };

  const fetchExpenses = async () => {
    setLoadingExpenses(true);
    try {
      const { data, error } = await supabase
        .from("expenses")
        .select("*")
        .eq("supplier_id", supplier.id)
        .order("expense_date", { ascending: false })
        .limit(20);

      if (error) throw error;
      setExpenses(data || []);
    } catch (error) {
      console.error("Error fetching expenses:", error);
    } finally {
      setLoadingExpenses(false);
    }
  };

  useEffect(() => {
    if (open && supplier) {
      fetchPayments();
      fetchExpenses();
    }
  }, [open, supplier?.id]);

  const handlePaymentRecorded = () => {
    fetchPayments();
    refetchDeliveries();
    refetchAdvances();
    onPaymentRecorded?.();
  };

  const handleOpenPurchasePayment = (purchase: ProducePurchase) => {
    setTargetPurchase(purchase);
    setPaymentModalOpen(true);
  };

  const formatPaymentMethod = (method: string | null) => {
    if (!method) return t("payment.cash");
    switch (method) {
      case "cash":
        return t("payment.cash");
      case "bank_transfer":
      case "bank":
        return t("payment.bankTransfer");
      case "mobile_money":
        return t("payment.mobileMoney");
      case "cheque":
        return t("payment.cheque");
      case "credit":
        return t("payment.credit");
      case "produce_purchase":
        return "Produce Purchase";
      default:
        return method;
    }
  };

  const totalSupplied = deliveries.reduce((s, d) => s + (Number(d.gross_amount) || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[740px] max-w-[95vw] max-h-[85vh] flex flex-col p-4 sm:p-6">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="flex items-center gap-2">
              {isFarmer ? <Sprout className="h-5 w-5 text-primary" /> : <Truck className="h-5 w-5" />}
              {isFarmer ? "Farmer Profile" : t("supplier.supplierDetails")}
            </DialogTitle>
            <DialogDescription className="text-left">
              {isFarmer ? "Farmer details, produce deliveries, advances, and payment history." : t("supplier.viewInfo")}
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="details" className="flex-1 flex flex-col overflow-hidden">
            <TabsList className={`grid w-full ${isFarmer || deliveries.length > 0 ? "grid-cols-4" : "grid-cols-3"}`}>
              <TabsTrigger value="details">{t("supplier.details")}</TabsTrigger>
              {(isFarmer || deliveries.length > 0) && (
                <TabsTrigger value="deliveries">Deliveries ({deliveries.length})</TabsTrigger>
              )}
              <TabsTrigger value="payments">
                {isFarmer || advances.length > 0 ? "Payments & Adv." : t("supplier.payments")}
              </TabsTrigger>
              <TabsTrigger value="expenses">{t("expenses.title")}</TabsTrigger>
            </TabsList>

            <div className="overflow-y-auto flex-1 mt-4 pr-1">
              <TabsContent value="details" className="m-0 space-y-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-lg">{supplier.name}</h3>
                    <span className="text-xs font-medium text-muted-foreground">
                      · {isFarmer ? "Farmer / Producer" : "General Supplier"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {supplier.product_category && !isFarmer && (
                      <Badge variant="secondary">{formatCategory(supplier.product_category)}</Badge>
                    )}
                    {isFarmer &&
                      (supplier.crops_or_products || []).map((crop) => (
                        <Badge key={crop} variant="secondary">
                          {crop}
                        </Badge>
                      ))}
                  </div>
                </div>

                {/* Contact & Farm Location Info */}
                <div className="space-y-2.5 text-sm">
                  {supplier.phone && (
                    <div className="flex items-center gap-3">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span className="tabular-nums">{supplier.phone}</span>
                      <div className="flex gap-2 ml-auto">
                        <Button size="sm" variant="outline" onClick={handleCallSupplier}>
                          {t("supplier.call")}
                        </Button>
                        <Button size="sm" variant="outline" onClick={handleWhatsAppSupplier}>
                          WhatsApp
                        </Button>
                      </div>
                    </div>
                  )}

                  {(supplier.farm_location || supplier.location) && (
                    <div className="flex items-center gap-3">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>
                        {[supplier.farm_location, supplier.location]
                          .filter(Boolean)
                          .filter((v, idx, arr) => arr.indexOf(v) === idx)
                          .join(" · ")}
                      </span>
                    </div>
                  )}

                  {supplier.gps_coordinates?.lat !== undefined &&
                    supplier.gps_coordinates?.lng !== undefined && (
                      <div className="text-xs text-muted-foreground pl-7 tabular-nums">
                        GPS: {supplier.gps_coordinates.lat}, {supplier.gps_coordinates.lng}
                      </div>
                    )}

                  {isFarmer && supplier.payout_method && (
                    <div className="text-sm text-muted-foreground pl-7">
                      Preferred Payout:{" "}
                      <span className="text-foreground font-medium">
                        {formatPaymentMethod(supplier.payout_method)}
                      </span>
                      {supplier.payout_method === "mobile_money" &&
                        (supplier.mobile_money_network || supplier.mobile_money_number) && (
                          <span>
                            {" "}
                            · {[supplier.mobile_money_network, supplier.mobile_money_number].filter(Boolean).join(" ")}
                          </span>
                        )}
                      {supplier.payout_method === "bank" &&
                        (supplier.bank_name || supplier.account_number) && (
                          <span>
                            {" "}
                            · {[supplier.bank_name, supplier.account_number, supplier.account_name].filter(Boolean).join(" · ")}
                          </span>
                        )}
                    </div>
                  )}
                </div>

                {/* Clean Summary Balances */}
                <div className="bg-muted/60 p-4 rounded-lg space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-6">
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">{t("supplier.outstandingBalance")}</div>
                        <div
                          className={`text-xl font-bold tabular-nums ${
                            supplier.current_balance > 0 ? "text-orange-600" : "text-foreground"
                          }`}
                        >
                          Le {supplier.current_balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>

                      {(isFarmer || (supplier.advance_balance || 0) > 0) && (
                        <div>
                          <div className="text-xs text-muted-foreground mb-1">Active Advance</div>
                          <div className="text-xl font-bold tabular-nums text-foreground">
                            Le {(supplier.advance_balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(isFarmer || unpaidDeliveriesCount > 0) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setAdvanceModalOpen(true)}
                        >
                          <Wallet className="h-4 w-4 mr-1" />
                          Give Advance
                        </Button>
                      )}
                      {unpaidDeliveriesCount > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setBatchSettleOpen(true)}
                        >
                          <Layers className="h-4 w-4 mr-1" />
                          Batch Settle
                        </Button>
                      )}
                      <Button
                        variant="gradient"
                        size="sm"
                        onClick={() => {
                          setTargetPurchase(null);
                          setPaymentModalOpen(true);
                        }}
                      >
                        <DollarSign className="h-4 w-4 mr-1" />
                        {t("supplier.recordPayment")}
                      </Button>
                    </div>
                  </div>

                  {(totalSupplied > 0 || totalPaid > 0) && (
                    <div className="text-xs text-muted-foreground border-t pt-2 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                      <span>Total Supplied: Le {totalSupplied.toLocaleString()}</span>
                      <span>·</span>
                      <span>Payments Logged: Le {totalPaid.toLocaleString()}</span>
                    </div>
                  )}
                </div>

                {supplier.notes && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <MessageSquare className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium text-sm">{t("invoice.notes")}</span>
                    </div>
                    <p className="text-sm text-muted-foreground bg-muted/50 p-3 rounded-lg">{supplier.notes}</p>
                  </div>
                )}

                <div className="border-t pt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{t("supplier.added")} {formatDistanceToNow(new Date(supplier.created_at), { addSuffix: true })}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5" />
                    <span>{t("supplier.lastUpdated")} {formatDistanceToNow(new Date(supplier.updated_at), { addSuffix: true })}</span>
                  </div>
                </div>
              </TabsContent>

              {(isFarmer || deliveries.length > 0) && (
                <TabsContent value="deliveries" className="m-0">
                  <div className="space-y-4">
                    <h4 className="font-medium flex items-center gap-2 text-sm">
                      <Wheat className="h-4 w-4 text-primary" />
                      Produce Deliveries & Purchases
                    </h4>

                    {loadingDeliveries ? (
                      <div className="flex items-center justify-center py-8">
                        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                      </div>
                    ) : deliveries.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        <Wheat className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p className="text-sm">No produce deliveries recorded for this farmer yet.</p>
                      </div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date / Ref</TableHead>
                            <TableHead>Produce</TableHead>
                            <TableHead className="text-right">Qty / Base</TableHead>
                            <TableHead className="text-right">Payable</TableHead>
                            <TableHead className="text-right">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {deliveries.map((del) => (
                            <TableRow key={del.id}>
                              <TableCell>
                                <div className="text-sm">{format(new Date(del.purchase_date), "MMM d, yyyy")}</div>
                                <div className="text-xs text-muted-foreground tabular-nums">{del.purchase_number}</div>
                              </TableCell>
                              <TableCell>
                                <div className="text-sm font-medium">{del.item_name || "Produce"}</div>
                                {del.grade && <div className="text-xs text-muted-foreground">{del.grade}</div>}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-sm">
                                <div>
                                  {del.quantity} {del.unit_name}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {del.base_quantity} {del.base_unit || "kg"}
                                </div>
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-sm">
                                <div className="font-medium">Le {del.net_payable.toLocaleString()}</div>
                                {del.balance_due > 0 && (
                                  <div className="text-xs text-orange-600">Due: Le {del.balance_due.toLocaleString()}</div>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <Badge
                                    variant={
                                      del.payment_status === "paid"
                                        ? "default"
                                        : del.payment_status === "partial"
                                          ? "secondary"
                                          : "outline"
                                    }
                                    className="capitalize text-xs"
                                  >
                                    {del.payment_status}
                                  </Badge>
                                  {del.balance_due > 0 && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => handleOpenPurchasePayment(del)}
                                    >
                                      Pay
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </div>
                </TabsContent>
              )}

              <TabsContent value="payments" className="m-0 space-y-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-medium flex items-center gap-2">
                      <CreditCard className="h-4 w-4" />
                      {t("supplier.paymentHistory")}
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {unpaidDeliveriesCount > 0 && (
                        <Button variant="outline" size="sm" onClick={() => setBatchSettleOpen(true)}>
                          <Layers className="h-4 w-4 mr-1" />
                          Batch Settle
                        </Button>
                      )}
                      <Button
                        variant="gradient"
                        size="sm"
                        onClick={() => {
                          setTargetPurchase(null);
                          setPaymentModalOpen(true);
                        }}
                      >
                        <DollarSign className="h-4 w-4 mr-1" />
                        {t("supplier.recordPayment")}
                      </Button>
                    </div>
                  </div>

                  {loadingPayments ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                    </div>
                  ) : payments.length === 0 ? (
                    <div className="text-center py-6 text-muted-foreground">
                      <CreditCard className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">{t("supplier.noPayments")}</p>
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("expense.date")}</TableHead>
                          <TableHead>{t("expense.amount")}</TableHead>
                          <TableHead>{t("supplier.method")}</TableHead>
                          <TableHead>{t("supplier.reference")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payments.map((payment) => (
                          <TableRow key={payment.id}>
                            <TableCell>{format(new Date(payment.payment_date), "MMM d, yyyy")}</TableCell>
                            <TableCell className="font-medium text-green-600 tabular-nums">
                              Le {payment.amount.toFixed(2)}
                            </TableCell>
                            <TableCell>{formatPaymentMethod(payment.payment_method)}</TableCell>
                            <TableCell className="text-muted-foreground">{payment.reference_number || "-"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>

                {(isFarmer || advances.length > 0) && (
                  <div className="space-y-4 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-medium flex items-center gap-2">
                        <Wallet className="h-4 w-4 text-primary" />
                        Farmer Advances ({advances.length})
                      </h4>
                      <Button variant="outline" size="sm" onClick={() => setAdvanceModalOpen(true)}>
                        <Wallet className="h-4 w-4 mr-1" />
                        Give Advance
                      </Button>
                    </div>

                    {loadingAdvances ? (
                      <div className="flex items-center justify-center py-6">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary"></div>
                      </div>
                    ) : advances.length === 0 ? (
                      <div className="text-center py-6 text-muted-foreground text-sm">
                        No advances issued to this farmer yet.
                      </div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date / Ref</TableHead>
                            <TableHead>Purpose</TableHead>
                            <TableHead className="text-right">Issued / Left</TableHead>
                            <TableHead className="text-right">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {advances.map((adv) => (
                            <TableRow key={adv.id}>
                              <TableCell>
                                <div className="text-sm">{format(new Date(adv.advance_date), "MMM d, yyyy")}</div>
                                <div className="text-xs text-muted-foreground tabular-nums">{adv.advance_number}</div>
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {adv.purpose || formatPaymentMethod(adv.disbursement_method)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-sm">
                                <div className="font-medium">Le {adv.amount.toLocaleString()}</div>
                                {adv.remaining_balance > 0 && (
                                  <div className="text-xs text-primary">
                                    Left: Le {adv.remaining_balance.toLocaleString()}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Badge
                                  variant={adv.status === "recovered" ? "secondary" : "outline"}
                                  className="capitalize text-xs"
                                >
                                  {adv.status.replace("_", " ")}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="expenses" className="m-0">
                <div className="space-y-4">
                  <h4 className="font-medium flex items-center gap-2">
                    <Receipt className="h-4 w-4" />
                    {t("supplier.linkedExpenses")}
                  </h4>

                  {loadingExpenses ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                    </div>
                  ) : expenses.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <Receipt className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p>{t("supplier.noExpenses")}</p>
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("expense.date")}</TableHead>
                          <TableHead>{t("expense.description")}</TableHead>
                          <TableHead>{t("expense.amount")}</TableHead>
                          <TableHead>{t("supplier.method")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {expenses.map((expense) => (
                          <TableRow key={expense.id}>
                            <TableCell>{format(new Date(expense.expense_date), "MMM d, yyyy")}</TableCell>
                            <TableCell>{expense.description}</TableCell>
                            <TableCell className="font-medium tabular-nums">Le {expense.amount.toFixed(2)}</TableCell>
                            <TableCell className="text-muted-foreground">{formatPaymentMethod(expense.payment_method)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </TabsContent>
            </div>
          </Tabs>

          <div className="flex gap-3 pt-4 mt-4 border-t flex-shrink-0">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              {t("modal.close")}
            </Button>
            {supplier.phone && (
              <Button onClick={handleWhatsAppSupplier} className="flex-1">
                <MessageCircle className="h-4 w-4 mr-1" />
                {t("supplier.contactSupplier")}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <RecordSupplierPaymentModal
        supplier={supplier}
        targetPurchase={targetPurchase}
        open={paymentModalOpen}
        onOpenChange={(next) => {
          setPaymentModalOpen(next);
          if (!next) setTargetPurchase(null);
        }}
        onPaymentRecorded={handlePaymentRecorded}
      />

      <RecordFarmerAdvanceModal
        supplier={supplier}
        open={advanceModalOpen}
        onOpenChange={setAdvanceModalOpen}
        onAdvanceRecorded={handlePaymentRecorded}
      />

      <BatchSettleFarmerModal
        supplier={supplier}
        open={batchSettleOpen}
        onOpenChange={setBatchSettleOpen}
        onSettled={handlePaymentRecorded}
      />
    </>
  );
}