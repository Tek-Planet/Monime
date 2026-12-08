import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Save, Truck, Sprout, MapPin, X } from "lucide-react";
import { useState, useEffect } from "react";
import { useSuppliers, type Supplier, type SupplierType, type PayoutMethod } from "@/hooks/useSuppliers";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUserProfile } from "@/hooks/useUserProfile";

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

interface EditSupplierModalProps {
  supplier: Supplier;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClose: () => void;
}

export function EditSupplierModal({ supplier, open, onOpenChange, onClose }: EditSupplierModalProps) {
  const { t } = useLanguage();
  const { business } = useUserProfile();
  const [loading, setLoading] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [cropInput, setCropInput] = useState("");
  const [supplierData, setSupplierData] = useState({
    name: "",
    phone: "",
    location: "",
    product_category: "",
    notes: "",
    supplier_type: "general" as SupplierType,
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

  const { updateSupplier } = useSuppliers(business?.id);

  useEffect(() => {
    if (supplier) {
      setSupplierData({
        name: supplier.name || "",
        phone: supplier.phone || "",
        location: supplier.location || "",
        product_category: supplier.product_category || "",
        notes: supplier.notes || "",
        supplier_type: supplier.supplier_type === "farmer" ? "farmer" : "general",
        farm_location: supplier.farm_location || "",
        lat: supplier.gps_coordinates?.lat !== undefined ? String(supplier.gps_coordinates.lat) : "",
        lng: supplier.gps_coordinates?.lng !== undefined ? String(supplier.gps_coordinates.lng) : "",
        crops_or_products: Array.isArray(supplier.crops_or_products) ? supplier.crops_or_products : [],
        payout_method: (supplier.payout_method as PayoutMethod) || "cash",
        mobile_money_number: supplier.mobile_money_number || "",
        mobile_money_network: supplier.mobile_money_network || "Orange Money",
        bank_name: supplier.bank_name || "",
        account_number: supplier.account_number || "",
        account_name: supplier.account_name || "",
      });
      setCropInput("");
    }
  }, [supplier]);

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
    const hasGps =
      typeof latNum === "number" &&
      !Number.isNaN(latNum) &&
      typeof lngNum === "number" &&
      !Number.isNaN(lngNum);

    setLoading(true);
    try {
      await updateSupplier(supplier.id, {
        name: supplierData.name.trim(),
        phone: supplierData.phone || null,
        location: supplierData.location || supplierData.farm_location || null,
        product_category: supplierData.product_category || null,
        notes: supplierData.notes || null,
        supplier_type: supplierData.supplier_type,
        farm_location: supplierData.supplier_type === "farmer" ? supplierData.farm_location || null : null,
        gps_coordinates: supplierData.supplier_type === "farmer" && hasGps ? { lat: latNum, lng: lngNum } : null,
        crops_or_products: supplierData.supplier_type === "farmer" ? supplierData.crops_or_products : [],
        payout_method: supplierData.supplier_type === "farmer" ? supplierData.payout_method : null,
        mobile_money_number:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "mobile_money"
            ? supplierData.mobile_money_number || null
            : null,
        mobile_money_network:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "mobile_money"
            ? supplierData.mobile_money_network || null
            : null,
        bank_name:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.bank_name || null
            : null,
        account_number:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.account_number || null
            : null,
        account_name:
          supplierData.supplier_type === "farmer" && supplierData.payout_method === "bank"
            ? supplierData.account_name || null
            : null,
      });

      onOpenChange(false);
      onClose();
    } catch (error) {
      console.error("Error updating supplier:", error);
    } finally {
      setLoading(false);
    }
  };

  const isFarmer = supplierData.supplier_type === "farmer";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px] max-w-[92vw] max-h-[90vh] flex flex-col p-4 sm:p-6">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            {isFarmer ? <Sprout className="h-5 w-5 text-primary" /> : <Truck className="h-5 w-5" />}
            {t("modal.edit")} {isFarmer ? "Farmer Profile" : t("suppliers.supplier")}
          </DialogTitle>
          <DialogDescription className="text-left">
            {isFarmer
              ? "Update farmer community details, crops, and payout preferences."
              : t("supplier.addToManage").replace("Add a new supplier to", "Update supplier information to")}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 space-y-4 pr-1">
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
              <Label htmlFor="edit-name">{isFarmer ? "Farmer / Group Name" : t("supplier.name")} *</Label>
              <Input
                id="edit-name"
                value={supplierData.name}
                onChange={(e) => setSupplierData({ ...supplierData, name: e.target.value })}
                placeholder={t("supplier.enterName")}
              />
            </div>

            <div>
              <Label htmlFor="edit-phone">{t("supplier.phone")}</Label>
              <Input
                id="edit-phone"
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
                  <Label htmlFor="edit-farm-location">Farm / Community Location</Label>
                  <Input
                    id="edit-farm-location"
                    value={supplierData.farm_location}
                    onChange={(e) => setSupplierData({ ...supplierData, farm_location: e.target.value })}
                    placeholder="e.g. Kenema, Kailahun Ward 3"
                  />
                </div>
                <div>
                  <Label htmlFor="edit-location">Town / District</Label>
                  <Input
                    id="edit-location"
                    value={supplierData.location}
                    onChange={(e) => setSupplierData({ ...supplierData, location: e.target.value })}
                    placeholder={t("supplier.villageTownCity")}
                  />
                </div>
              </div>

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
                    {capturingGps ? "Locating..." : "Update GPS"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Latitude"
                    value={supplierData.lat}
                    onChange={(e) => setSupplierData({ ...supplierData, lat: e.target.value })}
                    className="tabular-nums"
                  />
                  <Input
                    placeholder="Longitude"
                    value={supplierData.lng}
                    onChange={(e) => setSupplierData({ ...supplierData, lng: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
              </div>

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
                    placeholder="Add custom crop or product"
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

              <div className="border-t pt-3 space-y-3">
                <div>
                  <Label htmlFor="edit-payout-method">Preferred Payout Method</Label>
                  <Select
                    value={supplierData.payout_method}
                    onValueChange={(value) =>
                      setSupplierData({ ...supplierData, payout_method: value as PayoutMethod })
                    }
                  >
                    <SelectTrigger id="edit-payout-method">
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
                      <Label htmlFor="edit-momo-network">Network</Label>
                      <Select
                        value={supplierData.mobile_money_network}
                        onValueChange={(value) =>
                          setSupplierData({ ...supplierData, mobile_money_network: value })
                        }
                      >
                        <SelectTrigger id="edit-momo-network">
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
                      <Label htmlFor="edit-momo-number">Mobile Money Number</Label>
                      <Input
                        id="edit-momo-number"
                        value={supplierData.mobile_money_number}
                        onChange={(e) =>
                          setSupplierData({ ...supplierData, mobile_money_number: e.target.value })
                        }
                      />
                    </div>
                  </div>
                )}

                {supplierData.payout_method === "bank" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <Label htmlFor="edit-bank-name">Bank Name</Label>
                      <Input
                        id="edit-bank-name"
                        value={supplierData.bank_name}
                        onChange={(e) => setSupplierData({ ...supplierData, bank_name: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="edit-account-number">Account Number</Label>
                      <Input
                        id="edit-account-number"
                        value={supplierData.account_number}
                        onChange={(e) =>
                          setSupplierData({ ...supplierData, account_number: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="edit-account-name">Account Name</Label>
                      <Input
                        id="edit-account-name"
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
                <Label htmlFor="edit-location">{t("supplier.location")}</Label>
                <Input
                  id="edit-location"
                  value={supplierData.location}
                  onChange={(e) => setSupplierData({ ...supplierData, location: e.target.value })}
                  placeholder={t("supplier.villageTownCity")}
                />
              </div>

              <div>
                <Label htmlFor="edit-category">{t("supplier.productCategory")}</Label>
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
            <Label htmlFor="edit-notes">{t("supplier.notes")}</Label>
            <Textarea
              id="edit-notes"
              value={supplierData.notes}
              onChange={(e) => setSupplierData({ ...supplierData, notes: e.target.value })}
              placeholder={t("supplier.additionalNotes")}
              rows={2}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              {t("modal.cancel")}
            </Button>
            <Button
              variant="gradient"
              onClick={handleSave}
              disabled={loading || !supplierData.name.trim()}
              className="flex-1"
            >
              <Save className="h-4 w-4" />
              {loading ? t("modal.saving") : t("team.saveChanges")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
