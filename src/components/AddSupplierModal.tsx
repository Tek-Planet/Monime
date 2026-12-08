import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Plus, Save, Truck, Sprout, MapPin, X } from "lucide-react";
import { useState, useEffect } from "react";
import { useSuppliers, type Supplier, type SupplierType, type PayoutMethod } from "@/hooks/useSuppliers";
import { useLanguage } from "@/contexts/LanguageContext";
import { useBranchContext } from "@/contexts/BranchContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import { isAgriBusiness } from "@/lib/businessArchetypes";
import { OfflineFormBanner } from "@/components/OfflineFormBanner";

const COMMON_CROPS = [
  "Cocoa",
  "Coffee",
  "Rice",
  "Cassava",
  "Maize",
  "Palm Oil",
  "Groundnuts",
  "Vegetables",
];

interface AddSupplierModalProps {
  defaultSupplierType?: SupplierType;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSupplierCreated?: (supplier: Supplier) => void;
  trigger?: React.ReactNode;
}

export function AddSupplierModal({
  defaultSupplierType,
  open: controlledOpen,
  onOpenChange,
  onSupplierCreated,
  trigger,
}: AddSupplierModalProps = {}) {
  const { t } = useLanguage();
  const { selectedBranchId } = useBranchContext();
  const { isOnline } = useOffline();
  const { business } = useUserProfile();
  const isAgri = isAgriBusiness(business?.business_type, business?.agri_activities);

  const resolvedDefaultType: SupplierType = defaultSupplierType || (isAgri ? "farmer" : "general");

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    if (controlledOpen === undefined) setInternalOpen(next);
  };

  const [loading, setLoading] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [cropInput, setCropInput] = useState("");
  const [supplierData, setSupplierData] = useState({
    name: "",
    phone: "",
    location: "",
    product_category: "",
    notes: "",
    supplier_type: resolvedDefaultType,
    farm_location: "",
    lat: "",
    lng: "",
    crops_or_products: [] as string[],
    payout_method: "cash" as PayoutMethod,
    mobile_money_number: "",
    mobile_money_network: "Orange Money",
    bank_name: "",
    account_number: "",
    account_name: "",
  });

  useEffect(() => {
    if (!open) {
      setSupplierData((prev) => ({
        ...prev,
        supplier_type: defaultSupplierType || (isAgri ? "farmer" : "general"),
      }));
    }
  }, [open, defaultSupplierType, isAgri]);

  const { createSupplier } = useSuppliers(business?.id);

  const toggleCrop = (crop: string) => {
    setSupplierData((prev) => {
      const exists = prev.crops_or_products.some((c) => c.toLowerCase() === crop.toLowerCase());
      return {
        ...prev,
        crops_or_products: exists
          ? prev.crops_or_products.filter((c) => c.toLowerCase() !== crop.toLowerCase())
          : [...prev.crops_or_products, crop],
      };
    });
  };

  const handleAddCustomCrop = () => {
    const trimmed = cropInput.trim();
    if (!trimmed) return;
    if (!supplierData.crops_or_products.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setSupplierData((prev) => ({
        ...prev,
        crops_or_products: [...prev.crops_or_products, trimmed],
      }));
    }
    setCropInput("");
  };

  const handleCaptureGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSupplierData((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setCapturingGps(false);
      },
      () => {
        setCapturingGps(false);
      },
      { timeout: 6000 }
    );
  };

  const handleSave = async () => {
    if (!supplierData.name.trim()) return;

    const latNum = supplierData.lat.trim() ? Number(supplierData.lat) : undefined;
    const lngNum = supplierData.lng.trim() ? Number(supplierData.lng) : undefined;
    const hasGps = typeof latNum === "number" && !Number.isNaN(latNum) && typeof lngNum === "number" && !Number.isNaN(lngNum);

    setLoading(true);
    try {
      const created = await createSupplier({
        name: supplierData.name.trim(),
        phone: supplierData.phone || undefined,
        location: supplierData.location || supplierData.farm_location || undefined,
        product_category:
          supplierData.supplier_type === "farmer"
            ? supplierData.product_category || "agriculture"
            : supplierData.product_category || undefined,
        notes: supplierData.notes || undefined,
        branch_id: selectedBranchId || undefined,
        supplier_type: supplierData.supplier_type,
        farm_location: supplierData.supplier_type === "farmer" ? supplierData.farm_location || undefined : undefined,
        gps_coordinates: supplierData.supplier_type === "farmer" && hasGps ? { lat: latNum, lng: lngNum } : null,
        crops_or_products: supplierData.supplier_type === "farmer" ? supplierData.crops_or_products : [],
        payout_method: supplierData.supplier_type === "farmer" ? supplierData.payout_method : null,
        mobile_money_number:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "mobile_money"
            ? supplierData.mobile_money_number || supplierData.phone || undefined
            : undefined,
        mobile_money_network:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "mobile_money"
            ? supplierData.mobile_money_network || undefined
            : undefined,
        bank_name:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.bank_name || undefined
            : undefined,
        account_number:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.account_number || undefined
            : undefined,
        account_name:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.account_name || undefined
            : undefined,
      });

      setSupplierData({
        name: "",
        phone: "",
        location: "",
        product_category: "",
        notes: "",
        supplier_type: resolvedDefaultType,
        farm_location: "",
        lat: "",
        lng: "",
        crops_or_products: [],
        payout_method: "cash",
        mobile_money_number: "",
        mobile_money_network: "Orange Money",
        bank_name: "",
        account_number: "",
        account_name: "",
      });
      setCropInput("");
      setOpen(false);
      if (created) {
        onSupplierCreated?.(created);
      }
    } catch (error) {
      console.error("Error creating supplier:", error);
    } finally {
      setLoading(false);
    }
  };

  const isFarmer = supplierData.supplier_type === "farmer";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger !== undefined ? (
        trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>
      ) : (
        <DialogTrigger asChild>
          <Button variant="gradient" className="w-full sm:w-auto">
            <Plus className="h-4 w-4" />
            {isAgri ? "Add Farmer / Supplier" : t("supplier.addNew").replace("Add New ", "")}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[620px] max-w-[92vw] max-h-[90vh] flex flex-col p-4 sm:p-6">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            {isFarmer ? <Sprout className="h-5 w-5 text-primary" /> : <Truck className="h-5 w-5" />}
            {isFarmer ? "Add Farmer / Producer" : t("supplier.addNew")}
          </DialogTitle>
          <DialogDescription className="text-left">
            {isFarmer
              ? "Register a farmer profile with farm community, crops produced, and preferred payout details."
              : t("supplier.addToManage")}
          </DialogDescription>
        </DialogHeader>

        <OfflineFormBanner moduleName={isFarmer ? "farmer" : "supplier"} />

        <div className="overflow-y-auto flex-1 space-y-4 pr-1">
          {/* Type Selector */}
          <div>
            <Label className="mb-1.5 block">Profile Type</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={supplierData.supplier_type === "farmer" ? "default" : "outline"}
                size="sm"
                onClick={() => setSupplierData({ ...supplierData, supplier_type: "farmer" })}
                className="justify-start"
              >
                <Sprout className="h-4 w-4 mr-2" />
                Farmer / Producer
              </Button>
              <Button
                type="button"
                variant={supplierData.supplier_type === "general" ? "default" : "outline"}
                size="sm"
                onClick={() => setSupplierData({ ...supplierData, supplier_type: "general" })}
                className="justify-start"
              >
                <Truck className="h-4 w-4 mr-2" />
                General Supplier
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="name">{isFarmer ? "Farmer / Group Name" : t("supplier.name")} *</Label>
              <Input
                id="name"
                value={supplierData.name}
                onChange={(e) => setSupplierData({ ...supplierData, name: e.target.value })}
                placeholder={isFarmer ? "e.g. Mohamed Koroma" : t("supplier.enterName")}
              />
            </div>

            <div>
              <Label htmlFor="phone">{t("supplier.phone")}</Label>
              <Input
                id="phone"
                value={supplierData.phone}
                onChange={(e) => setSupplierData({ ...supplierData, phone: e.target.value })}
                placeholder={t("supplier.enterPhone")}
              />
            </div>
          </div>

          {isFarmer ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="farm_location">Farm / Community Location</Label>
                  <Input
                    id="farm_location"
                    value={supplierData.farm_location}
                    onChange={(e) => setSupplierData({ ...supplierData, farm_location: e.target.value })}
                    placeholder="e.g. Kenema, Kailahun Ward 3"
                  />
                </div>
                <div>
                  <Label htmlFor="location">Town / District</Label>
                  <Input
                    id="location"
                    value={supplierData.location}
                    onChange={(e) => setSupplierData({ ...supplierData, location: e.target.value })}
                    placeholder={t("supplier.villageTownCity")}
                  />
                </div>
              </div>

              {/* Optional GPS coordinates */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label>GPS Coordinates (Optional)</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleCaptureGps}
                    disabled={capturingGps}
                    className="h-7 px-2 text-xs"
                  >
                    <MapPin className="h-3.5 w-3.5 mr-1" />
                    {capturingGps ? "Locating..." : "Use Current GPS"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Latitude (e.g. 7.8767)"
                    value={supplierData.lat}
                    onChange={(e) => setSupplierData({ ...supplierData, lat: e.target.value })}
                    className="tabular-nums"
                  />
                  <Input
                    placeholder="Longitude (e.g. -11.1900)"
                    value={supplierData.lng}
                    onChange={(e) => setSupplierData({ ...supplierData, lng: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
              </div>

              {/* Crops / Products */}
              <div>
                <Label className="mb-1.5 block">Crops / Produce Supplied</Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {COMMON_CROPS.map((crop) => {
                    const selected = supplierData.crops_or_products.some(
                      (c) => c.toLowerCase() === crop.toLowerCase()
                    );
                    return (
                      <Button
                        key={crop}
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        onClick={() => toggleCrop(crop)}
                        className="h-7 px-2.5 text-xs"
                      >
                        {crop}
                      </Button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Add custom crop or product (e.g. Ginger, Honey)"
                    value={cropInput}
                    onChange={(e) => setCropInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomCrop();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleAddCustomCrop}>
                    Add
                  </Button>
                </div>
                {supplierData.crops_or_products.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {supplierData.crops_or_products.map((crop) => (
                      <span
                        key={crop}
                        className="inline-flex items-center gap-1 text-xs bg-muted px-2 py-0.5 rounded-md border"
                      >
                        {crop}
                        <button
                          type="button"
                          onClick={() => toggleCrop(crop)}
                          className="text-muted-foreground hover:text-foreground"
                          aria-label={`Remove ${crop}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Preferred Payout Method */}
              <div className="border-t pt-3 space-y-3">
                <div>
                  <Label htmlFor="payout_method">Preferred Payout Method</Label>
                  <Select
                    value={supplierData.payout_method}
                    onValueChange={(value) =>
                      setSupplierData({ ...supplierData, payout_method: value as PayoutMethod })
                    }
                  >
                    <SelectTrigger id="payout_method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash at Farm / Buying Center</SelectItem>
                      <SelectItem value="mobile_money">Mobile Money (Orange / Afrimoney)</SelectItem>
                      <SelectItem value="bank">Bank Transfer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {supplierData.payout_method === "mobile_money" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="momo_network">Network</Label>
                      <Select
                        value={supplierData.mobile_money_network}
                        onValueChange={(value) =>
                          setSupplierData({ ...supplierData, mobile_money_network: value })
                        }
                      >
                        <SelectTrigger id="momo_network">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Orange Money">Orange Money</SelectItem>
                          <SelectItem value="Afrimoney">Afrimoney</SelectItem>
                          <SelectItem value="MTN MoMo">MTN MoMo</SelectItem>
                          <SelectItem value="Other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="momo_number">Mobile Money Number</Label>
                      <Input
                        id="momo_number"
                        value={supplierData.mobile_money_number}
                        onChange={(e) =>
                          setSupplierData({ ...supplierData, mobile_money_number: e.target.value })
                        }
                        placeholder="Defaults to phone if empty"
                      />
                    </div>
                  </div>
                )}

                {supplierData.payout_method === "bank" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <Label htmlFor="bank_name">Bank Name</Label>
                      <Input
                        id="bank_name"
                        value={supplierData.bank_name}
                        onChange={(e) => setSupplierData({ ...supplierData, bank_name: e.target.value })}
                        placeholder="e.g. Rokel Commercial Bank"
                      />
                    </div>
                    <div>
                      <Label htmlFor="account_number">Account Number</Label>
                      <Input
                        id="account_number"
                        value={supplierData.account_number}
                        onChange={(e) =>
                          setSupplierData({ ...supplierData, account_number: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="account_name">Account Name</Label>
                      <Input
                        id="account_name"
                        value={supplierData.account_name}
                        onChange={(e) => setSupplierData({ ...supplierData, account_name: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <Label htmlFor="location">{t("supplier.location")}</Label>
                <Input
                  id="location"
                  value={supplierData.location}
                  onChange={(e) => setSupplierData({ ...supplierData, location: e.target.value })}
                  placeholder={t("supplier.villageTownCity")}
                />
              </div>

              <div>
                <Label htmlFor="category">{t("supplier.productCategory")}</Label>
                <Select
                  value={supplierData.product_category}
                  onValueChange={(value) => setSupplierData({ ...supplierData, product_category: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("supplier.selectCategory")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="food_beverages">{t("productCategory.foodBeverages")}</SelectItem>
                    <SelectItem value="electronics">{t("productCategory.electronics")}</SelectItem>
                    <SelectItem value="clothing">{t("productCategory.clothing")}</SelectItem>
                    <SelectItem value="household">{t("productCategory.household")}</SelectItem>
                    <SelectItem value="beauty_personal">{t("productCategory.beautyPersonal")}</SelectItem>
                    <SelectItem value="stationery">{t("productCategory.stationery")}</SelectItem>
                    <SelectItem value="hardware">{t("productCategory.hardware")}</SelectItem>
                    <SelectItem value="pharmaceuticals">{t("productCategory.pharmaceuticals")}</SelectItem>
                    <SelectItem value="transportation">{t("productCategory.transportation")}</SelectItem>
                    <SelectItem value="services">{t("productCategory.services")}</SelectItem>
                    <SelectItem value="other">{t("productCategory.other")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          <div>
            <Label htmlFor="notes">{t("supplier.notes")}</Label>
            <Textarea
              id="notes"
              value={supplierData.notes}
              onChange={(e) => setSupplierData({ ...supplierData, notes: e.target.value })}
              placeholder={t("supplier.additionalNotes")}
              rows={2}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)} className="flex-1">
              {t("modal.cancel")}
            </Button>
            <Button
              variant="gradient"
              onClick={handleSave}
              disabled={loading || !supplierData.name.trim()}
              className="flex-1"
            >
              <Save className="h-4 w-4" />
              {loading
                ? isOnline
                  ? t("modal.saving")
                  : "Saving Offline..."
                : !isOnline
                  ? `Save ${isFarmer ? "Farmer" : "Supplier"} (Offline)`
                  : isFarmer
                    ? "Save Farmer"
                    : t("supplier.saveSupplier")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
