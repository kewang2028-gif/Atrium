/**
 * FICTIONAL SAMPLE DATA GENERATOR (development and demos only)
 *
 * Every organization, person, tenant, vendor, address and dollar figure
 * produced here is invented. None of it describes a real company, property,
 * lease or person. The application never imports this file: it only feeds
 * scripts/generate-seed.ts, which writes supabase/seeds/*.sql into a sample
 * organization flagged `is_sample = true`.
 *
 * Deterministic (seeded PRNG, fixed as-of date) so the seed, tests and
 * screenshots always agree. Node runs it directly (type stripping): relative
 * imports only, erasable TypeScript syntax only.
 */
import { contractRentOn, leaseCoversDate } from "../../src/lib/finance/leases.ts";

export const AS_OF = "2026-12-15";
/** Last closed month of actuals. */
export const LAST_CLOSED = "2026-11-01";
export const HISTORY_MONTHS = 24;

/**
 * Local development password for the demo users in supabase/seeds/01_demo_users.sql.
 * Test credential for a local Supabase only: never load that seed file into a
 * hosted or production project.
 */
export const DEMO_PASSWORD = "AtriumDemo!2026";

// ---------------------------------------------------------------------------
// Deterministic helpers
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = () => number;
const between = (r: Rng, min: number, max: number) => min + (max - min) * r();
const intBetween = (r: Rng, min: number, max: number) => Math.floor(between(r, min, max + 1));
function pick<T>(r: Rng, items: readonly T[]): T {
  return items[Math.floor(r() * items.length)] as T;
}
const round = (v: number, step = 1) => Math.round(v / step) * step;
/** Round to cents. */
const money = (v: number) => Math.round(v * 100) / 100;

/** Deterministic, v4-shaped UUID: kind byte + sequence. */
export function sampleId(kind: number, n: number): string {
  return `5a${kind.toString(16).padStart(2, "0")}0000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}
const K = {
  organization: 1, portfolio: 2, property: 3, unit: 4, tenant: 5, lease: 6, glAccount: 7,
  budget: 8, vendor: 9, maintenance: 10, document: 11, statement: 12, user: 13, project: 14,
} as const;

const parse = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
function addMonths(s: string, months: number): string {
  const d = parse(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
}
function addDays(s: string, days: number): string {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
const monthStart = (s: string) => `${s.slice(0, 7)}-01`;
const monthsBetween = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));

/** Dec 2024 .. Nov 2026 */
export const ACTUAL_PERIODS: string[] = Array.from({ length: HISTORY_MONTHS }, (_, i) =>
  addMonths(LAST_CLOSED, i - (HISTORY_MONTHS - 1)),
);
const WINDOW_START = ACTUAL_PERIODS[0]!;
const fiscalPeriods = (fy: number) => Array.from({ length: 12 }, (_, i) => `${fy}-${String(i + 1).padStart(2, "0")}-01`);

// ---------------------------------------------------------------------------
// Row model: plain objects keyed by column name, grouped by table in
// insertion order. scripts/generate-seed.ts turns these into SQL.
// ---------------------------------------------------------------------------
export type Value = string | number | boolean | null;
export type Row = Record<string, Value>;

export interface DemoUser {
  id: string; email: string; fullName: string; title: string; roleKey: string;
}

interface LeaseModel {
  id: string; propertyId: string; tenantId: string; unitIds: string[]; leaseNumber: string;
  leaseType: string; status: string; startDate: string; endDate: string | null;
  moveInDate: string | null; moveOutDate: string | null;
  baseRentMonthly: number; securityDeposit: number; escalationPct: number | null;
  renewalOptionCount: number | null; renewalOptionTermMonths: number | null; renewalNoticeMonths: number | null;
  isRenewal: boolean; previousLeaseId: string | null; tiAllowance: number | null; leasingCommission: number | null;
}

// The same functions the application uses, so seeded receivables, GL rent and
// the rent roll agree by construction.
const occupies = (l: LeaseModel, date: string) => leaseCoversDate(l as Parameters<typeof leaseCoversDate>[0], date);

// ---------------------------------------------------------------------------
// Static definitions (fictional)
// ---------------------------------------------------------------------------
const ORG_ID = sampleId(K.organization, 1);

const USER_DEFS = [
  { name: "Avery Lindqvist", title: "Managing Director", role: "owner" },
  { name: "Jordan Okafor", title: "Head of Asset Management", role: "asset_manager" },
  { name: "Priya Raman", title: "Portfolio Manager", role: "portfolio_manager" },
  { name: "Mateo Alvarez", title: "Regional Property Manager", role: "property_manager" },
  { name: "Hannah Brooks", title: "Property Manager", role: "property_manager" },
  { name: "Samuel Chen", title: "Investment Analyst", role: "analyst" },
  { name: "Grace Whitaker", title: "Investor Relations", role: "viewer" },
];
export const DEMO_USERS: DemoUser[] = USER_DEFS.map((u, i) => ({
  id: sampleId(K.user, i + 1),
  email: `${u.name.toLowerCase().replace(/[^a-z]+/g, ".")}@harborline.example`,
  fullName: u.name,
  title: u.title,
  roleKey: u.role,
}));
const userByName = (name: string) => DEMO_USERS.find((u) => u.fullName === name)!;

const PORTFOLIO_DEFS = [
  { name: "Core Income Fund I", code: "CIF-I", strategy: "core", inception: "2018-03-01", irr: 7.5,
    description: "Stabilized, income-oriented assets across growth markets." },
  { name: "Value-Add Fund II", code: "VAF-II", strategy: "value_add", inception: "2021-07-01", irr: 14.0,
    description: "Repositioning and lease-up opportunities with active business plans." },
  { name: "Sunbelt Residential Venture", code: "SRV", strategy: "core_plus", inception: "2020-01-15", irr: 10.5,
    description: "Joint venture focused on Sunbelt multifamily and neighborhood retail." },
];

type AssetClass = "multifamily" | "retail" | "office";
interface PropertyDef {
  code: string; name: string; assetClass: AssetClass; portfolio: number; address: string; city: string;
  state: string; zip: string; market: string; submarket: string; yearBuilt: number; size: number;
  occupancy: number; rentFactor: number; capRate: number; acquired: string; acqFactor: number; ltv: number;
  plan: string; manager: string; overruns: Partial<Record<string, number>>; description: string;
}

const PROPERTY_DEFS: PropertyDef[] = [
  { code: "LIN-ATX", name: "The Linden at Riverside", assetClass: "multifamily", portfolio: 0,
    address: "2400 Riverside Bend Dr", city: "Austin", state: "TX", zip: "78741", market: "Austin", submarket: "East Riverside",
    yearBuilt: 2016, size: 240, occupancy: 0.95, rentFactor: 1.0, capRate: 0.0525, acquired: "2019-06-14", acqFactor: 0.84,
    ltv: 0.52, plan: "core_hold", manager: "Mateo Alvarez", overruns: { "6200": 1.14 },
    description: "Four-story garden community with resort pool, fitness center and structured parking near the Colorado River trail." },
  { code: "CPP-CLT", name: "Crescent Park Plaza", assetClass: "retail", portfolio: 0,
    address: "8810 Crescent Park Blvd", city: "Charlotte", state: "NC", zip: "28277", market: "Charlotte", submarket: "Ballantyne",
    yearBuilt: 2004, size: 18, occupancy: 0.93, rentFactor: 1.05, capRate: 0.065, acquired: "2018-09-27", acqFactor: 0.92,
    ltv: 0.48, plan: "core_hold", manager: "Hannah Brooks", overruns: {},
    description: "Grocery-anchored neighborhood center with two junior anchors and service-oriented inline shops." },
  { code: "OHP-TPA", name: "One Harbor Point", assetClass: "office", portfolio: 0,
    address: "400 Harbor Point Way", city: "Tampa", state: "FL", zip: "33602", market: "Tampa", submarket: "Downtown",
    yearBuilt: 2009, size: 22, occupancy: 0.86, rentFactor: 1.0, capRate: 0.0725, acquired: "2019-02-08", acqFactor: 1.04,
    ltv: 0.55, plan: "core_hold", manager: "Hannah Brooks", overruns: { "6100": 1.22 },
    description: "Class A waterfront office tower with structured parking and a renovated amenity floor." },
  { code: "ALR-DEN", name: "Alder Row Apartments", assetClass: "multifamily", portfolio: 1,
    address: "1550 Alder Row", city: "Denver", state: "CO", zip: "80205", market: "Denver", submarket: "RiNo",
    yearBuilt: 1998, size: 168, occupancy: 0.91, rentFactor: 0.95, capRate: 0.055, acquired: "2022-04-19", acqFactor: 0.93,
    ltv: 0.6, plan: "value_add", manager: "Mateo Alvarez", overruns: { "6100": 1.18, "6600": 1.25 },
    description: "Walk-up community undergoing interior renovations and amenity upgrades." },
  { code: "NFX-CMH", name: "Northfield Exchange", assetClass: "office", portfolio: 1,
    address: "275 Northfield Pkwy", city: "Columbus", state: "OH", zip: "43219", market: "Columbus", submarket: "Easton",
    yearBuilt: 2001, size: 28, occupancy: 0.79, rentFactor: 0.82, capRate: 0.0775, acquired: "2021-11-03", acqFactor: 1.02,
    ltv: 0.58, plan: "repositioning", manager: "Hannah Brooks", overruns: { "6200": 1.11 },
    description: "Suburban office campus being repositioned with spec suites and a new lobby." },
  { code: "WMC-PHX", name: "Westgate Market Center", assetClass: "retail", portfolio: 1,
    address: "6120 W Market Center Dr", city: "Phoenix", state: "AZ", zip: "85031", market: "Phoenix", submarket: "West Valley",
    yearBuilt: 1996, size: 24, occupancy: 0.88, rentFactor: 0.9, capRate: 0.07, acquired: "2022-08-30", acqFactor: 0.9,
    ltv: 0.57, plan: "value_add", manager: "Mateo Alvarez", overruns: { "6150": 1.16 },
    description: "Community center with a facade refresh underway and pad sites available." },
  { code: "CYL-RDU", name: "Cypress Landing", assetClass: "multifamily", portfolio: 2,
    address: "3301 Cypress Landing Ct", city: "Raleigh", state: "NC", zip: "27612", market: "Raleigh-Durham", submarket: "North Hills",
    yearBuilt: 2019, size: 196, occupancy: 0.96, rentFactor: 0.97, capRate: 0.051, acquired: "2020-03-12", acqFactor: 0.8,
    ltv: 0.5, plan: "core_hold", manager: "Mateo Alvarez", overruns: {},
    description: "Newer-vintage mid-rise community with ground-floor amenity space." },
  { code: "CPL-BNA", name: "Copperline Lofts", assetClass: "multifamily", portfolio: 2,
    address: "910 Copperline Ave", city: "Nashville", state: "TN", zip: "37203", market: "Nashville", submarket: "The Gulch",
    yearBuilt: 2014, size: 132, occupancy: 0.94, rentFactor: 1.08, capRate: 0.052, acquired: "2020-10-22", acqFactor: 0.86,
    ltv: 0.54, plan: "core_hold", manager: "Hannah Brooks", overruns: { "6010": 1.09 },
    description: "Urban loft conversion with rooftop deck and street-level retail frontage." },
  { code: "MSQ-ATL", name: "Magnolia Square", assetClass: "retail", portfolio: 2,
    address: "1475 Magnolia Square Rd", city: "Atlanta", state: "GA", zip: "30324", market: "Atlanta", submarket: "Buckhead",
    yearBuilt: 2011, size: 14, occupancy: 0.95, rentFactor: 1.1, capRate: 0.0625, acquired: "2021-05-17", acqFactor: 0.95,
    ltv: 0.5, plan: "core_hold", manager: "Hannah Brooks", overruns: {},
    description: "Lifestyle-oriented neighborhood center with restaurants and specialty retail." },
];

/** GL chart. Every account maps to a standardized category. */
const GL_DEFS = [
  { n: "4000", name: "Gross Potential Rent", type: "income", cat: "gross_potential_rent", ac: null },
  { n: "4010", name: "Loss to Lease", type: "income", cat: "loss_to_lease", ac: null },
  { n: "4020", name: "Vacancy Loss", type: "income", cat: "vacancy_loss", ac: null },
  { n: "4030", name: "Concessions", type: "income", cat: "concessions", ac: "multifamily" },
  { n: "4040", name: "Bad Debt", type: "income", cat: "bad_debt", ac: null },
  { n: "4100", name: "Expense Recoveries (CAM, Tax, Insurance)", type: "income", cat: "expense_recoveries", ac: null },
  { n: "4150", name: "Percentage Rent", type: "income", cat: "percentage_rent", ac: "retail" },
  { n: "4200", name: "Parking Income", type: "income", cat: "parking_income", ac: null },
  { n: "4300", name: "Other Income", type: "income", cat: "other_income", ac: null },
  { n: "6010", name: "Payroll & Benefits", type: "expense", cat: "payroll", ac: null },
  { n: "6100", name: "Repairs & Maintenance", type: "expense", cat: "repairs_maintenance", ac: null },
  { n: "6150", name: "Contract Services", type: "expense", cat: "contract_services", ac: null },
  { n: "6200", name: "Utilities", type: "expense", cat: "utilities", ac: null },
  { n: "6300", name: "Real Estate Taxes", type: "expense", cat: "real_estate_taxes", ac: null },
  { n: "6350", name: "Insurance", type: "expense", cat: "insurance", ac: null },
  { n: "6400", name: "Management Fees", type: "expense", cat: "management_fees", ac: null },
  { n: "6500", name: "General & Administrative", type: "expense", cat: "general_admin", ac: null },
  { n: "6600", name: "Marketing & Leasing", type: "expense", cat: "marketing_leasing", ac: null },
  { n: "6700", name: "Turnover & Make-Ready", type: "expense", cat: "turnover", ac: "multifamily" },
  { n: "6900", name: "Other Operating Expenses", type: "expense", cat: "other_operating", ac: null },
  { n: "7100", name: "Capital Expenditures", type: "expense", cat: "capital_expenditures", ac: null },
  { n: "7200", name: "Tenant Improvements", type: "expense", cat: "tenant_improvements", ac: null },
  { n: "7300", name: "Leasing Commissions", type: "expense", cat: "leasing_commissions", ac: null },
] as const;

const FIRST = ["Alex", "Bailey", "Cameron", "Dakota", "Elliot", "Finley", "Gray", "Harper", "Indigo", "Jamie", "Kai", "Logan",
  "Morgan", "Noel", "Oakley", "Parker", "Quinn", "Riley", "Sage", "Taylor", "Umi", "Val", "Wren", "Xen", "Yael", "Zion",
  "Arden", "Blair", "Casey", "Drew", "Emery", "Frankie", "Hayden", "Jules", "Kendall", "Lane", "Marlow", "Nico", "Remy", "Shay"];
const LAST = ["Abernathy", "Bellweather", "Castellan", "Dunmore", "Everly", "Fairchild", "Galloway", "Hollis", "Ingram", "Juniper",
  "Kestrel", "Langford", "Merriweather", "Northcott", "Ollander", "Pemberton", "Quimby", "Redgrave", "Stanhope", "Thornbury",
  "Upton", "Vantreese", "Winslow", "Yarrow", "Ashcombe", "Brightman", "Coldwell", "Dovecote", "Elsworth", "Fenwick", "Greaves",
  "Holloway", "Ivers", "Jessop", "Kinsley", "Lockridge", "Marchetti", "Navarre", "Osgood", "Pryor"];

const RETAIL_ANCHORS = [
  { name: "FreshField Market", industry: "Grocery", salesPsf: 520, reports: true },
  { name: "Hearthstone Home Goods", industry: "Home furnishings", salesPsf: 165, reports: true },
  { name: "Pinnacle Fitness Club", industry: "Fitness", salesPsf: 0, reports: false },
];
const RETAIL_JUNIORS = [
  { name: "Bluebird Pharmacy", industry: "Pharmacy", salesPsf: 610, reports: true },
  { name: "Trailhead Outfitters", industry: "Sporting goods", salesPsf: 210, reports: true },
  { name: "Petal & Paw Pet Supply", industry: "Pet supplies", salesPsf: 230, reports: true },
  { name: "Lumen Cinema Lounge", industry: "Entertainment", salesPsf: 140, reports: false },
  { name: "Northgate Discount Apparel", industry: "Apparel", salesPsf: 180, reports: true },
  { name: "Brightside Dollar & More", industry: "Discount retail", salesPsf: 160, reports: true },
];
const RETAIL_PREFIX = ["Juniper", "Copper Kettle", "Saffron", "Ironwood", "Lakeshore", "Redfern", "Silverline", "Oakmont", "Harbor",
  "Granite", "Willow", "Maple Street", "Sundial", "Cobalt", "Driftwood", "Evergreen", "Foxglove", "Golden Hour", "Hillcrest",
  "Indigo", "Kingfisher", "Larkspur"];
const RETAIL_TYPE = [
  { suffix: "Café", industry: "Restaurant", salesPsf: 480 }, { suffix: "Nail Studio", industry: "Personal services", salesPsf: 260 },
  { suffix: "Dental Group", industry: "Medical", salesPsf: 0 }, { suffix: "Mattress Co.", industry: "Home furnishings", salesPsf: 310 },
  { suffix: "Wireless", industry: "Telecom retail", salesPsf: 540 }, { suffix: "Taqueria", industry: "Restaurant", salesPsf: 520 },
  { suffix: "Dry Cleaners", industry: "Personal services", salesPsf: 190 }, { suffix: "Eye Care", industry: "Medical", salesPsf: 0 },
  { suffix: "Tea House", industry: "Restaurant", salesPsf: 410 }, { suffix: "Tax & Accounting", industry: "Professional services", salesPsf: 0 },
  { suffix: "Barber Co.", industry: "Personal services", salesPsf: 230 }, { suffix: "Yoga Studio", industry: "Fitness", salesPsf: 0 },
];
const OFFICE_PREFIX = ["Northpoint", "Summit Ridge", "Clearwater", "Blackstone Lane", "Meridian Row", "Keystone", "Brightwater",
  "Cedar & Pine", "Halcyon", "Lattice", "Parallax", "Quarry Hill", "Riverstone", "Sterling Oak", "Tidewater", "Vantage Point",
  "Westbrook", "Alder", "Beacon Hill", "Crestline"];
const OFFICE_TYPE = [
  { suffix: "Analytics", industry: "Technology" }, { suffix: "Law Partners LLP", industry: "Legal" },
  { suffix: "Insurance Agency", industry: "Insurance" }, { suffix: "Engineering Group", industry: "Engineering" },
  { suffix: "Wealth Advisors", industry: "Financial services" }, { suffix: "Health Partners", industry: "Healthcare" },
  { suffix: "Software", industry: "Technology" }, { suffix: "Architects", industry: "Architecture" },
  { suffix: "Staffing Solutions", industry: "Staffing" }, { suffix: "Logistics", industry: "Logistics" },
];

const VENDOR_DEFS = [
  { name: "Polar Peak Mechanical", category: "HVAC", contact: "Reese Calder", classes: ["multifamily", "retail", "office"] },
  { name: "Clearline Plumbing Co.", category: "Plumbing", contact: "Morgan Tate", classes: ["multifamily", "retail", "office"] },
  { name: "Greenway Grounds", category: "Landscaping", contact: "Elena Voss", classes: ["multifamily", "retail"] },
  { name: "Sparkle Pro Janitorial", category: "Janitorial", contact: "Devon Hart", classes: ["office", "retail"] },
  { name: "Voltwise Electric", category: "Electrical", contact: "Sam Ortega", classes: ["multifamily", "retail", "office"] },
  { name: "Sentinel Patrol Services", category: "Security", contact: "Chris Bauer", classes: ["retail", "office"] },
  { name: "Summit Roofing & Exteriors", category: "Roofing", contact: "Lee Marsh", classes: ["multifamily", "retail", "office"] },
  { name: "Liftworks Elevator", category: "Elevator", contact: "Pat Kimura", classes: ["office", "multifamily"] },
  { name: "Crestview Painting", category: "Painting", contact: "Jo Delgado", classes: ["multifamily", "office"] },
  { name: "Ironclad Fire & Life Safety", category: "Fire safety", contact: "Ari Novak", classes: ["multifamily", "retail", "office"] },
  { name: "Brightpath Paving", category: "Paving", contact: "Toni Reyes", classes: ["retail", "multifamily"] },
  { name: "PestAway Solutions", category: "Pest control", contact: "Robin Ellis", classes: ["multifamily", "retail"] },
  { name: "Keystone General Contracting", category: "General contractor", contact: "Dale Mercer", classes: ["multifamily", "retail", "office"] },
  { name: "Aqua Clear Pool Care", category: "Pool service", contact: "Kim Saito", classes: ["multifamily"] },
];

/** Work order category -> vendor trade that handles it. */
const TRADE_FOR_CATEGORY: Record<string, string> = {
  HVAC: "HVAC", Plumbing: "Plumbing", Electrical: "Electrical", Roofing: "Roofing", Elevator: "Elevator",
  "Life safety": "Fire safety", "Access control": "Security", Landscaping: "Landscaping", Paving: "Paving",
  Parking: "Paving", Turnover: "Painting", Exterior: "Painting", Janitorial: "Janitorial", "Pest control": "Pest control",
  Amenities: "General contractor", Appliance: "General contractor", General: "General contractor",
};

const MAINTENANCE_TEMPLATES: Record<AssetClass, Array<{ title: string; category: string }>> = {
  multifamily: [
    { title: "Dishwasher not draining", category: "Appliance" }, { title: "AC not cooling", category: "HVAC" },
    { title: "Leaking kitchen faucet", category: "Plumbing" }, { title: "Garbage disposal jammed", category: "Appliance" },
    { title: "Smoke detector chirping", category: "Life safety" }, { title: "Make-ready: paint and carpet", category: "Turnover" },
    { title: "Pool gate latch broken", category: "Amenities" }, { title: "Water heater leak", category: "Plumbing" },
    { title: "Parking lot light out", category: "Electrical" }, { title: "Clubhouse door closer", category: "General" },
  ],
  retail: [
    { title: "Storefront door won't lock", category: "General" }, { title: "Rooftop unit failure", category: "HVAC" },
    { title: "Parking lot pothole repair", category: "Paving" }, { title: "Pylon sign lighting out", category: "Electrical" },
    { title: "Grease trap service", category: "Plumbing" }, { title: "Graffiti removal, east elevation", category: "Exterior" },
    { title: "Roof leak above suite", category: "Roofing" }, { title: "Irrigation line break", category: "Landscaping" },
  ],
  office: [
    { title: "Elevator out of service", category: "Elevator" }, { title: "Conference room too warm", category: "HVAC" },
    { title: "Restroom fixture leak", category: "Plumbing" }, { title: "Badge reader offline, lobby", category: "Access control" },
    { title: "Ceiling tile water stain", category: "General" }, { title: "Lighting retrofit, floor 3", category: "Electrical" },
    { title: "Fire alarm panel trouble signal", category: "Life safety" }, { title: "Garage gate arm damaged", category: "Parking" },
  ],
};

const CAPEX_TEMPLATES: Record<AssetClass, Array<{ name: string; description: string; budget: number; category?: string }>> = {
  multifamily: [
    { name: "Unit interior renovations", description: "Kitchen and bath upgrades on turnover: quartz counters, LVP flooring, fixtures.", budget: 1_150_000 },
    { name: "Clubhouse and fitness modernization", description: "Reconfigure leasing office, expand fitness center, new furniture.", budget: 420_000 },
    { name: "Roof replacement, Building B", description: "Full tear-off and TPO replacement with 20-year warranty.", budget: 365_000 },
    { name: "Parking lot resurfacing", description: "Mill and overlay, restriping and ADA upgrades.", budget: 185_000 },
  ],
  retail: [
    { name: "Facade refresh", description: "New storefront canopies, paint and lighting along the main elevation.", budget: 780_000 },
    { name: "Parking lot reseal and restripe", description: "Crack fill, seal coat and restriping of the full field.", budget: 140_000 },
    { name: "Rooftop unit replacements", description: "Replace six end-of-life RTUs serving inline suites.", budget: 260_000 },
    { name: "Pylon sign upgrade", description: "LED retrofit and new tenant panels on both pylons.", budget: 95_000 },
  ],
  office: [
    { name: "Lobby renovation", description: "New finishes, lighting, reception desk and touchless entry.", budget: 1_250_000 },
    { name: "Elevator modernization", description: "Controller and cab upgrades on all passenger cars.", budget: 960_000 },
    { name: "Spec suite build-out, floor 4", description: "Move-in-ready spec suites to accelerate lease-up.", budget: 540_000, category: "tenant_improvements" },
    { name: "Building automation controls upgrade", description: "Replace legacy BAS with cloud-connected controls.", budget: 310_000 },
  ],
};

// ---------------------------------------------------------------------------
// Unit specs
// ---------------------------------------------------------------------------
type Tier = "anchor" | "junior" | "inline" | "office" | "residential";
interface UnitSpec {
  number: string; floor: string; floorPlan: string | null; bedrooms: number | null; bathrooms: number | null;
  sf: number; marketRent: number; tier: Tier;
}

function buildUnitSpecs(def: PropertyDef, r: Rng): UnitSpec[] {
  const specs: UnitSpec[] = [];
  if (def.assetClass === "multifamily") {
    const plans = [
      { plan: "S1", beds: 0, baths: 1, sf: 545, factor: 0.78, weight: 0.1 },
      { plan: "A1", beds: 1, baths: 1, sf: 735, factor: 0.92, weight: 0.45 },
      { plan: "B1", beds: 2, baths: 2, sf: 1085, factor: 1.2, weight: 0.35 },
      { plan: "C1", beds: 3, baths: 2, sf: 1320, factor: 1.45, weight: 0.1 },
    ];
    const baseRent = 1650 * def.rentFactor;
    for (let i = 0; i < def.size; i++) {
      const roll = r();
      let acc = 0;
      let plan = plans[0]!;
      for (const p of plans) { acc += p.weight; if (roll <= acc) { plan = p; break; } }
      const building = String.fromCharCode(65 + Math.floor(i / 60));
      const within = i % 60;
      const floor = Math.floor(within / 20) + 1;
      specs.push({
        number: `${building}-${floor}${String((within % 20) + 1).padStart(2, "0")}`, floor: String(floor),
        floorPlan: plan.plan, bedrooms: plan.beds, bathrooms: plan.baths, sf: plan.sf + intBetween(r, -25, 25),
        marketRent: round(baseRent * plan.factor * between(r, 0.97, 1.04), 5), tier: "residential",
      });
    }
  } else if (def.assetClass === "retail") {
    for (let i = 0; i < def.size; i++) {
      const tier: Tier = i === 0 ? "anchor" : i <= 2 ? "junior" : "inline";
      const sf = tier === "anchor" ? round(between(r, 26000, 42000), 100)
        : tier === "junior" ? round(between(r, 8000, 15000), 100) : round(between(r, 1200, 4600), 50);
      const psf = (tier === "anchor" ? 14 : tier === "junior" ? 20 : 32) * def.rentFactor * between(r, 0.94, 1.06);
      specs.push({ number: String(100 + i * 10), floor: "1", floorPlan: null, bedrooms: null, bathrooms: null, sf, marketRent: money((sf * psf) / 12), tier });
    }
  } else {
    let made = 0;
    for (let f = 2; made < def.size && f < 20; f++) {
      const perFloor = f === 2 ? 2 : Math.min(3, def.size - made);
      for (let s = 0; s < perFloor && made < def.size; s++) {
        const sf = perFloor === 1 ? round(between(r, 18000, 24000), 100) : round(between(r, 2800, 12500), 50);
        const psf = 34 * def.rentFactor * between(r, 0.95, 1.06) * (1 + (f - 2) * 0.006);
        // Suites 210, 220, 230 on floor 2, 310, 320 … on floor 3.
        specs.push({ number: `${f}${String((s + 1) * 10).padStart(2, "0")}`, floor: String(f), floorPlan: null, bedrooms: null, bathrooms: null, sf, marketRent: money((sf * psf) / 12), tier: "office" });
        made++;
      }
    }
  }
  return specs;
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------
export interface SampleDataset {
  organizationId: string;
  tables: Array<{ table: string; rows: Row[] }>;
  users: DemoUser[];
  counts: Record<string, number>;
}

function generate(): SampleDataset {
  const T: Record<string, Row[]> = {};
  const push = (table: string, row: Row) => { (T[table] ??= []).push(row); };

  push("organizations", {
    id: ORG_ID, name: "Harborline Capital Partners", slug: "harborline-capital",
    legal_name: "Harborline Capital Partners, LLC (fictional)", base_currency: "USD",
    fiscal_year_start_month: 1, timezone: "America/New_York", is_sample: true,
  });

  for (const u of DEMO_USERS) {
    push("organization_members", { organization_id: ORG_ID, user_id: u.id, role_key: u.roleKey });
  }

  const portfolioIds = PORTFOLIO_DEFS.map((p, i) => {
    const id = sampleId(K.portfolio, i + 1);
    push("portfolios", { id, organization_id: ORG_ID, name: p.name, code: p.code, description: p.description,
      strategy: p.strategy, inception_date: p.inception, target_irr_pct: p.irr });
    return id;
  });

  const glId: Record<string, string> = {};
  GL_DEFS.forEach((g, i) => {
    const id = sampleId(K.glAccount, i + 1);
    glId[g.n] = id;
    push("gl_accounts", { id, organization_id: ORG_ID, account_number: g.n, name: g.name, account_type: g.type,
      category: g.cat, asset_class: g.ac, sort_order: (i + 1) * 10 });
  });

  const vendorIds: string[] = [];
  VENDOR_DEFS.forEach((v, i) => {
    const r = mulberry32(9000 + i);
    const id = sampleId(K.vendor, i + 1);
    vendorIds.push(id);
    const hasContract = r() < 0.75;
    const cStart = hasContract ? addMonths("2025-01-01", intBetween(r, 0, 18)) : null;
    push("vendors", {
      id, organization_id: ORG_ID, name: v.name, category: v.category, contact_name: v.contact,
      email: `service@${v.name.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
      phone: `(555) 01${String(10 + i).padStart(2, "0")}-${intBetween(r, 1000, 9999)}`,
      address: `${intBetween(r, 100, 9999)} Commerce Way, Suite ${intBetween(r, 100, 400)}`,
      insurance_expires_on: addDays(AS_OF, intBetween(r, -20, 330)), status: "active",
      contract_start_date: cStart,
      contract_end_date: cStart ? addDays(addMonths(cStart, pick(r, [12, 24, 36])), -1) : null,
      contract_amount: hasContract ? round(between(r, 18000, 240000), 500) : null,
      contract_terms: hasContract ? pick(r, ["Net 30; monthly service visits", "Net 45; quarterly preventive maintenance", "Net 30; on-call with 4-hour emergency response", "Net 30; fixed annual fee billed monthly"]) : null,
    });
  });

  let unitSeq = 0, tenantSeq = 0, leaseSeq = 0, budgetSeq = 0, mrSeq = 0, stmtSeq = 0, projectSeq = 0;
  const usedNames = new Set<string>();
  const nationalTenants = new Map<string, string>();

  const residentTenant = (r: Rng): string => {
    tenantSeq++;
    const id = sampleId(K.tenant, tenantSeq);
    const first = pick(r, FIRST);
    const last = pick(r, LAST);
    push("tenants", {
      id, organization_id: ORG_ID, tenant_type: "resident", display_name: `${first} ${last}`, legal_name: null,
      contact_first_name: first, contact_last_name: last, email: `${first}.${last}${tenantSeq}`.toLowerCase() + "@resident.example",
      phone: `(555) 01${intBetween(r, 10, 99)}-${intBetween(r, 1000, 9999)}`, industry: null, notes: null,
    });
    return id;
  };
  const commercialTenant = (r: Rng, assetClass: AssetClass, tier: Tier): { id: string; salesPsf: number; reports: boolean } => {
    for (let attempt = 0; attempt < 300; attempt++) {
      let c: { name: string; industry: string; salesPsf: number; reports: boolean };
      if (tier === "anchor") c = pick(r, RETAIL_ANCHORS);
      else if (tier === "junior") c = pick(r, RETAIL_JUNIORS);
      else if (assetClass === "retail") {
        const t = pick(r, RETAIL_TYPE);
        c = { name: `${pick(r, RETAIL_PREFIX)} ${t.suffix}`, industry: t.industry, salesPsf: t.salesPsf, reports: t.salesPsf > 0 && r() < 0.6 };
      } else {
        const t = pick(r, OFFICE_TYPE);
        c = { name: `${pick(r, OFFICE_PREFIX)} ${t.suffix}`, industry: t.industry, salesPsf: 0, reports: false };
      }
      const national = tier === "anchor" || tier === "junior";
      if (national && nationalTenants.has(c.name)) return { id: nationalTenants.get(c.name)!, salesPsf: c.salesPsf, reports: c.reports };
      if (!national && usedNames.has(c.name)) continue;
      usedNames.add(c.name);
      tenantSeq++;
      const id = sampleId(K.tenant, tenantSeq);
      const first = pick(r, FIRST);
      const last = pick(r, LAST);
      push("tenants", {
        id, organization_id: ORG_ID, tenant_type: "commercial", display_name: c.name, legal_name: `${c.name}, LLC (fictional)`,
        contact_first_name: first, contact_last_name: last, email: `leasing@${c.name.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
        phone: `(555) 01${intBetween(r, 10, 99)}-${intBetween(r, 1000, 9999)}`, industry: c.industry, notes: null,
      });
      if (national) nationalTenants.set(c.name, id);
      return { id, salesPsf: c.salesPsf, reports: c.reports };
    }
    throw new Error("Ran out of fictional tenant names");
  };

  const allLeases: LeaseModel[] = [];
  const glRecords: Row[] = [];

  PROPERTY_DEFS.forEach((def, pIndex) => {
    const r = mulberry32(1000 + pIndex * 97);
    const propertyId = sampleId(K.property, pIndex + 1);
    const isMF = def.assetClass === "multifamily";
    const growth = isMF ? 0.032 : 0.02;
    const specs = buildUnitSpecs(def, r);
    const propertyLeases: LeaseModel[] = [];
    const units: Array<{ id: string; spec: UnitSpec; status: string }> = [];
    const salesByLease = new Map<string, { salesPsf: number; sf: number }>();
    let leaseNo = 0;

    const newLease = (partial: Omit<LeaseModel, "id" | "propertyId" | "leaseNumber">): LeaseModel => {
      leaseSeq++;
      leaseNo++;
      const l: LeaseModel = { id: sampleId(K.lease, leaseSeq), propertyId, leaseNumber: `${def.code}-L${String(leaseNo).padStart(4, "0")}`, ...partial };
      propertyLeases.push(l);
      return l;
    };
    /** Market rent at a date, deflated back from today's market. */
    const marketAt = (spec: UnitSpec, date: string) => spec.marketRent * (1 - (growth * Math.max(0, monthsBetween(date, AS_OF))) / 12);

    specs.forEach((spec, uIndex) => {
      unitSeq++;
      const unitId = sampleId(K.unit, unitSeq);
      let status = r() < def.occupancy ? "occupied" : "vacant";
      if (isMF && uIndex === 0) status = "model";
      if (isMF && status === "vacant" && r() < 0.15) status = "down";
      if (!isMF && spec.tier === "anchor") status = "occupied";

      if (isMF) {
        // Build the unit's lease chain backwards from today until the history window is covered.
        let tenantId: string | null = null;
        let chainEnd: string | null = null; // day before the next (later) lease starts
        let next: LeaseModel | null = null;
        if (status === "occupied") {
          const term = pick(r, [12, 12, 12, 13, 15]);
          let start = addMonths(monthStart(AS_OF), -intBetween(r, 0, term - 1));
          let leaseStatus = "active";
          if (r() < 0.04) { leaseStatus = "month_to_month"; start = addMonths(start, -12); }
          const end = addDays(addMonths(start, term), -1);
          const current = marketAt(spec, start) * between(r, 0.93, 1.01);
          tenantId = residentTenant(r);
          next = newLease({
            tenantId, unitIds: [unitId], leaseType: "residential", status: leaseStatus, startDate: start, endDate: end,
            moveInDate: start, moveOutDate: null, baseRentMonthly: round(current, 5), securityDeposit: pick(r, [500, 750, round(current, 5)]),
            escalationPct: null, renewalOptionCount: null, renewalOptionTermMonths: null, renewalNoticeMonths: null,
            isRenewal: false, previousLeaseId: null, tiAllowance: null, leasingCommission: null,
          });
          if (leaseStatus === "active" && end <= addDays(AS_OF, 60) && r() < 0.35) status = "notice";
          chainEnd = addDays(start, -1);
        } else if (status !== "model") {
          // Vacant or down: the last resident moved out a while ago.
          chainEnd = addDays(monthStart(AS_OF), -intBetween(r, 10, status === "down" ? 130 : 95));
        }
        let guard = 0;
        while (chainEnd && chainEnd >= WINDOW_START && guard++ < 6) {
          const renew = next !== null && r() < 0.5;
          const end = renew ? chainEnd : addDays(chainEnd, -intBetween(r, 0, 40));
          const start = addMonths(addDays(end, 1), -12);
          const prevTenant = renew && tenantId ? tenantId : residentTenant(r);
          const rent = round(marketAt(spec, start) * between(r, 0.93, 1.0), 5);
          const prior = newLease({
            tenantId: prevTenant, unitIds: [unitId], leaseType: "residential", status: "expired", startDate: start, endDate: end,
            moveInDate: start, moveOutDate: renew ? null : end, baseRentMonthly: rent, securityDeposit: pick(r, [500, 750]),
            escalationPct: null, renewalOptionCount: null, renewalOptionTermMonths: null, renewalNoticeMonths: null,
            isRenewal: false, previousLeaseId: null, tiAllowance: null, leasingCommission: null,
          });
          if (renew && next) { next.isRenewal = true; next.previousLeaseId = prior.id; }
          next = prior;
          tenantId = prevTenant;
          chainEnd = addDays(start, -1);
        }
      } else {
        // Commercial suites
        let currentStart: string | null = null;
        if (status === "occupied") {
          const t = commercialTenant(r, def.assetClass, spec.tier);
          const termYears = spec.tier === "anchor" ? 15 : spec.tier === "junior" ? 10 : intBetween(r, 3, 10);
          const lastStart = addMonths(AS_OF, -1);
          const earliest = addMonths(AS_OF, -(termYears * 12) + 1);
          const span = Math.max(1, monthsBetween(earliest, lastStart));
          const start = monthStart(addMonths(earliest, intBetween(r, 0, span)));
          const end = addDays(addMonths(start, termYears * 12), -1);
          const esc = def.assetClass === "retail" ? 3 : pick(r, [2.5, 3, 3]);
          const yearsIn = Math.floor(monthsBetween(start, AS_OF) / 12);
          const currentRent = spec.marketRent * between(r, 0.86, 1.0) / Math.pow(1.025, yearsIn) * Math.pow(1 + esc / 100, yearsIn);
          const starting = money(currentRent / Math.pow(1 + esc / 100, yearsIn));
          const recent = start >= WINDOW_START;
          const totalRent5y = starting * 12 * Math.min(termYears, 5);
          const opts = spec.tier === "anchor" ? [4, 60] : spec.tier === "junior" ? [2, 60]
            : r() < (def.assetClass === "office" ? 0.6 : 0.5) ? [pick(r, [1, 2]), 60] : null;
          const l = newLease({
            tenantId: t.id, unitIds: [unitId], leaseType: def.assetClass === "retail" ? "nnn" : pick(r, ["modified_gross", "gross", "modified_gross"]),
            status: "active", startDate: start, endDate: end, moveInDate: start, moveOutDate: null,
            baseRentMonthly: starting, securityDeposit: money(starting * 2), escalationPct: esc,
            renewalOptionCount: opts ? opts[0]! : 0, renewalOptionTermMonths: opts ? opts[1]! : null,
            renewalNoticeMonths: opts ? pick(r, [6, 9, 12]) : null, isRenewal: false, previousLeaseId: null,
            tiAllowance: def.assetClass === "office" && recent ? round(spec.sf * between(r, 28, 62), 100) : null,
            leasingCommission: def.assetClass !== "multifamily" && recent ? round(totalRent5y * between(r, 0.04, 0.06), 100) : null,
          });
          if (t.reports && t.salesPsf > 0) salesByLease.set(l.id, { salesPsf: t.salesPsf * between(r, 0.85, 1.15), sf: spec.sf });
          currentStart = start;
        }
        // A prior tenant if the suite turned over (or went vacant) inside the window.
        const priorEnd = currentStart ? addDays(currentStart, -intBetween(r, 30, 240))
          : addDays(monthStart(AS_OF), -intBetween(r, 60, 540));
        if (priorEnd >= WINDOW_START && spec.tier !== "anchor") {
          const t = commercialTenant(r, def.assetClass, spec.tier === "junior" ? "inline" : spec.tier);
          const termYears = intBetween(r, 3, 7);
          const start = monthStart(addMonths(priorEnd, -(termYears * 12) + 1));
          newLease({
            tenantId: t.id, unitIds: [unitId], leaseType: def.assetClass === "retail" ? "nnn" : "modified_gross",
            status: "expired", startDate: start, endDate: priorEnd, moveInDate: start, moveOutDate: priorEnd,
            baseRentMonthly: money(spec.marketRent * 0.88 / Math.pow(1.025, Math.floor(monthsBetween(start, AS_OF) / 12))),
            securityDeposit: 0, escalationPct: def.assetClass === "retail" ? 3 : 2.5,
            renewalOptionCount: 0, renewalOptionTermMonths: null, renewalNoticeMonths: null, isRenewal: false,
            previousLeaseId: null, tiAllowance: null, leasingCommission: null,
          });
        }
      }
      units.push({ id: unitId, spec, status });
    });

    // Units
    for (const u of units) {
      push("units", {
        id: u.id, organization_id: ORG_ID, property_id: propertyId, unit_number: u.spec.number,
        space_type: isMF ? "residential_unit" : "commercial_suite", floor: u.spec.floor, floor_plan: u.spec.floorPlan,
        bedrooms: u.spec.bedrooms, bathrooms: u.spec.bathrooms, rentable_sf: u.spec.sf, market_rent: u.spec.marketRent, status: u.status,
      });
    }
    allLeases.push(...propertyLeases);

    const rentableSf = units.reduce((s, u) => s + u.spec.sf, 0);
    const unitsN = units.length;
    const unitById = new Map(units.map((u) => [u.id, u]));

    /** Physical occupancy and contract rent on a date, from the lease records. */
    const snapshot = (date: string) => {
      let occUnits = 0, occSf = 0, contract = 0;
      for (const l of propertyLeases) {
        if (!occupies(l, date)) continue;
        for (const uid of l.unitIds) {
          const u = unitById.get(uid)!;
          occUnits++;
          occSf += u.spec.sf;
        }
        contract += contractRentOn(l, date);
      }
      return { occ: isMF ? occUnits / unitsN : occSf / rentableSf, contract };
    };

    // ---- Financial model -----------------------------------------------
    const annualOpex: Record<string, number> = isMF
      ? { "6010": 1650 * unitsN, "6100": 950 * unitsN, "6150": 460 * unitsN, "6200": 1150 * unitsN,
          "6300": 2350 * unitsN * def.rentFactor, "6350": 680 * unitsN, "6500": 360 * unitsN, "6600": 260 * unitsN, "6700": 420 * unitsN }
      : def.assetClass === "office"
        ? { "6010": 1.1 * rentableSf, "6100": 0.9 * rentableSf, "6150": 1.6 * rentableSf, "6200": 2.2 * rentableSf,
            "6300": 2.8 * rentableSf * def.rentFactor, "6350": 0.45 * rentableSf, "6500": 0.35 * rentableSf, "6600": 0.18 * rentableSf }
        : { "6010": 0.35 * rentableSf, "6100": 0.6 * rentableSf, "6150": 0.9 * rentableSf, "6200": 0.5 * rentableSf,
            "6300": 2.1 * rentableSf * def.rentFactor, "6350": 0.35 * rentableSf, "6500": 0.25 * rentableSf, "6600": 0.2 * rentableSf };
    const utilitySeason = [1.15, 1.1, 1.0, 0.9, 0.95, 1.1, 1.25, 1.25, 1.05, 0.9, 0.95, 1.1];
    const mgmtRate = def.assetClass === "retail" ? 0.035 : 0.03;
    const recoverable = ["6100", "6150", "6200", "6300", "6350"];
    const marketTotal = units.reduce((s, u) => s + u.spec.marketRent, 0);
    const opexGrowth = 0.03;

    /** Monthly amounts by GL account. r = null gives the unbiased budget expectation. */
    const model = (period: string, rr: Rng | null, occOverride?: number): Record<string, number> => {
      const back = monthsBetween(period, LAST_CLOSED);
      const jitter = (spread: number) => (rr ? between(rr, 1 - spread, 1 + spread) : 1);
      const gpr = marketTotal * (1 - (growth * Math.max(back, 0)) / 12) * (1 + (growth * Math.max(-back, 0)) / 12);
      const snap = snapshot(`${period.slice(0, 7)}-15`);
      const occ = occOverride ?? snap.occ;
      const contract = occOverride === undefined ? snap.contract : gpr * occ * 0.96;
      const out: Record<string, number> = {};
      out["4000"] = gpr;
      out["4020"] = -gpr * (1 - occ);
      out["4010"] = contract - gpr * occ;
      const netRent = contract;
      out["4030"] = isMF ? -netRent * (rr ? between(rr, 0.003, 0.016) : 0.008) : 0;
      out["4040"] = -netRent * (rr ? between(rr, 0.004, 0.014) : 0.008);
      const monthIdx = Number(period.slice(5, 7)) - 1;
      const opexScale = 1 - (opexGrowth * back) / 12;
      for (const [acct, annual] of Object.entries(annualOpex)) {
        let m = (annual / 12) * opexScale;
        if (acct === "6200") m *= utilitySeason[monthIdx]!;
        if (acct === "6100") m *= rr ? between(rr, 0.7, 1.35) : 1;
        else if (acct === "6600" || acct === "6700") m *= rr ? between(rr, 0.6, 1.5) : 1;
        else if (acct !== "6300") m *= jitter(0.04);
        out[acct] = m;
      }
      const recoveryRate = def.assetClass === "retail" ? 0.9 * occ : def.assetClass === "office" ? 0.22 * occ : 0;
      out["4100"] = recoverable.reduce((s, a) => s + (out[a] ?? 0), 0) * recoveryRate;
      out["4150"] = def.assetClass === "retail" && [0, 6].includes(monthIdx) ? rentableSf * 0.35 * jitter(0.3) : 0;
      out["4200"] = def.assetClass === "office" ? ((0.9 * rentableSf) / 12) * jitter(0.05) : isMF ? 25 * unitsN * 0.3 * jitter(0.05) : 0;
      out["4300"] = (isMF ? 68 * unitsN : (0.18 * rentableSf) / 12) * jitter(0.08);
      const revenue = ["4000", "4010", "4020", "4030", "4040", "4100", "4150", "4200", "4300"].reduce((s, a) => s + (out[a] ?? 0), 0);
      out["6400"] = revenue * mgmtRate;
      return out;
    };

    const actualRng = mulberry32(5000 + pIndex);
    for (const period of ACTUAL_PERIODS) {
      const values = model(period, actualRng);
      for (const [acct, raw] of Object.entries(values)) {
        const amount = money(raw * (def.overruns[acct] ?? 1));
        if (amount === 0) continue;
        glRecords.push({ organization_id: ORG_ID, property_id: propertyId, gl_account_id: glId[acct]!, period, amount, source: "import", reference: "SAMPLE-DATA" });
      }
    }

    // ---- Capital projects (costs also post to the capital GL accounts) ----
    const cr = mulberry32(8000 + pIndex);
    const templates = CAPEX_TEMPLATES[def.assetClass];
    const projectCount = def.plan === "core_hold" ? 2 : 4;
    const capexByPeriod = new Map<string, Record<string, number>>();
    for (let i = 0; i < projectCount; i++) {
      const tpl = templates[(i + pIndex) % templates.length]!;
      projectSeq++;
      const projectId = sampleId(K.project, projectSeq);
      const status = i === 0 ? "completed" : i === 1 ? "in_progress" : i === 2 ? "approved" : "planned";
      const budget = round(tpl.budget * (isMF ? unitsN / 200 : 1) * between(cr, 0.85, 1.15), 1000);
      const start = status === "completed" ? addMonths(LAST_CLOSED, -intBetween(cr, 14, 20))
        : status === "in_progress" ? addMonths(LAST_CLOSED, -intBetween(cr, 3, 8)) : addMonths(LAST_CLOSED, intBetween(cr, 1, 5));
      const duration = intBetween(cr, 4, 9);
      const completed = status === "completed" ? addDays(addMonths(start, duration), -intBetween(cr, 1, 20)) : null;
      push("capital_projects", {
        id: projectId, organization_id: ORG_ID, property_id: propertyId, project_number: `CP-${String(projectSeq).padStart(4, "0")}`,
        name: tpl.name, description: tpl.description, category: tpl.category ?? "capital_expenditures", status,
        approved_budget: status === "planned" ? 0 : budget, start_date: start, target_completion_date: addMonths(start, duration),
        completed_date: completed, created_by: userByName("Jordan Okafor").id,
      });
      if (status === "completed" || status === "in_progress") {
        const spendShare = status === "completed" ? between(cr, 0.94, 1.07) : between(cr, 0.3, 0.75);
        const months = status === "completed" ? duration : Math.max(1, monthsBetween(start, LAST_CLOSED) + 1);
        const total = budget * spendShare;
        for (let m = 0; m < months; m++) {
          const period = addMonths(monthStart(start), m);
          if (period > LAST_CLOSED) break;
          const amount = money((total / months) * between(cr, 0.7, 1.3));
          const vendor = vendorIds[intBetween(cr, 0, vendorIds.length - 1)]!;
          push("capital_project_costs", {
            organization_id: ORG_ID, project_id: projectId, vendor_id: vendor, cost_date: addDays(period, intBetween(cr, 4, 24)),
            amount, description: `${tpl.name}: progress billing ${m + 1}`, invoice_number: `INV-${projectSeq}${String(m + 1).padStart(2, "0")}`,
            created_by: userByName("Jordan Okafor").id,
          });
          const acct = (tpl.category ?? "capital_expenditures") === "tenant_improvements" ? "7200" : "7100";
          const bucket = capexByPeriod.get(period) ?? {};
          bucket[acct] = (bucket[acct] ?? 0) + amount;
          capexByPeriod.set(period, bucket);
        }
      }
    }
    // Office/retail leasing costs post when the lease starts.
    for (const l of propertyLeases) {
      const period = monthStart(l.startDate);
      if (period < WINDOW_START || period > LAST_CLOSED) continue;
      const bucket = capexByPeriod.get(period) ?? {};
      if (l.tiAllowance) bucket["7200"] = (bucket["7200"] ?? 0) + l.tiAllowance;
      if (l.leasingCommission) bucket["7300"] = (bucket["7300"] ?? 0) + l.leasingCommission;
      capexByPeriod.set(period, bucket);
    }
    for (const [period, accts] of capexByPeriod) {
      for (const [acct, amount] of Object.entries(accts)) {
        glRecords.push({ organization_id: ORG_ID, property_id: propertyId, gl_account_id: glId[acct]!, period, amount: money(amount), source: "import", reference: "SAMPLE-DATA" });
      }
    }

    // ---- Budgets: FY2025 and FY2026 approved, FY2027 draft ----------------
    const avgOcc = ACTUAL_PERIODS.slice(-12).reduce((s, p) => s + snapshot(`${p.slice(0, 7)}-15`).occ, 0) / 12;
    for (const fy of [2025, 2026, 2027]) {
      budgetSeq++;
      const budgetId = sampleId(K.budget, budgetSeq);
      const approved = fy < 2027;
      push("budgets", {
        id: budgetId, organization_id: ORG_ID, property_id: propertyId, fiscal_year: fy, version_name: "Original",
        status: approved ? "approved" : "draft", approved_at: approved ? `${fy - 1}-12-12T17:00:00Z` : null,
        approved_by: approved ? userByName("Priya Raman").id : null, created_by: userByName("Jordan Okafor").id,
        notes: approved ? null : "Draft prepared from FY2026 run-rate; under review.",
      });
      const budgetOcc = Math.min(0.97, avgOcc + (def.plan === "core_hold" ? 0.005 : 0.02) + (fy - 2026) * 0.005);
      for (const period of fiscalPeriods(fy)) {
        const values = model(period, null, budgetOcc);
        for (const [acct, raw] of Object.entries(values)) {
          const isIncome = acct.startsWith("4");
          const contra = ["4010", "4020", "4030", "4040"].includes(acct);
          const bias = isIncome ? (contra ? 0.95 : 1.006) : 0.985;
          const amount = money(raw * bias);
          if (amount === 0) continue;
          push("budget_lines", { organization_id: ORG_ID, budget_id: budgetId, gl_account_id: glId[acct]!, period, amount });
        }
        push("budget_lines", { organization_id: ORG_ID, budget_id: budgetId, gl_account_id: glId["7100"]!, period,
          amount: money(((isMF ? 32000 : 48000) * (1 + pIndex * 0.05)) * (fy === 2027 ? 1.1 : 1)) });
      }
    }

    // Valuation from trailing-twelve NOI so the KPIs stay coherent.
    const t12 = new Set(ACTUAL_PERIODS.slice(-12));
    const signByAccount = new Map<string, number>();
    for (const g of GL_DEFS) {
      if (g.n.startsWith("4")) signByAccount.set(glId[g.n]!, 1);
      else if (g.n.startsWith("6")) signByAccount.set(glId[g.n]!, -1);
    }
    const t12Noi = glRecords
      .filter((rec) => rec.property_id === propertyId && t12.has(rec.period as string))
      .reduce((s, rec) => s + (signByAccount.get(rec.gl_account_id as string) ?? 0) * Number(rec.amount), 0);
    const valuation = round(t12Noi / def.capRate, 100000);
    const acquisitionPrice = round(valuation * def.acqFactor, 50000);
    push("properties", {
      id: propertyId, organization_id: ORG_ID, portfolio_id: portfolioIds[def.portfolio]!, asset_class: def.assetClass,
      name: def.name, code: def.code, address_line1: def.address, city: def.city, state_region: def.state, postal_code: def.zip,
      market: def.market, submarket: def.submarket, year_built: def.yearBuilt, rentable_sf: rentableSf, unit_count: unitsN,
      acquisition_date: def.acquired, acquisition_price: acquisitionPrice, current_valuation: valuation, valuation_date: "2026-09-30",
      debt_balance: round(acquisitionPrice * def.ltv, 10000), business_plan: def.plan, status: "active",
      property_manager_id: userByName(def.manager).id, description: def.description,
      ownership_entity: `${def.name.replace(/^The /, "")} Owner LLC (fictional)`,
      ownership_pct: def.portfolio === 2 ? 90 : 100,
    });

    // ---- Rent receivables: billed (contract) vs collected, last 3 months --
    const rr = mulberry32(6000 + pIndex);
    for (const period of ACTUAL_PERIODS.slice(-3)) {
      const mid = `${period.slice(0, 7)}-15`;
      for (const l of propertyLeases) {
        if (!occupies(l, mid)) continue;
        const billed = contractRentOn(l, mid);
        const roll = rr();
        const collected = roll < 0.95 ? billed : roll < 0.985 ? money(billed * between(rr, 0.4, 0.9)) : 0;
        push("rent_receivables", { organization_id: ORG_ID, property_id: propertyId, lease_id: l.id, period, billed_amount: billed, collected_amount: collected });
      }
    }

    // ---- Tenant sales (retail, reporting tenants only) --------------------
    if (def.assetClass === "retail") {
      const sr = mulberry32(6500 + pIndex);
      const season = [0.85, 0.82, 0.95, 0.97, 1.0, 0.98, 0.97, 1.0, 0.95, 0.98, 1.08, 1.45];
      for (const l of propertyLeases) {
        const s = salesByLease.get(l.id);
        if (!s) continue;
        for (const period of ACTUAL_PERIODS.slice(-12)) {
          if (l.startDate > period) continue;
          const monthIdx = Number(period.slice(5, 7)) - 1;
          push("tenant_sales", { organization_id: ORG_ID, property_id: propertyId, lease_id: l.id, period,
            gross_sales: money(((s.salesPsf * s.sf) / 12) * season[monthIdx]! * between(sr, 0.92, 1.08)) });
        }
      }
    }

    // ---- Vendor associations ----------------------------------------------
    const servingVendors = new Set<number>();
    const associateVendor = (i: number) => {
      if (servingVendors.has(i)) return;
      servingVendors.add(i);
      push("vendor_properties", { organization_id: ORG_ID, vendor_id: vendorIds[i]!, property_id: propertyId });
    };
    VENDOR_DEFS.forEach((v, i) => {
      if (v.classes.includes(def.assetClass) && mulberry32(9500 + i * 13 + pIndex)() < 0.7) associateVendor(i);
    });
    // The vendor for a work order is the one whose trade fits the request; anything
    // without a specialist (or whose specialist does not serve this asset class)
    // goes to the general contractor.
    const vendorFor = (category: string): number => {
      const trade = TRADE_FOR_CATEGORY[category] ?? "General contractor";
      const i = VENDOR_DEFS.findIndex((v) => v.category === trade && v.classes.includes(def.assetClass));
      return i >= 0 ? i : VENDOR_DEFS.findIndex((v) => v.category === "General contractor");
    };

    // ---- Maintenance: open items plus twelve months of history -----------
    const mr = mulberry32(7000 + pIndex);
    const unitIds = units.map((u) => u.id);
    const addRequest = (status: string, reportedDaysAgo: number, idx: number) => {
      mrSeq++;
      const tpl = pick(mr, MAINTENANCE_TEMPLATES[def.assetClass]);
      const reportedAt = `${addDays(AS_OF, -reportedDaysAgo)}T${String(intBetween(mr, 8, 17)).padStart(2, "0")}:${String(intBetween(mr, 0, 59)).padStart(2, "0")}:00Z`;
      let vendor: string | null = null;
      if (["assigned", "in_progress", "completed", "on_hold"].includes(status)) {
        intBetween(mr, 0, vendorIds.length - 1); // kept so the rest of the generated data is unchanged
        const vi = vendorFor(tpl.category);
        associateVendor(vi);
        vendor = vendorIds[vi]!;
      }
      const est = round(between(mr, 120, isMF ? 2400 : 9500), 10);
      push("maintenance_requests", {
        id: sampleId(K.maintenance, mrSeq), organization_id: ORG_ID, property_id: propertyId,
        unit_id: mr() < 0.7 ? pick(mr, unitIds) : null, vendor_id: vendor,
        request_number: `WO-${def.code.slice(0, 3)}-${1000 + idx}`, title: tpl.title, description: null, category: tpl.category,
        priority: pick(mr, ["low", "medium", "medium", "medium", "high", "high", "emergency"]), status, reported_at: reportedAt,
        completed_at: status === "completed" ? `${addDays(AS_OF, -Math.max(0, reportedDaysAgo - intBetween(mr, 1, 6)))}T16:00:00Z` : null,
        estimated_cost: est, actual_cost: status === "completed" ? round(est * between(mr, 0.8, 1.25), 10) : null,
        created_by: userByName(def.manager).id,
      });
    };
    let idx = 0;
    const openCount = intBetween(mr, 5, 10);
    for (let i = 0; i < openCount; i++) {
      addRequest(pick(mr, ["open", "open", "assigned", "in_progress", "in_progress", "on_hold"]), intBetween(mr, 1, 45), idx++);
    }
    for (let d = 20; d < 365; d += intBetween(mr, 6, 14)) {
      addRequest(mr() < 0.93 ? "completed" : "cancelled", d, idx++);
    }

    // ---- Operating statements ---------------------------------------------
    stmtSeq++;
    push("operating_statements", {
      id: sampleId(K.statement, stmtSeq), organization_id: ORG_ID, property_id: propertyId, statement_type: "monthly",
      period_start: LAST_CLOSED, period_end: "2026-11-30", source: "generated", document_id: null, status: "processed",
      analysis_status: "not_started", created_at: "2026-12-08T14:00:00Z",
    });
    // Uploaded statements are not generated: an upload needs a real stored
    // file. Fictional statement files for testing the upload workflow are in
    // tests/fixtures/statements (npm run fixtures:statements).
  });

  // Leases in start-date order so a renewal's previous lease is inserted first.
  allLeases.sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.id.localeCompare(b.id)));
  // A renewing resident keeps their original move-in date along the chain.
  const byId = new Map(allLeases.map((l) => [l.id, l]));
  for (const l of allLeases) {
    if (l.previousLeaseId) l.moveInDate = byId.get(l.previousLeaseId)!.moveInDate;
  }
  for (const l of allLeases) {
    push("leases", {
      id: l.id, organization_id: ORG_ID, property_id: l.propertyId, tenant_id: l.tenantId, lease_number: l.leaseNumber,
      lease_type: l.leaseType, status: l.status, start_date: l.startDate, end_date: l.endDate, move_in_date: l.moveInDate,
      move_out_date: l.moveOutDate, base_rent_monthly: l.baseRentMonthly, security_deposit: l.securityDeposit,
      annual_escalation_pct: l.escalationPct, renewal_option_count: l.renewalOptionCount,
      renewal_option_term_months: l.renewalOptionTermMonths, renewal_notice_months: l.renewalNoticeMonths,
      is_renewal: l.isRenewal, previous_lease_id: l.previousLeaseId, ti_allowance: l.tiAllowance, leasing_commission: l.leasingCommission,
    });
    for (const u of l.unitIds) push("lease_units", { organization_id: ORG_ID, lease_id: l.id, unit_id: u, property_id: l.propertyId });
  }
  T["financial_records"] = glRecords;

  const order = [
    "organizations", "organization_members", "portfolios", "gl_accounts", "vendors", "properties", "units", "tenants",
    "leases", "lease_units", "rent_receivables", "tenant_sales", "financial_records", "budgets", "budget_lines",
    "capital_projects", "capital_project_costs", "vendor_properties", "maintenance_requests", "documents", "operating_statements",
  ];
  const tables = order.filter((t) => T[t]?.length).map((t) => ({ table: t, rows: T[t]! }));
  const counts = Object.fromEntries(tables.map((t) => [t.table, t.rows.length]));
  return { organizationId: ORG_ID, tables, users: DEMO_USERS, counts };
}

let cached: SampleDataset | null = null;
export function getSampleDataset(): SampleDataset {
  cached ??= generate();
  return cached;
}
