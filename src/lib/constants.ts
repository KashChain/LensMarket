import type {
  AnchorStatus,
  CkbStatus,
  DeliveryMethod,
  MpesaStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductCondition,
  ReportStatus,
  UserRole,
} from "./types";

export const SITE_NAME = "LensMarket";
export const SITE_TAGLINE = "Buy, Sell & Trade Photography Equipment.";
export const SITE_DESCRIPTION =
  "Discover, buy and sell new and second-hand photography equipment from trusted photographers and camera shops in Kenya.";

export const KENYAN_LOCATIONS = [
  "Nairobi",
  "Mombasa",
  "Kisumu",
  "Nakuru",
  "Eldoret",
  "Thika",
  "Nyeri",
  "Machakos",
  "Meru",
  "Kitale",
  "Malindi",
  "Kericho",
  "Naivasha",
  "Kiambu",
  "Kajiado",
] as const;

export const PRODUCT_BRANDS = [
  "Canon",
  "Nikon",
  "Sony",
  "Fujifilm",
  "Panasonic",
  "Leica",
  "Olympus",
  "OM System",
  "Pentax",
  "Sigma",
  "Tamron",
  "DJI",
  "Godox",
  "Aputure",
  "Profoto",
  "Manfrotto",
  "Gitzo",
  "Joby",
  "Benro",
  "Shure",
  "Rode",
  "Sennheiser",
  "Zoom",
  "Focusrite",
  "Edifier",
  "SanDisk",
  "Lexar",
  "Samsung",
  "Anker",
  "Peak Design",
  "Lowepro",
  "Think Tank",
  "Neewer",
  "Polaroid",
  "Other",
] as const;

export const CONDITION_LABELS: Record<ProductCondition, string> = {
  brand_new: "Brand New",
  like_new: "Like New",
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
};

export const CONDITION_DESCRIPTIONS: Record<ProductCondition, string> = {
  brand_new: "Unused, sealed or never-used stock in original packaging.",
  like_new: "Used lightly, no visible marks, everything works as new.",
  excellent: "Well cared for with only minor signs of use.",
  good: "Noticeable signs of use, fully functional.",
  fair: "Heavy cosmetic wear but works as described.",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: "Pending Payment",
  paid: "Paid",
  processing: "Processing",
  ready_for_collection: "Ready for Collection",
  shipped: "Shipped",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

export const ORDER_STATUS_TONES: Record<OrderStatus, string> = {
  pending_payment: "bg-amber-50 text-amber-800 border-amber-200",
  paid: "bg-blue-50 text-blue-800 border-blue-200",
  processing: "bg-blue-50 text-blue-800 border-blue-200",
  ready_for_collection: "bg-violet-50 text-violet-800 border-violet-200",
  shipped: "bg-violet-50 text-violet-800 border-violet-200",
  delivered: "bg-teal-50 text-teal-800 border-teal-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled: "bg-neutral-100 text-neutral-700 border-neutral-200",
  disputed: "bg-red-50 text-red-800 border-red-200",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Pending",
  successful: "Successful",
  failed: "Failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export const PAYMENT_STATUS_TONES: Record<PaymentStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  successful: "bg-emerald-50 text-emerald-800 border-emerald-200",
  failed: "bg-red-50 text-red-800 border-red-200",
  cancelled: "bg-neutral-100 text-neutral-700 border-neutral-200",
  refunded: "bg-sky-50 text-sky-800 border-sky-200",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  mpesa: "M-Pesa",
  ckb: "CKB",
};

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  pickup: "Pickup / meet the seller",
  delivery: "Delivery arranged with seller",
};

export const MPESA_STATUS_LABELS: Record<MpesaStatus, string> = {
  pending: "Awaiting confirmation",
  successful: "Confirmed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const CKB_STATUS_LABELS: Record<CkbStatus, string> = {
  pending: "Awaiting payment",
  submitted: "Submitted — awaiting confirmation",
  confirmed: "Confirmed on CKB",
  failed: "Failed",
  simulated: "Simulated (development)",
};

export const ANCHOR_STATUS_LABELS: Record<AnchorStatus, string> = {
  unanchored: "Off-chain only",
  submitted: "Submitted to CKB",
  confirmed: "Anchored on CKB",
  failed: "Anchor failed",
  simulated: "Simulated anchor (development)",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  photographer: "Individual Photographer",
  camera_shop: "Camera Shop",
  admin: "Administrator",
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: "Open",
  reviewing: "Reviewing",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export const REPORT_REASONS = [
  "Suspected fraud or scam",
  "Counterfeit or misrepresented item",
  "Prohibited item",
  "Offensive or misleading content",
  "Seller is unresponsive",
  "Other",
] as const;

export const PRODUCT_CONDITION_VALUES: ProductCondition[] = [
  "brand_new",
  "like_new",
  "excellent",
  "good",
  "fair",
];

/** Which order statuses a seller may move an order to from its current state. */
export const SELLER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  paid: ["processing", "cancelled"],
  processing: ["ready_for_collection", "shipped", "cancelled"],
  ready_for_collection: ["delivered"],
  shipped: ["delivered"],
};

/** Which order statuses a buyer may move an order to from its current state. */
export const BUYER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending_payment: ["cancelled"],
  paid: ["disputed"],
  processing: ["disputed"],
  ready_for_collection: ["disputed"],
  shipped: ["disputed"],
  delivered: ["completed", "disputed"],
};

/** Admin-only resolutions for disputed orders. */
export const ADMIN_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  disputed: ["completed", "cancelled"],
};

export const ORDER_STATUS_DESCRIPTIONS: Record<OrderStatus, string> = {
  pending_payment: "Waiting for the buyer's payment to be verified.",
  paid: "Payment verified. The seller has been notified.",
  processing: "The seller is confirming availability and preparing the equipment.",
  ready_for_collection: "The seller has marked the item ready for pickup.",
  shipped: "The seller has dispatched the item.",
  delivered: "Marked as delivered. The buyer can now confirm receipt.",
  completed: "The buyer confirmed receipt. This order now counts towards seller reputation.",
  cancelled: "The order was cancelled. Reserved stock was released.",
  disputed: "A problem was reported. LensMarket administrators will review it.",
};

export const MAX_PRODUCT_IMAGES = 6;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const CKB_EXPLORER_BASE: Record<"testnet" | "mainnet", string> = {
  testnet: "https://pudge.explorer.nervos.org",
  mainnet: "https://explorer.nervos.org",
};

export const CATEGORY_ICON_KEYS = [
  "camera",
  "aperture",
  "lightbulb",
  "telescope",
  "drone",
  "mic",
  "battery",
  "memory",
  "backpack",
  "sparkles",
] as const;
