import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Tag, PenTool } from "lucide-react";
import {
  useInventory,
  type InventoryItem,
  type InventoryFormData,
  type InventoryItemType,
} from "@/hooks/useInventory";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import {
  getCategoriesForBusinessType,
  getBusinessTypeOption,
  isAgriBusiness,
} from "@/lib/businessArchetypes";

const BASE_UNITS = ["kg", "g", "litre", "bag", "crate", "piece", "unit", "tonne"];

interface EditInventoryModalProps {
  item: InventoryItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditInventoryModal({ item, open, onOpenChange }: EditInventoryModalProps) {
  const { t } = useLanguage();
  const { business } = useUserProfile();
  const [loading, setLoading] = useState(false);
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState("");

  const { inventory, updateInventoryItem } = useInventory(business?.id);

  const businessType = business?.business_type;
  const isAgri = isAgriBusiness(businessType, business?.agri_activities);
  const businessTypeOption = useMemo(() => getBusinessTypeOption(businessType), [businessType]);

  const categories = useMemo(() => {
    const existing = inventory.map((i) => i.category);
    if (item?.category) {
      existing.push(item.category);
    }
    return getCategoriesForBusinessType(businessType, existing);
  }, [businessType, inventory, item?.category]);

  const [formData, setFormData] = useState<InventoryFormData>({
    name: "",
    category: "",
    item_type: "retail_product",
    base_unit: "unit",
    default_grade: "",
    sku: "",
    barcode: "",
    description: "",
    unit_price: 0,
    cost_price: 0,
    stock_quantity: 0,
    min_stock_level: 0,
    supplier: "",
    location: "",
    is_active: true,
  });

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name,
        category: item.category || "",
        item_type: item.item_type || "retail_product",
        base_unit: item.base_unit || "unit",
        default_grade: item.default_grade || "",
        sku: item.sku || "",
        barcode: item.barcode || "",
        description: item.description || "",
        unit_price: item.unit_price,
        cost_price: item.cost_price || 0,
        stock_quantity: item.stock_quantity,
        min_stock_level: item.min_stock_level || 0,
        supplier: item.supplier || "",
        location: item.location || "",
        is_active: item.is_active ?? true,
      });
      setIsCustomCategory(false);
      setCustomCategoryInput("");
    }
  }, [item]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;

    setLoading(true);

    const finalCategory = isCustomCategory ? customCategoryInput.trim() : formData.category;

    try {
      await updateInventoryItem(item.id, {
        ...formData,
        category: finalCategory || undefined,
        base_unit: (formData.base_unit || "unit").trim() || "unit",
        default_grade: formData.default_grade?.trim() || undefined,
      });
      onOpenChange(false);
    } catch (error) {
      console.error("Error updating inventory item:", error);
    } finally {
      setLoading(false);
    }
  };

  const updateField = <K extends keyof InventoryFormData>(field: K, value: InventoryFormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleCategorySelect = (value: string) => {
    if (value === "__custom__") {
      setIsCustomCategory(true);
      setCustomCategoryInput(formData.category || "");
      updateField("category", "");
    } else {
      setIsCustomCategory(false);
      updateField("category", value);
    }
  };

  const showAgriFields =
    isAgri || (item?.item_type && item.item_type !== "retail_product") || (item?.base_unit && item.base_unit !== "unit");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col max-w-[92vw] sm:max-w-2xl max-h-[90vh] p-4 md:p-6">
        <DialogHeader className="flex-shrink">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle>{t("inventory.editItem")}</DialogTitle>
            {businessTypeOption && (
              <Badge variant="outline" className="text-xs bg-primary/5 text-primary border-primary/20 hidden sm:inline-flex">
                <Sparkles className="w-3 h-3 mr-1" />
                {businessTypeOption.label}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 space-y-4 pr-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">{t("inventory.productName")} *</Label>
              <Input id="name" value={formData.name} onChange={(e) => updateField("name", e.target.value)} required />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="category" className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  {t("inventory.category")}
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomCategory(!isCustomCategory);
                    if (!isCustomCategory) {
                      setCustomCategoryInput(formData.category || "");
                    }
                  }}
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                >
                  <PenTool className="w-3 h-3" />
                  {isCustomCategory ? "Choose from list" : "+ Custom"}
                </button>
              </div>

              {isCustomCategory ? (
                <Input
                  id="custom-category-edit"
                  placeholder="Enter custom category name..."
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  autoFocus
                />
              ) : (
                <Select value={formData.category} onValueChange={handleCategorySelect}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("inventory.selectCategory")} />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    {businessTypeOption && (
                      <div className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground bg-muted/40 rounded-t">
                        Recommended for {businessTypeOption.label}
                      </div>
                    )}
                    {categories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                    <div className="border-t my-1" />
                    <SelectItem value="__custom__" className="text-primary font-medium">
                      + Add New / Custom Category
                    </SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>

            {showAgriFields && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="edit_item_type">Inventory Item Type</Label>
                  <Select
                    value={formData.item_type || "retail_product"}
                    onValueChange={(value) => updateField("item_type", value as InventoryItemType)}
                  >
                    <SelectTrigger id="edit_item_type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="raw_produce">Raw Produce / Harvest</SelectItem>
                      <SelectItem value="finished_good">Finished / Processed Good</SelectItem>
                      <SelectItem value="farm_input">Farm Input (Seeds / Fertilizer / Feed)</SelectItem>
                      <SelectItem value="retail_product">Retail Product</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label htmlFor="edit_base_unit">Base Unit *</Label>
                    <Select
                      value={formData.base_unit || "unit"}
                      onValueChange={(value) => updateField("base_unit", value)}
                    >
                      <SelectTrigger id="edit_base_unit">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BASE_UNITS.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit_default_grade">Default Grade</Label>
                    <Input
                      id="edit_default_grade"
                      value={formData.default_grade || ""}
                      onChange={(e) => updateField("default_grade", e.target.value)}
                      placeholder="e.g. Grade A"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="sku">{t("inventory.sku")}</Label>
              <Input
                id="sku"
                value={formData.sku}
                onChange={(e) => updateField("sku", e.target.value)}
                placeholder={t("inventory.stockKeepingUnit")}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode">{t("inventory.barcode")}</Label>
              <Input id="barcode" value={formData.barcode} onChange={(e) => updateField("barcode", e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="unit_price">
                {t("inventory.unitPrice")} {showAgriFields ? `(per ${formData.base_unit || "unit"})` : ""} *
              </Label>
              <Input
                id="unit_price"
                type="number"
                step="0.01"
                min="0"
                value={formData.unit_price}
                onChange={(e) => updateField("unit_price", parseFloat(e.target.value) || 0)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cost_price">
                {t("inventory.costPrice")} {showAgriFields ? `(per ${formData.base_unit || "unit"})` : ""}
              </Label>
              <Input
                id="cost_price"
                type="number"
                step="0.01"
                min="0"
                value={formData.cost_price}
                onChange={(e) => updateField("cost_price", parseFloat(e.target.value) || 0)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="stock_quantity">
                {t("inventory.stockQuantity")} {showAgriFields ? `(${formData.base_unit || "unit"})` : ""} *
              </Label>
              <Input
                id="stock_quantity"
                type="number"
                step={showAgriFields ? "0.01" : "1"}
                min="0"
                value={formData.stock_quantity}
                onChange={(e) => updateField("stock_quantity", parseFloat(e.target.value) || 0)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="min_stock_level">{t("inventory.minStockLevel")}</Label>
              <Input
                id="min_stock_level"
                type="number"
                step={showAgriFields ? "0.01" : "1"}
                min="0"
                value={formData.min_stock_level}
                onChange={(e) => updateField("min_stock_level", parseFloat(e.target.value) || 0)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="supplier">{t("inventory.supplierName")}</Label>
              <Input
                id="supplier"
                value={formData.supplier}
                onChange={(e) => updateField("supplier", e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="location">{t("inventory.locationShelf")}</Label>
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => updateField("location", e.target.value)}
                placeholder={t("inventory.shelfAisle")}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">{t("inventory.description")}</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => updateField("description", e.target.value)}
              rows={2}
            />
          </div>

          <div className="flex items-center space-x-2">
            <Switch
              id="is_active"
              checked={formData.is_active}
              onCheckedChange={(checked) => updateField("is_active", checked)}
            />
            <Label htmlFor="is_active">{t("inventory.activeProduct")}</Label>
          </div>

          <div className="flex justify-end space-x-2 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("modal.cancel")}
            </Button>
            <Button type="submit" disabled={loading || !formData.name}>
              {loading ? t("modal.updating") : t("inventory.updateProduct")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
