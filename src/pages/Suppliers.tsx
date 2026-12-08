import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Search,
  Truck,
  Phone,
  MapPin,
  Package,
  Edit,
  Trash2,
  Eye,
  DollarSign,
  Sprout,
  Wheat,
} from "lucide-react";
import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSuppliers, Supplier } from "@/hooks/useSuppliers";
import { useLanguage } from "@/contexts/LanguageContext";
import { AddSupplierModal } from "@/components/AddSupplierModal";
import { EditSupplierModal } from "@/components/EditSupplierModal";
import { ViewSupplierModal } from "@/components/ViewSupplierModal";
import { RecordSupplierPaymentModal } from "@/components/RecordSupplierPaymentModal";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatDistanceToNow } from "date-fns";
import { formatCategory, SUPPLIER_CATEGORIES } from "@/lib/formatCategory";
import { isAgriBusiness } from "@/lib/businessArchetypes";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { useUserProfile } from "@/hooks/useUserProfile";

const ITEMS_PER_PAGE = 10;

export default function Suppliers() {
  const { t, locale } = useLanguage();
  const navigate = useNavigate();
  const { business, loading: businessLoading } = useUserProfile();
  const businessId = business?.id;
  const isAgri = isAgriBusiness(business?.business_type, business?.agri_activities);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "farmer" | "general">("all");
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);

  const { suppliers, loading, deleteSupplier, refetch } = useSuppliers(businessId);

  const hasFarmers = useMemo(
    () => isAgri || suppliers.some((s) => s.supplier_type === "farmer"),
    [isAgri, suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const query = searchQuery.toLowerCase();
    return suppliers.filter((supplier) => {
      const cropsText = (supplier.crops_or_products || []).join(" ").toLowerCase();
      const matchesSearch =
        !query ||
        supplier.name.toLowerCase().includes(query) ||
        supplier.location?.toLowerCase().includes(query) ||
        supplier.farm_location?.toLowerCase().includes(query) ||
        supplier.phone?.toLowerCase().includes(query) ||
        supplier.product_category?.toLowerCase().includes(query) ||
        cropsText.includes(query);

      const matchesType =
        typeFilter === "all" ||
        (typeFilter === "farmer" && supplier.supplier_type === "farmer") ||
        (typeFilter === "general" && supplier.supplier_type !== "farmer");

      const matchesFilter =
        filter === "all" ||
        (filter === "active" && supplier.current_balance > 0) ||
        (filter === "zero_balance" && supplier.current_balance === 0);

      const matchesCategory = categoryFilter === "all" || supplier.product_category === categoryFilter;

      return matchesSearch && matchesType && matchesFilter && matchesCategory;
    });
  }, [suppliers, searchQuery, typeFilter, filter, categoryFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredSuppliers.length / ITEMS_PER_PAGE);

  const paginatedSuppliers = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredSuppliers.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredSuppliers, currentPage]);

  const getPageNumbers = () => {
    const pages: (number | "ellipsis")[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 2) pages.push("ellipsis");
      if (currentPage !== 1 && currentPage !== totalPages) {
        pages.push(currentPage);
      }
      if (currentPage < totalPages - 1) pages.push("ellipsis");
      pages.push(totalPages);
    }
    return pages;
  };

  const handleFilterChange = (newFilter: string) => {
    setFilter(newFilter);
    setCurrentPage(1);
  };

  const handleTypeFilterChange = (next: "all" | "farmer" | "general") => {
    setTypeFilter(next);
    setCurrentPage(1);
  };

  const handleCategoryChange = (newCategory: string) => {
    setCategoryFilter(newCategory);
    setCurrentPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleDeleteSupplier = (supplier: Supplier) => {
    setSupplierToDelete(supplier);
  };

  const handleBuyProduce = (supplier: Supplier) => {
    navigate(`/produce-purchases?farmerId=${encodeURIComponent(supplier.id)}`);
  };

  const totalSuppliers = suppliers.length;
  const farmerCount = suppliers.filter((s) => s.supplier_type === "farmer").length;
  const activeSuppliers = suppliers.filter((s) => s.current_balance > 0).length;
  const totalBalance = suppliers.reduce((sum, s) => sum + s.current_balance, 0);

  if (loading || businessLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        <p className="text-muted-foreground text-sm">{t("suppliers.loading")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            {isAgri ? "Farmers & Suppliers" : t("suppliers.title")}
          </h1>
          <p className="text-muted-foreground">
            {isAgri
              ? "Manage farmer profiles, crops supplied, advances, and vendor balances"
              : t("suppliers.description")}
          </p>
        </div>
        <AddSupplierModal />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {isAgri ? "Total Farmers & Suppliers" : t("suppliers.totalSuppliers")}
            </CardTitle>
            {isAgri ? (
              <Sprout className="h-4 w-4 text-primary" />
            ) : (
              <Truck className="h-4 w-4 text-muted-foreground" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{totalSuppliers}</div>
            <p className="text-xs text-muted-foreground">
              {isAgri
                ? `${farmerCount} farmers · ${totalSuppliers - farmerCount} general`
                : `${activeSuppliers} ${t("suppliers.withOutstandingBalance")}`}
            </p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("suppliers.outstandingBalance")}</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">Le {totalBalance.toLocaleString(locale)}</div>
            <p className="text-xs text-muted-foreground">{t("suppliers.totalOwed")}</p>
          </CardContent>
        </Card>

        <Card className="professional-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("suppliers.activeSuppliers")}</CardTitle>
            <Phone className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{activeSuppliers}</div>
            <p className="text-xs text-muted-foreground">{t("suppliers.withCurrentBalance")}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-3">
          {hasFarmers && (
            <div className="inline-flex rounded-lg border bg-muted/40 p-1 w-fit">
              <Button
                type="button"
                variant={typeFilter === "all" ? "default" : "ghost"}
                size="sm"
                onClick={() => handleTypeFilterChange("all")}
                className="h-7 px-3 text-xs"
              >
                All ({suppliers.length})
              </Button>
              <Button
                type="button"
                variant={typeFilter === "farmer" ? "default" : "ghost"}
                size="sm"
                onClick={() => handleTypeFilterChange("farmer")}
                className="h-7 px-3 text-xs"
              >
                Farmers ({farmerCount})
              </Button>
              <Button
                type="button"
                variant={typeFilter === "general" ? "default" : "ghost"}
                size="sm"
                onClick={() => handleTypeFilterChange("general")}
                className="h-7 px-3 text-xs"
              >
                General ({totalSuppliers - farmerCount})
              </Button>
            </div>
          )}

          <div className="flex gap-2 flex-wrap">
            <Button
              variant={filter === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => handleFilterChange("all")}
            >
              {t("suppliers.allSuppliers")}
            </Button>
            <Button
              variant={filter === "active" ? "default" : "outline"}
              size="sm"
              onClick={() => handleFilterChange("active")}
            >
              {t("suppliers.outstandingBalance")}
            </Button>
            <Button
              variant={filter === "zero_balance" ? "default" : "outline"}
              size="sm"
              onClick={() => handleFilterChange("zero_balance")}
            >
              {t("suppliers.zeroBalance")}
            </Button>
          </div>

          <Select value={categoryFilter} onValueChange={handleCategoryChange}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder={t("suppliers.allCategories")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("suppliers.allCategories")}</SelectItem>
              {SUPPLIER_CATEGORIES.map((cat) => (
                <SelectItem key={cat.value} value={cat.value}>
                  {cat.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              placeholder={isAgri ? "Search farmers, crops, communities..." : t("suppliers.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      </div>

      {/* Suppliers Table */}
      <Card className="professional-card">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>{isAgri ? "Farmers & Suppliers Directory" : t("suppliers.suppliersList")}</span>
            <span className="text-sm font-normal text-muted-foreground tabular-nums">
              {filteredSuppliers.length} {t("suppliers.title").toLowerCase()}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {paginatedSuppliers.length === 0 ? (
            <div className="text-center py-8">
              <Truck className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">{t("suppliers.noSuppliersFound")}</h3>
              <p className="text-muted-foreground mb-4">
                {searchQuery || filter !== "all" || categoryFilter !== "all" || typeFilter !== "all"
                  ? t("suppliers.adjustSearchFilters")
                  : t("suppliers.addFirst")}
              </p>
              {!searchQuery && filter === "all" && categoryFilter === "all" && typeFilter === "all" && (
                <AddSupplierModal />
              )}
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {paginatedSuppliers.map((supplier) => {
                  const isFarmer = supplier.supplier_type === "farmer";
                  const locationText = supplier.farm_location || supplier.location;
                  const cropsText = (supplier.crops_or_products || []).join(", ");

                  return (
                    <Card key={supplier.id} className="p-4">
                      <div className="flex justify-between items-start gap-2">
                        <div className="space-y-1 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium">{supplier.name}</span>
                            {isFarmer && (
                              <span className="text-[11px] font-medium text-primary">· Farmer</span>
                            )}
                          </div>
                          {locationText && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span>{locationText}</span>
                            </div>
                          )}
                          {isFarmer && cropsText && (
                            <div className="text-xs text-muted-foreground">{cropsText}</div>
                          )}
                          {supplier.phone && (
                            <div className="flex items-center gap-1 text-xs tabular-nums">
                              <Phone className="h-3 w-3" />
                              {supplier.phone}
                            </div>
                          )}
                          <span className="text-xs text-muted-foreground block">
                            {formatDistanceToNow(new Date(supplier.updated_at), { addSuffix: true })}
                          </span>
                        </div>
                        {supplier.product_category && !isFarmer && (
                          <Badge variant="secondary" className="text-xs mt-1">
                            {formatCategory(supplier.product_category)}
                          </Badge>
                        )}
                      </div>
                      <div className="flex justify-between items-center mt-3 pt-3 border-t gap-2">
                        <div className="tabular-nums">
                          <span
                            className={`text-sm font-medium ${
                              supplier.current_balance > 0 ? "text-orange-600" : "text-muted-foreground"
                            }`}
                          >
                            Le {supplier.current_balance.toLocaleString(locale)}
                          </span>
                          {(supplier.advance_balance || 0) > 0 && (
                            <div className="text-[11px] text-muted-foreground">
                              Adv: Le {(supplier.advance_balance || 0).toLocaleString(locale)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {(isAgri || isFarmer) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleBuyProduce(supplier)}
                              className="h-8 px-2 text-xs"
                              title="Buy Produce"
                            >
                              <Wheat className="h-3.5 w-3.5 mr-1" />
                              Buy
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedSupplier(supplier);
                              setPaymentModalOpen(true);
                            }}
                            className="h-8 w-8 p-0"
                            title="Record Payment"
                          >
                            <DollarSign className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedSupplier(supplier);
                              setViewModalOpen(true);
                            }}
                            className="h-8 w-8 p-0"
                          >
                            <Eye className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedSupplier(supplier);
                              setEditModalOpen(true);
                            }}
                            className="h-8 w-8 p-0"
                          >
                            <Edit className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteSupplier(supplier)}
                            className="h-8 w-8 p-0"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[180px]">
                        {isAgri ? "Farmer / Supplier" : t("suppliers.supplier")}
                      </TableHead>
                      <TableHead className="min-w-[120px]">{t("common.contact")}</TableHead>
                      <TableHead className="min-w-[140px]">
                        {isAgri ? "Crops / Category" : t("common.category")}
                      </TableHead>
                      <TableHead className="min-w-[120px]">{t("customers.balance")}</TableHead>
                      <TableHead className="min-w-[120px]">{t("suppliers.lastUpdated")}</TableHead>
                      <TableHead className="text-right min-w-[180px]">{t("common.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedSuppliers.map((supplier) => {
                      const isFarmer = supplier.supplier_type === "farmer";
                      const locationText = supplier.farm_location || supplier.location;
                      const cropsText = (supplier.crops_or_products || []).join(", ");

                      return (
                        <TableRow key={supplier.id}>
                          <TableCell>
                            <div>
                              <div className="font-medium flex items-center gap-1.5">
                                <span>{supplier.name}</span>
                                {isFarmer && (
                                  <span className="text-xs font-normal text-primary">· Farmer</span>
                                )}
                              </div>
                              {locationText && (
                                <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  <span>{locationText}</span>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {supplier.phone && (
                              <div className="flex items-center gap-1 text-sm">
                                <Phone className="h-3 w-3" />
                                {supplier.phone}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {isFarmer && cropsText ? (
                              <span className="text-sm text-foreground">{cropsText}</span>
                            ) : (
                              supplier.product_category && (
                                <Badge variant="secondary" className="text-xs">
                                  {formatCategory(supplier.product_category)}
                                </Badge>
                              )
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            <span
                              className={`text-sm font-medium ${
                                supplier.current_balance > 0 ? "text-orange-600" : "text-muted-foreground"
                              }`}
                            >
                              Le {supplier.current_balance.toLocaleString(locale)}
                            </span>
                            {(supplier.advance_balance || 0) > 0 && (
                              <div className="text-xs text-muted-foreground">
                                Adv: Le {(supplier.advance_balance || 0).toLocaleString(locale)}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {formatDistanceToNow(new Date(supplier.updated_at), { addSuffix: true })}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {(isAgri || isFarmer) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleBuyProduce(supplier)}
                                  className="h-8 px-2.5 text-xs whitespace-nowrap"
                                  title="Buy Produce from Farmer"
                                >
                                  <Wheat className="h-3.5 w-3.5 mr-1" />
                                  Buy Produce
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedSupplier(supplier);
                                  setPaymentModalOpen(true);
                                }}
                                className="h-8 w-8 p-0"
                                title="Record Payment"
                              >
                                <DollarSign className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedSupplier(supplier);
                                  setViewModalOpen(true);
                                }}
                                className="h-8 w-8 p-0"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedSupplier(supplier);
                                  setEditModalOpen(true);
                                }}
                                className="h-8 w-8 p-0"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteSupplier(supplier)}
                                className="h-8 w-8 p-0"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col lg:flex-row items-center justify-between gap-4 mt-6 pt-4 border-t border-border">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {t("common.showing")} {(currentPage - 1) * ITEMS_PER_PAGE + 1} -{" "}
                    {Math.min(currentPage * ITEMS_PER_PAGE, filteredSuppliers.length)} {t("common.of")}{" "}
                    {filteredSuppliers.length} {t("suppliers.title").toLowerCase()}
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

      {/* Modals */}
      {selectedSupplier && (
        <>
          <EditSupplierModal
            supplier={selectedSupplier}
            open={editModalOpen}
            onOpenChange={setEditModalOpen}
            onClose={() => setSelectedSupplier(null)}
          />
          <ViewSupplierModal
            supplier={selectedSupplier}
            open={viewModalOpen}
            onOpenChange={setViewModalOpen}
            onClose={() => setSelectedSupplier(null)}
            onPaymentRecorded={refetch}
          />
          <RecordSupplierPaymentModal
            supplier={selectedSupplier}
            open={paymentModalOpen}
            onOpenChange={setPaymentModalOpen}
            onPaymentRecorded={refetch}
          />
        </>
      )}

      {/* Delete Supplier Confirmation */}
      <ConfirmDialog
        open={!!supplierToDelete}
        onOpenChange={(open) => !open && setSupplierToDelete(null)}
        title={t("suppliers.deleteSupplier") || "Delete Supplier"}
        description={
          supplierToDelete
            ? `${t("suppliers.confirmDelete") || "Are you sure you want to delete this supplier?"} (${supplierToDelete.name})`
            : undefined
        }
        itemName={supplierToDelete?.name}
        onConfirm={async () => {
          if (supplierToDelete) {
            await deleteSupplier(supplierToDelete.id);
            setSupplierToDelete(null);
          }
        }}
      />
    </div>
  );
}
