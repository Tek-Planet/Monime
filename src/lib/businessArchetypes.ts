export type BusinessArchetype = 'food' | 'retail' | 'service' | 'agri';

export type AgriActivity =
  | 'farming'
  | 'input_supply'
  | 'produce_buying'
  | 'processing'
  | 'distribution'
  | 'retail'
  | 'agricultural_services';

export interface AgriActivityOption {
  value: AgriActivity;
  label: string;
  description: string;
}

export const AGRI_ACTIVITIES: AgriActivityOption[] = [
  {
    value: 'farming',
    label: 'Farming & Cultivation',
    description: 'Crop farming, livestock, harvest tracking & farm inputs',
  },
  {
    value: 'input_supply',
    label: 'Agro-Input Supply',
    description: 'Seeds, fertilizers, feed, tools & farm equipment sales',
  },
  {
    value: 'produce_buying',
    label: 'Produce Buying / Aggregation',
    description: 'Buying raw produce from farmers with unit conversions & payouts',
  },
  {
    value: 'processing',
    label: 'Processing & Milling',
    description: 'Converting raw produce into packaged or value-added goods',
  },
  {
    value: 'distribution',
    label: 'Wholesale & Distribution',
    description: 'Bulk produce aggregation, warehousing & off-taker supply',
  },
  {
    value: 'retail',
    label: 'Agri Retail & Market',
    description: 'Selling fresh produce, processed goods & retail packs',
  },
  {
    value: 'agricultural_services',
    label: 'Agricultural Services',
    description: 'Mechanization, spraying, transport & agronomic advisory',
  },
];

export interface AgriEnabledModules {
  produce_purchases: boolean;
  farmers: boolean;
  unit_conversions: boolean;
  farm_inputs: boolean;
  processing: boolean;
  sales: boolean;
  invoices: boolean;
}

export function deriveAgriModules(activities: string[] = []): AgriEnabledModules {
  const has = (a: AgriActivity) => activities.includes(a);
  const hasNone = activities.length === 0;
  return {
    produce_purchases: hasNone || has('produce_buying') || has('processing') || has('distribution') || has('farming'),
    farmers: hasNone || has('produce_buying') || has('farming') || has('processing') || has('distribution') || has('agricultural_services'),
    unit_conversions: true,
    farm_inputs: hasNone || has('farming') || has('input_supply') || has('agricultural_services'),
    processing: has('processing'),
    sales: hasNone || has('retail') || has('distribution') || has('input_supply') || has('agricultural_services') || has('farming'),
    invoices: hasNone || has('distribution') || has('input_supply') || has('agricultural_services') || has('retail'),
  };
}

export interface BusinessTypeOption {
  value: string;
  label: string;
  archetype: BusinessArchetype;
  description: string;
  iconName: string;
  starterCategories: string[];
  defaultUnits: string[];
}

export const BUSINESS_TYPES: BusinessTypeOption[] = [
  // Food & Hospitality
  {
    value: 'restaurant',
    label: 'Restaurant / Eatery',
    archetype: 'food',
    description: 'Dine-in, takeaway, chop bars, and eateries',
    iconName: 'Utensils',
    starterCategories: ['Main Dishes', 'Sides & Extras', 'Drinks & Beverages', 'Appetizers & Starters', 'Specials & Combos', 'Desserts', 'Kitchen Ingredients'],
    defaultUnits: ['Plate', 'Portion', 'Bowl', 'Cup', 'Bottle', 'Order', 'Serving'],
  },
  {
    value: 'chop_bar',
    label: 'Chop Bar / Local Cookery',
    archetype: 'food',
    description: 'Local dishes, cookeries, and food stalls',
    iconName: 'Soup',
    starterCategories: ['Cookery Dishes', 'Soups & Stews', 'Rice & Starches', 'Soft Drinks & Juices', 'Local Meats & Fish', 'Specials'],
    defaultUnits: ['Plate', 'Bowl', 'Cup', 'Wrap', 'Piece', 'Portion'],
  },
  {
    value: 'bakery',
    label: 'Bakery & Pastry',
    archetype: 'food',
    description: 'Fresh bread, cakes, pastries, and snacks',
    iconName: 'Cake',
    starterCategories: ['Bread & Loaves', 'Cakes & Pastries', 'Pies & Snacks', 'Hot Beverages', 'Baking Ingredients & Flour'],
    defaultUnits: ['Loaf', 'Piece', 'Box', 'Pack', 'Slice', 'Dozen'],
  },
  {
    value: 'cafe',
    label: 'Cafe & Coffee Shop',
    archetype: 'food',
    description: 'Coffee, tea, breakfast, and light bites',
    iconName: 'Coffee',
    starterCategories: ['Hot Coffees & Teas', 'Iced & Cold Drinks', 'Breakfast & Sandwiches', 'Pastries & Desserts', 'Snacks'],
    defaultUnits: ['Cup', 'Glass', 'Serving', 'Piece', 'Order'],
  },
  {
    value: 'bar_lounge',
    label: 'Bar, Pub & Lounge',
    archetype: 'food',
    description: 'Drinks, cocktails, beers, and lounge food',
    iconName: 'Wine',
    starterCategories: ['Beers & Ciders', 'Spirits & Whiskeys', 'Cocktails & Wine', 'Energy & Soft Drinks', 'Bar Bites & Grills'],
    defaultUnits: ['Bottle', 'Glass', 'Can', 'Shot', 'Plate', 'Crate'],
  },
  {
    value: 'catering',
    label: 'Catering & Events Food',
    archetype: 'food',
    description: 'Event catering, party trays, and bulk meal prep',
    iconName: 'PartyPopper',
    starterCategories: ['Buffet Menus', 'Party Trays & Platters', 'Custom Packages', 'Event Drinks', 'Event Supplies'],
    defaultUnits: ['Tray', 'Pax', 'Platter', 'Package', 'Pot', 'Plate'],
  },

  // Retail & Goods
  {
    value: 'provision_store',
    label: 'Provision Store / Kiosk',
    archetype: 'retail',
    description: 'Groceries, household items, toiletries, and daily provisions',
    iconName: 'Store',
    starterCategories: ['Foodstuffs & Grains', 'Cooking Oil & Spices', 'Beverages & Milk', 'Toiletries & Soaps', 'Snacks & Sweets', 'Household Essentials'],
    defaultUnits: ['Piece', 'Pack', 'Carton', 'Bag', 'Bottle', 'Cup', 'Sachet'],
  },
  {
    value: 'supermarket',
    label: 'Supermarket / Grocery Mart',
    archetype: 'retail',
    description: 'Packaged foods, frozen items, home essentials, and goods',
    iconName: 'ShoppingCart',
    starterCategories: ['Packaged Foods', 'Dairy, Milk & Eggs', 'Beverages & Juices', 'Frozen Foods & Meat', 'Personal Care', 'Cleaning & Household', 'Bakery & Snacks'],
    defaultUnits: ['Item', 'Pack', 'Box', 'Kg', 'Litre', 'Bottle', 'Carton'],
  },
  {
    value: 'clothing',
    label: 'Boutique & Fashion',
    archetype: 'retail',
    description: 'Apparel, shoes, bags, jewelry, and accessories',
    iconName: 'Shirt',
    starterCategories: ['Men\'s Wear', 'Women\'s Wear', 'Children & Baby Wear', 'Shoes & Footwear', 'Bags & Luggage', 'Jewelry & Accessories', 'Underwear & Nightwear'],
    defaultUnits: ['Piece', 'Pair', 'Set', 'Bundle'],
  },
  {
    value: 'pharmacy',
    label: 'Pharmacy & Chemist',
    archetype: 'retail',
    description: 'Prescription medicines, OTC drugs, and healthcare products',
    iconName: 'Pill',
    starterCategories: ['OTC Pain & Cold', 'Prescription Drugs', 'Vitamins & Supplements', 'First Aid & Bandages', 'Baby Care & Formula', 'Personal Hygiene', 'Medical Supplies'],
    defaultUnits: ['Strip', 'Bottle', 'Box', 'Sachet', 'Unit', 'Pack', 'Tube'],
  },
  {
    value: 'electronics',
    label: 'Electronics & Phones',
    archetype: 'retail',
    description: 'Mobile phones, accessories, gadgets, and electronics',
    iconName: 'Smartphone',
    starterCategories: [
      'Phones & Devices',
      'Phone Accessories & Cases',
      'Cables, Chargers & Adapters',
      'Audio, Headphones & Speakers',
      'Computers & Laptops',
      'Power Banks & Batteries',
      'Smart Home & Gadgets',
      'Screen Protectors & Covers',
      'Spare Parts & Tools'
    ],
    defaultUnits: ['Piece', 'Unit', 'Box', 'Set', 'Pack', 'Pair'],
  },
  {
    value: 'retail',
    label: 'General Retail Store',
    archetype: 'retail',
    description: 'General merchandise, goods, and consumer products',
    iconName: 'ShoppingBag',
    starterCategories: ['Fast Moving Goods', 'General Merchandise', 'Home & Living', 'Hardware & Tools', 'Stationery & Books', 'Toys & Gifts'],
    defaultUnits: ['Piece', 'Pack', 'Box', 'Unit', 'Set'],
  },
  {
    value: 'wholesale',
    label: 'Wholesale & Bulk Distributor',
    archetype: 'retail',
    description: 'Bulk goods, warehouse supply, and distributor inventory',
    iconName: 'Truck',
    starterCategories: ['Bulk Foodstuffs & Rice', 'Carton Beverages & Water', 'Bulk Cooking Oils & Sugar', 'Household Bundles', 'Wholesale Packs'],
    defaultUnits: ['Carton', 'Bag (50kg)', 'Bundle', 'Crate', 'Pallet', 'Pack'],
  },

  // Services & Trades
  {
    value: 'salon_barber',
    label: 'Beauty Salon & Barbershop',
    archetype: 'service',
    description: 'Haircuts, braiding, styling, grooming, and spa services',
    iconName: 'Scissors',
    starterCategories: ['Haircuts & Styling', 'Braiding & Extensions', 'Nails & Pedicure', 'Spa & Facial Treatments', 'Hair Care Products', 'Grooming Cosmetics'],
    defaultUnits: ['Session', 'Service', 'Hour', 'Treatment', 'Unit'],
  },
  {
    value: 'tailoring',
    label: 'Tailoring & Fashion Design',
    archetype: 'service',
    description: 'Custom sewing, alterations, and traditional attire',
    iconName: 'Needle',
    starterCategories: ['Custom Outfits', 'Traditional & Native Wear', 'Alterations & Repairs', 'Suits & Formal Wear', 'Fabrics & Textiles', 'Sewing Materials'],
    defaultUnits: ['Piece', 'Outfit', 'Job', 'Alteration', 'Yard'],
  },
  {
    value: 'repair_mechanic',
    label: 'Repair & Auto Workshop',
    archetype: 'service',
    description: 'Vehicle maintenance, appliance repair, and electronics fixing',
    iconName: 'Wrench',
    starterCategories: ['Diagnostics & Inspection', 'Routine Servicing & Oil', 'Brakes & Suspension', 'Engine & Transmission', 'Electrical & Battery', 'Spare Parts', 'Labor Charges'],
    defaultUnits: ['Job', 'Labor Hour', 'Service', 'Repair', 'Part'],
  },
  {
    value: 'professional_services',
    label: 'Professional Services',
    archetype: 'service',
    description: 'Legal, accounting, advisory, consulting, marketing, and IT firms',
    iconName: 'Briefcase',
    starterCategories: ['Consultation Sessions', 'Monthly Retainers', 'Project Deliverables', 'Document Review', 'Advisory & Strategy', 'Audits & Compliance'],
    defaultUnits: ['Hour', 'Project', 'Session', 'Retainer Month', 'Document', 'Contract'],
  },
  {
    value: 'consulting_pro',
    label: 'Consulting & Advisory',
    archetype: 'service',
    description: 'Management consulting, strategy, and business advisory',
    iconName: 'Briefcase',
    starterCategories: ['Consultation Sessions', 'Monthly Retainers', 'Project Deliverables', 'Document Review', 'Advisory & Strategy', 'Training & Workshops'],
    defaultUnits: ['Hour', 'Project', 'Session', 'Retainer Month', 'Document'],
  },
  {
    value: 'cleaning_laundry',
    label: 'Laundry & Cleaning Services',
    archetype: 'service',
    description: 'Dry cleaning, laundry wash, and residential/office cleaning',
    iconName: 'Sparkles',
    starterCategories: ['Wash & Fold / Iron', 'Dry Cleaning', 'Home Cleaning Service', 'Office & Commercial Cleaning', 'Carpet & Upholstery', 'Cleaning Supplies'],
    defaultUnits: ['Kg', 'Piece', 'Hour', 'Job', 'Visit', 'Room'],
  },
  {
    value: 'services',
    label: 'General Services & Freelance',
    archetype: 'service',
    description: 'Freelance, contracting, and general service providers',
    iconName: 'Layers',
    starterCategories: ['Standard Services', 'Custom Projects', 'Hourly Work', 'Consultations', 'Repairs & Maintenance', 'Special Packages'],
    defaultUnits: ['Job', 'Hour', 'Project', 'Deliverable', 'Day'],
  },

  // Agribusiness & Value Chain
  {
    value: 'agribusiness',
    label: 'Agribusiness & Produce Hub',
    archetype: 'agri',
    description: 'Produce buying, farming, agro-inputs, processing, and bulk distribution',
    iconName: 'Sprout',
    starterCategories: [
      'Raw Produce & Crops',
      'Grains & Cereals',
      'Cash Crops (Cocoa/Coffee/Cashew)',
      'Roots, Tubers & Vegetables',
      'Processed & Packaged Goods',
      'Seeds & Planting Materials',
      'Fertilizers & Agro-Chemicals',
      'Animal Feed & Livestock',
      'Packaging & Sacks',
    ],
    defaultUnits: ['kg', '50kg Bag', '100kg Bag', 'Tonne', 'Litre', 'Crate', 'Bag'],
  },
  {
    value: 'agro_input_dealer',
    label: 'Agro-Input & Farm Supply',
    archetype: 'agri',
    description: 'Seeds, fertilizers, crop protection, tools, and vet supplies',
    iconName: 'Sprout',
    starterCategories: [
      'Seeds & Seedlings',
      'Fertilizers & Soil Boosters',
      'Crop Protection & Chemicals',
      'Farm Tools & Equipment',
      'Animal Feed & Vet Supplies',
      'Irrigation & Packaging',
    ],
    defaultUnits: ['kg', '50kg Bag', 'Litre', 'Pack', 'Bottle', 'Piece'],
  },
  {
    value: 'produce_aggregator',
    label: 'Produce Aggregation & Trading',
    archetype: 'agri',
    description: 'Farmer sourcing, crop grading, bulking, and commodity off-take',
    iconName: 'Wheat',
    starterCategories: [
      'Raw Produce & Crops',
      'Cocoa & Coffee Beans',
      'Rice, Maize & Grains',
      'Palm Oil & Kernels',
      'Cassava & Tubers',
      'Jute Bags & Packaging',
    ],
    defaultUnits: ['kg', '50kg Bag', '62.5kg Bag', '100kg Bag', 'Tonne', 'Litre'],
  },
];

export function getBusinessTypeOption(businessType?: string | null): BusinessTypeOption | undefined {
  if (!businessType) return undefined;
  return BUSINESS_TYPES.find(b => b.value === businessType || b.value.toLowerCase() === businessType.toLowerCase());
}

export function getCategoriesForBusinessType(
  businessType?: string | null,
  existingCategories: (string | null | undefined)[] = []
): string[] {
  let baseCategories: string[] = [];

  const foundType = getBusinessTypeOption(businessType);
  if (foundType && foundType.starterCategories && foundType.starterCategories.length > 0) {
    baseCategories = [...foundType.starterCategories];
  } else {
    // Check archetype fallback
    const archetype = getBusinessArchetype(businessType);
    if (archetype === 'food') {
      baseCategories = ['Main Dishes', 'Sides & Extras', 'Drinks & Beverages', 'Appetizers & Starters', 'Specials', 'Desserts', 'Kitchen Stock'];
    } else if (archetype === 'service') {
      baseCategories = ['Standard Services', 'Custom Projects', 'Hourly Work', 'Consultations', 'Materials & Supplies'];
    } else if (archetype === 'agri') {
      baseCategories = ['Raw Produce & Crops', 'Grains & Cereals', 'Cash Crops', 'Processed & Packaged Goods', 'Seeds & Fertilizers', 'Agro-Chemicals', 'Packaging & Sacks'];
    } else {
      baseCategories = ['General Goods', 'Fast Moving Items', 'Specialty Items', 'Accessories', 'Household'];
    }
  }

  // Extract clean unique categories from existing inventory
  const cleanExisting = existingCategories
    .filter((cat): cat is string => typeof cat === 'string' && cat.trim().length > 0)
    .map(c => c.trim());

  // Merge presets with existing categories and append 'Other'
  const set = new Set<string>();
  
  // Prioritize existing categories already in use
  cleanExisting.forEach(c => set.add(c));
  // Then add base preset categories
  baseCategories.forEach(c => set.add(c));
  // Always provide 'Other'
  set.add('Other');

  return Array.from(set);
}

export function getUnitsForBusinessType(businessType?: string | null): string[] {
  const foundType = getBusinessTypeOption(businessType);
  if (foundType && foundType.defaultUnits && foundType.defaultUnits.length > 0) {
    return [...foundType.defaultUnits, 'Piece', 'Other'];
  }
  const archetype = getBusinessArchetype(businessType);
  if (archetype === 'food') {
    return ['Plate', 'Portion', 'Bowl', 'Cup', 'Bottle', 'Order', 'Serving', 'Piece', 'Other'];
  }
  if (archetype === 'service') {
    return ['Job', 'Session', 'Hour', 'Service', 'Project', 'Day', 'Visit', 'Other'];
  }
  if (archetype === 'agri') {
    return ['kg', '50kg Bag', '100kg Bag', 'Tonne', 'Litre', 'Crate', 'Piece', 'Other'];
  }
  return ['Piece', 'Unit', 'Pack', 'Box', 'Carton', 'Bag', 'Set', 'Kg', 'Litre', 'Other'];
}

export function isAgriBusiness(
  businessType?: string | null,
  agriActivities?: string[] | null
): boolean {
  if (Array.isArray(agriActivities) && agriActivities.length > 0) return true;
  if (!businessType) return false;
  const typeLower = businessType.toLowerCase().trim();
  return (
    typeLower === 'agri' ||
    typeLower === 'agribusiness' ||
    typeLower.includes('agri') ||
    typeLower.includes('agro') ||
    typeLower.includes('farm') ||
    typeLower.includes('produce')
  );
}

export function getBusinessArchetype(businessType?: string | null): BusinessArchetype {
  if (!businessType) return 'retail';
  const typeLower = businessType.toLowerCase().trim();

  // Agribusiness check
  if (isAgriBusiness(typeLower)) {
    return 'agri';
  }

  // Food & Hospitality check
  if (
    typeLower.includes('restaurant') ||
    typeLower.includes('food') ||
    typeLower.includes('bar') ||
    typeLower.includes('bakery') ||
    typeLower.includes('cafe') ||
    typeLower.includes('chop') ||
    typeLower.includes('catering') ||
    typeLower.includes('eatery') ||
    typeLower.includes('kitchen') ||
    typeLower.includes('lounge') ||
    typeLower.includes('pub')
  ) {
    return 'food';
  }

  // Services check
  if (
    typeLower.includes('service') ||
    typeLower.includes('salon') ||
    typeLower.includes('barber') ||
    typeLower.includes('tailor') ||
    typeLower.includes('repair') ||
    typeLower.includes('mechanic') ||
    typeLower.includes('consult') ||
    typeLower.includes('clean') ||
    typeLower.includes('laundry') ||
    typeLower.includes('agency') ||
    typeLower.includes('freelance') ||
    typeLower.includes('tech') ||
    typeLower.includes('legal') ||
    typeLower.includes('account')
  ) {
    return 'service';
  }

  // Default to Retail & Goods
  return 'retail';
}

export interface ArchetypeConfig {
  archetype: BusinessArchetype;
  title: string;
  badge: string;
  tagline: string;
  itemsLabel: string;
  salesLabel: string;
  unitsLabel: string;
  metric1Title: string;
  metric1Period: string;
  metric2Title: string;
  metric2Period: string;
  metric3Title: string;
  metric3Period: string;
  metric4Title: string;
  metric4Period: string;
  quickActions: {
    title: string;
    description: string;
    route: string;
    icon: string;
  }[];
}

export const ARCHETYPE_CONFIGS: Record<BusinessArchetype, ArchetypeConfig> = {
  food: {
    archetype: 'food',
    title: 'Restaurant & Food Service',
    badge: '🍽️ Food & Hospitality',
    tagline: 'Streamlined for dishes, orders, table service, and kitchen stock',
    itemsLabel: 'Menu Dishes & Drinks',
    salesLabel: 'Meals & Orders Served',
    unitsLabel: 'Plates / Portions / Bottles',
    metric1Title: 'Food & Drink Revenue',
    metric1Period: 'from orders & dine-in',
    metric2Title: 'Meals & Orders Served',
    metric2Period: 'total orders fulfilled',
    metric3Title: 'Menu Items & Stock',
    metric3Period: 'dishes & ingredients',
    metric4Title: 'Pending Orders & Bills',
    metric4Period: 'awaiting payment/delivery',
    quickActions: [
      { title: 'Take Order', description: 'Record meal or drink sale', route: '/sales', icon: 'Utensils' },
      { title: 'Add Menu Dish', description: 'Create new dish or beverage', route: '/inventory', icon: 'PlusCircle' },
      { title: 'Bill / Invoice', description: 'Create food order invoice', route: '/invoices', icon: 'FileText' },
      { title: 'Regular Diners', description: 'Manage customer accounts', route: '/customers', icon: 'Users' },
    ],
  },
  retail: {
    archetype: 'retail',
    title: 'Provision Store & Retail',
    badge: '🛒 Retail & Provisions',
    tagline: 'Tailored for stock valuation, fast checkout, and reorder levels',
    itemsLabel: 'Products in Stock',
    salesLabel: 'Sales Transactions',
    unitsLabel: 'Pieces / Packs / Cartons',
    metric1Title: 'Total Sales Revenue',
    metric1Period: 'from store transactions',
    metric2Title: 'Active Shoppers',
    metric2Period: 'registered customers',
    metric3Title: 'Inventory Valuation',
    metric3Period: 'stock on shelves',
    metric4Title: 'Pending Store Credits',
    metric4Period: 'unpaid customer invoices',
    quickActions: [
      { title: 'Quick Sale', description: 'Ring up walk-in customer', route: '/sales', icon: 'TrendingUp' },
      { title: 'Add Product', description: 'Register new stock item', route: '/inventory', icon: 'Package' },
      { title: 'Customer Credit', description: 'Invoice / credit sale', route: '/invoices', icon: 'CreditCard' },
      { title: 'Restock Order', description: 'Record supplier delivery', route: '/suppliers', icon: 'Truck' },
    ],
  },
  service: {
    archetype: 'service',
    title: 'Services & Trades',
    badge: '💼 Services & Trades',
    tagline: 'Optimized for client bookings, service billings, and work milestones',
    itemsLabel: 'Service Offerings & Rates',
    salesLabel: 'Jobs & Appointments Done',
    unitsLabel: 'Sessions / Hours / Jobs',
    metric1Title: 'Total Service Revenue',
    metric1Period: 'collected fees & jobs',
    metric2Title: 'Jobs & Bookings Done',
    metric2Period: 'services completed',
    metric3Title: 'Active Clients',
    metric3Period: 'client roster & bookings',
    metric4Title: 'Outstanding Invoices',
    metric4Period: 'unsettled client bills',
    quickActions: [
      { title: 'Record Job / Sale', description: 'Log completed service', route: '/sales', icon: 'CheckCircle' },
      { title: 'Client Invoice', description: 'Bill client for services', route: '/invoices', icon: 'FileText' },
      { title: 'Add Client', description: 'Save client information', route: '/customers', icon: 'UserPlus' },
      { title: 'Add Service Rate', description: 'Create new service offering', route: '/inventory', icon: 'Briefcase' },
    ],
  },
  agri: {
    archetype: 'agri',
    title: 'Agribusiness & Produce Hub',
    badge: 'Agribusiness & Value Chain',
    tagline: 'Built for farmer sourcing, unit conversions, produce stock, and agribusiness sales',
    itemsLabel: 'Produce & Farm Stock',
    salesLabel: 'Produce & Input Sales',
    unitsLabel: 'kg / Bags / Tonnes / Litres',
    metric1Title: 'Produce Purchased',
    metric1Period: 'total farmer intake value',
    metric2Title: 'Owed to Farmers',
    metric2Period: 'outstanding farmer balances',
    metric3Title: 'Active Advances',
    metric3Period: 'outstanding farmer advances',
    metric4Title: 'Raw vs. Finished Stock',
    metric4Period: 'produce & finished valuation',
    quickActions: [
      { title: 'Buy Produce', description: 'Record farmer harvest delivery', route: '/produce-purchases', icon: 'Wheat' },
      { title: 'Farmers & Suppliers', description: 'Manage farmer profiles & payouts', route: '/suppliers', icon: 'Truck' },
      { title: 'Produce Stock', description: 'Raw produce, inputs & finished goods', route: '/inventory', icon: 'Package' },
      { title: 'Record Sale', description: 'Sell produce or farm inputs', route: '/sales', icon: 'TrendingUp' },
    ],
  },
};

export function isProfessionalServices(businessType?: string | null): boolean {
  if (!businessType) return false;
  const t = businessType.toLowerCase().trim();
  return (
    t === 'professional_services' ||
    t === 'consulting_pro' ||
    t === 'professional' ||
    t === 'services_professional' ||
    t.includes('professional') ||
    t.includes('consult') ||
    t.includes('legal') ||
    t.includes('advisory') ||
    t.includes('accounting')
  );
}

export interface QuickAccessModuleItem {
  label: string;
  description: string;
  iconName: 'FileText' | 'TrendingUp' | 'Users' | 'Briefcase' | 'Clock' | 'Receipt' | 'CreditCard' | 'BarChart3' | 'Utensils' | 'Package' | 'Truck' | 'Wheat' | 'Sprout' | 'Factory';
  route: string;
  color: string;
}

export function getAgriDashboardConfig(
  agriActivities: string[] = [],
  _enabledModules?: Partial<AgriEnabledModules> | null
): {
  config: ArchetypeConfig;
  modules: QuickAccessModuleItem[];
  derivedModules: AgriEnabledModules;
} {
  const derivedModules = deriveAgriModules(agriActivities);
  const config = ARCHETYPE_CONFIGS.agri;

  const processingEnabled = derivedModules.processing || _enabledModules?.processing === true;

  const modules: QuickAccessModuleItem[] = [
    { label: 'Buy Produce', description: 'Record farmer harvest & conversions', iconName: 'Wheat', route: '/produce-purchases', color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
    ...(processingEnabled
      ? [{ label: 'Processing', description: 'Milling runs, yields & unit costs', iconName: 'Factory' as const, route: '/processing', color: 'bg-lime-500/10 text-lime-700 dark:text-lime-400' }]
      : []),
    { label: 'Farmers', description: 'Farmer profiles, crops & payouts', iconName: 'Users', route: '/suppliers', color: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
    { label: 'Produce Stock', description: 'Raw crops, inputs & finished stock', iconName: 'Package', route: '/inventory', color: 'bg-blue-500/10 text-blue-700 dark:text-blue-400' },
    { label: 'Sales', description: 'Sell produce, inputs & goods', iconName: 'TrendingUp', route: '/sales', color: 'bg-teal-500/10 text-teal-700 dark:text-teal-400' },
    { label: 'Invoices', description: 'Buyer & off-taker invoices', iconName: 'FileText', route: '/invoices', color: 'bg-orange-500/10 text-orange-700 dark:text-orange-400' },
    { label: 'Expenses', description: 'Farm, transport & logistics costs', iconName: 'Receipt', route: '/expenses', color: 'bg-red-500/10 text-red-700 dark:text-red-400' },
    { label: 'Buyers', description: 'Off-takers & retail customers', iconName: 'Users', route: '/customers', color: 'bg-violet-500/10 text-violet-700 dark:text-violet-400' },
    { label: 'Reports', description: 'Harvest, stock & margin reports', iconName: 'BarChart3', route: '/reports', color: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400' },
  ];

  return { config, modules, derivedModules };
}

export function getQuickAccessModules(
  businessType?: string | null,
  agriActivities?: string[] | null
): QuickAccessModuleItem[] {
  if (isProfessionalServices(businessType)) {
    return [
      { label: 'Client Invoices', description: 'Bill clients for fees, hours & retainers', iconName: 'FileText', route: '/invoices', color: 'bg-amber-500/10 text-amber-600' },
      { label: 'Billable Fees', description: 'Record consultations, milestones & fees', iconName: 'TrendingUp', route: '/sales', color: 'bg-emerald-500/10 text-emerald-600' },
      { label: 'Client Roster', description: 'Corporate accounts & key contacts', iconName: 'Users', route: '/customers', color: 'bg-violet-500/10 text-violet-600' },
      { label: 'Fee Schedule', description: 'Hourly rates, retainers & service packages', iconName: 'Briefcase', route: '/inventory', color: 'bg-blue-500/10 text-blue-600' },
      { label: 'Staff Timesheets', description: 'Associate billable hours & shift records', iconName: 'Clock', route: '/attendance', color: 'bg-indigo-500/10 text-indigo-600' },
      { label: 'Practice Expenses', description: 'Office overhead & operational disbursements', iconName: 'Receipt', route: '/expenses', color: 'bg-red-500/10 text-red-600' },
      { label: 'Client Receivables', description: 'Client credit lines, retainers & aging bills', iconName: 'CreditCard', route: '/credit', color: 'bg-purple-500/10 text-purple-600' },
      { label: 'Practice Reports', description: 'Billings, revenue & financial performance', iconName: 'BarChart3', route: '/reports', color: 'bg-cyan-500/10 text-cyan-600' },
    ];
  }

  if (isAgriBusiness(businessType, agriActivities)) {
    return getAgriDashboardConfig(agriActivities || []).modules;
  }

  const archetype = getBusinessArchetype(businessType);

  if (archetype === 'food') {
    return [
      { label: 'Take Orders', description: 'Record meal or drink sale', iconName: 'Utensils', route: '/sales', color: 'bg-orange-500/10 text-orange-600' },
      { label: 'Menu & Stock', description: 'Dishes, beverages & recipes', iconName: 'Package', route: '/inventory', color: 'bg-emerald-500/10 text-emerald-600' },
      { label: 'Table Bills', description: 'Create food order invoice', iconName: 'FileText', route: '/invoices', color: 'bg-amber-500/10 text-amber-600' },
      { label: 'Staff Shifts', description: 'Team attendance & timesheets', iconName: 'Users', route: '/attendance', color: 'bg-indigo-500/10 text-indigo-600' },
      { label: 'Diners', description: 'Manage customer accounts', iconName: 'Users', route: '/customers', color: 'bg-violet-500/10 text-violet-600' },
      { label: 'Kitchen Costs', description: 'Track ingredients & supplies', iconName: 'Receipt', route: '/expenses', color: 'bg-red-500/10 text-red-600' },
      { label: 'Food Reports', description: 'Orders & menu analytics', iconName: 'BarChart3', route: '/reports', color: 'bg-cyan-500/10 text-cyan-600' },
      { label: 'Food Suppliers', description: 'Wholesale deliveries & stock', iconName: 'Truck', route: '/suppliers', color: 'bg-blue-500/10 text-blue-600' },
    ];
  }

  if (archetype === 'service') {
    return [
      { label: 'Service Jobs', description: 'Log completed service job', iconName: 'TrendingUp', route: '/sales', color: 'bg-emerald-500/10 text-emerald-600' },
      { label: 'Client Invoices', description: 'Bill client for services', iconName: 'FileText', route: '/invoices', color: 'bg-amber-500/10 text-amber-600' },
      { label: 'Staff Shifts', description: 'Team attendance & shifts', iconName: 'Users', route: '/attendance', color: 'bg-indigo-500/10 text-indigo-600' },
      { label: 'Client Roster', description: 'Customer directory & notes', iconName: 'Users', route: '/customers', color: 'bg-violet-500/10 text-violet-600' },
      { label: 'Service Rates', description: 'Offerings, fees & service catalog', iconName: 'Briefcase', route: '/inventory', color: 'bg-blue-500/10 text-blue-600' },
      { label: 'Job Expenses', description: 'Materials, tools & expenses', iconName: 'Receipt', route: '/expenses', color: 'bg-red-500/10 text-red-600' },
      { label: 'Performance', description: 'Service revenue analytics', iconName: 'BarChart3', route: '/reports', color: 'bg-cyan-500/10 text-cyan-600' },
      { label: 'Vendors', description: 'Parts & supply partners', iconName: 'Truck', route: '/suppliers', color: 'bg-orange-500/10 text-orange-600' },
    ];
  }

  // Retail / Goods default
  return [
    { label: 'Quick Sale', description: 'Record store sale', iconName: 'TrendingUp', route: '/sales', color: 'bg-emerald-500/10 text-emerald-600' },
    { label: 'Products', description: 'Manage stock & catalog', iconName: 'Package', route: '/inventory', color: 'bg-blue-500/10 text-blue-600' },
    { label: 'Invoices', description: 'Customer credit & invoices', iconName: 'FileText', route: '/invoices', color: 'bg-amber-500/10 text-amber-600' },
    { label: 'Staff Shifts', description: 'Shift attendance & hours', iconName: 'Users', route: '/attendance', color: 'bg-indigo-500/10 text-indigo-600' },
    { label: 'Shoppers', description: 'Registered customers', iconName: 'Users', route: '/customers', color: 'bg-violet-500/10 text-violet-600' },
    { label: 'Expenses', description: 'Store operating costs', iconName: 'Receipt', route: '/expenses', color: 'bg-red-500/10 text-red-600' },
    { label: 'Reports', description: 'Sales & profit analytics', iconName: 'BarChart3', route: '/reports', color: 'bg-cyan-500/10 text-cyan-600' },
    { label: 'Suppliers', description: 'Wholesale suppliers', iconName: 'Truck', route: '/suppliers', color: 'bg-orange-500/10 text-orange-600' },
  ];
}

export function getArchetypeConfig(businessType?: string | null): ArchetypeConfig {
  if (isProfessionalServices(businessType)) {
    return {
      archetype: 'service',
      title: 'Professional Services',
      badge: '💼 Professional Services',
      tagline: 'Tailored for client billing, retainers, hourly rates, and professional invoicing',
      itemsLabel: 'Fee Schedule & Rates',
      salesLabel: 'Client Engagements & Retainers',
      unitsLabel: 'Hours / Retainers / Projects',
      metric1Title: 'Fee & Retainer Revenue',
      metric1Period: 'from client engagements',
      metric2Title: 'Billable Engagements',
      metric2Period: 'active projects & retainers',
      metric3Title: 'Active Client Accounts',
      metric3Period: 'corporate client roster',
      metric4Title: 'Outstanding Invoices',
      metric4Period: 'unsettled client receivables',
      quickActions: [
        { title: 'Client Invoice', description: 'Bill client for services & retainers', route: '/invoices', icon: 'FileText' },
        { title: 'Record Billable Fee', description: 'Log consultation or retainer payment', route: '/sales', icon: 'CheckCircle' },
        { title: 'Client Accounts', description: 'Manage corporate client roster', route: '/customers', icon: 'UserPlus' },
        { title: 'Fee Schedule', description: 'Configure hourly rates & packages', route: '/inventory', icon: 'Briefcase' },
      ],
    };
  }

  const archetype = getBusinessArchetype(businessType);
  return ARCHETYPE_CONFIGS[archetype];
}

