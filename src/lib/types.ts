/* ------------------------------------------------------------------ */
/* LensMarket domain types — shared by the local and Supabase drivers */
/* ------------------------------------------------------------------ */

export type UserRole = "photographer" | "camera_shop" | "admin";
export type AccountStatus = "active" | "suspended";

export type ShopVerificationStatus = "pending" | "verified" | "rejected";
export type PhotographerVerificationStatus = "unverified" | "verified" | "rejected";
export type VerificationStatus = ShopVerificationStatus | PhotographerVerificationStatus;

export type ProductCondition = "brand_new" | "like_new" | "excellent" | "good" | "fair";
export type ProductAvailability = "in_stock" | "out_of_stock" | "removed";

export type PaymentMethod = "mpesa" | "ckb";
export type PaymentStatus = "pending" | "successful" | "failed" | "cancelled" | "refunded";
export type PaymentEnvironment = "production" | "simulation";

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "processing"
  | "ready_for_collection"
  | "shipped"
  | "delivered"
  | "completed"
  | "cancelled"
  | "disputed";

export type DeliveryMethod = "pickup" | "delivery";

export type MpesaStatus = "pending" | "successful" | "failed" | "cancelled";
export type CkbStatus = "pending" | "submitted" | "confirmed" | "failed" | "simulated";

export type AnchorStatus = "unanchored" | "submitted" | "confirmed" | "failed" | "simulated";
export type OwnershipEventType = "listed" | "transferred";
export type ReportTargetType = "listing" | "user" | "order";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";
export type CkbNetwork = "testnet" | "mainnet";
export type WalletProofType = "ckb-signature" | "seed-demo" | "simulated";

/* ----------------------------- Users ----------------------------- */

export interface UserRow {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  status: AccountStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Local-driver only: password hashes live beside (never inside) UserRow. */
export interface LocalCredentialRow {
  user_id: string;
  password_hash: string;
  created_at: string;
}

export interface IndividualProfileRow {
  user_id: string;
  display_name: string;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  verification_status: PhotographerVerificationStatus;
  verified_at: string | null;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessProfileRow {
  user_id: string;
  business_name: string;
  slug: string;
  description: string | null;
  registration_number: string | null;
  kra_pin: string | null;
  physical_address: string | null;
  location: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  verification_status: ShopVerificationStatus;
  verification_notes: string | null;
  verified_at: string | null;
  verified_by: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessVerificationRow {
  id: string;
  business_id: string;
  document_type: string;
  document_name: string;
  file_ref: string;
  uploaded_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  notes: string | null;
}

/* --------------------------- Marketplace -------------------------- */

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface ProductRow {
  id: string;
  slug: string;
  seller_id: string;
  category_id: string;
  equipment_id: string;
  title: string;
  description: string;
  brand: string;
  model: string;
  price_kes: number;
  condition: ProductCondition;
  location: string;
  stock: number;
  availability_status: ProductAvailability;
  views_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProductImageRow {
  id: string;
  product_id: string;
  url: string;
  storage_path: string | null;
  alt_text: string;
  display_order: number;
  created_at: string;
}

/* ----------------------------- Orders ----------------------------- */

export interface OrderRow {
  id: string;
  order_number: string;
  buyer_id: string;
  seller_id: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_environment: PaymentEnvironment;
  subtotal_kes: number;
  total_kes: number;
  delivery_method: DeliveryMethod;
  delivery_address: string | null;
  buyer_phone: string;
  buyer_note: string | null;
  verification_code: string;
  is_demo: boolean;
  paid_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  dispute_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  title_snapshot: string;
  image_url_snapshot: string | null;
  condition_snapshot: ProductCondition;
  equipment_id: string;
  unit_price_kes: number;
  quantity: number;
  line_total_kes: number;
  created_at: string;
}

/* ---------------------------- Payments ---------------------------- */

export interface PaymentRow {
  id: string;
  order_id: string;
  method: PaymentMethod;
  amount_kes: number;
  amount_ckb: string | null;
  status: PaymentStatus;
  environment: PaymentEnvironment;
  provider_ref: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface MpesaTransactionRow {
  id: string;
  order_id: string;
  payment_id: string;
  merchant_request_id: string | null;
  checkout_request_id: string;
  phone_number: string;
  amount_kes: number;
  account_reference: string;
  transaction_desc: string;
  status: MpesaStatus;
  result_code: number | null;
  result_desc: string | null;
  mpesa_receipt_number: string | null;
  environment: PaymentEnvironment;
  callback_payload: Record<string, unknown> | null;
  reconciled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CkbTransactionRow {
  id: string;
  order_id: string;
  payment_id: string;
  tx_hash: string | null;
  from_address: string | null;
  to_address: string;
  expected_amount_ckb: string;
  expected_amount_shannon: string;
  network: CkbNetwork;
  status: CkbStatus;
  confirmations: number;
  block_number: string | null;
  environment: PaymentEnvironment;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

/* ------------------------- CKB trust layer ------------------------ */

export interface EquipmentRecordRow {
  id: string;
  equipment_id: string;
  product_id: string;
  model: string;
  category_id: string;
  seller_id: string;
  current_owner_id: string;
  condition: ProductCondition;
  record_hash: string;
  record_payload: Record<string, unknown>;
  anchor_status: AnchorStatus;
  anchor_tx_hash: string | null;
  anchored_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OwnershipEventRow {
  id: string;
  equipment_record_id: string;
  equipment_id: string;
  event_type: OwnershipEventType;
  from_user_id: string | null;
  to_user_id: string | null;
  order_id: string | null;
  event_hash: string;
  payload: Record<string, unknown>;
  anchor_status: AnchorStatus;
  anchor_tx_hash: string | null;
  anchored_at: string | null;
  created_at: string;
}

/* --------------------------- Reputation --------------------------- */

export interface SellerReviewRow {
  id: string;
  order_id: string;
  product_id: string;
  buyer_id: string;
  seller_id: string;
  rating: number;
  title: string | null;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
  updated_at: string;
}

export interface SellerReputationRow {
  seller_id: string;
  rating_avg: number;
  rating_count: number;
  verified_reviews: number;
  completed_orders: number;
  disputes_count: number;
  updated_at: string;
}

/* ------------------------- Identity / wallet ---------------------- */

export interface WalletConnectionRow {
  id: string;
  user_id: string;
  address: string;
  network: CkbNetwork;
  did: string;
  chain: "ckb";
  sign_type: string | null;
  proof_identity: string | null;
  proof_signature: string | null;
  message_hash: string | null;
  proof_type: WalletProofType;
  is_primary: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WalletChallengeRow {
  id: string;
  user_id: string;
  nonce: string;
  message: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

/* --------------------------- Receipts ----------------------------- */

export interface TransactionReceiptRow {
  id: string;
  order_id: string;
  receipt_number: string;
  verification_code: string;
  payload: Record<string, unknown>;
  receipt_hash: string;
  anchor_status: AnchorStatus;
  anchor_tx_hash: string | null;
  anchored_at: string | null;
  environment: PaymentEnvironment;
  is_demo: boolean;
  created_at: string;
}

/* ----------------------- Reports / notifications ------------------ */

export interface ReportRow {
  id: string;
  reporter_id: string | null;
  target_type: ReportTargetType;
  target_product_id: string | null;
  target_user_id: string | null;
  target_order_id: string | null;
  reason: string;
  details: string | null;
  status: ReportStatus;
  resolution_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ContactMessageRow {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "new" | "read";
  created_at: string;
}

/* ------------------------ Local JSON database --------------------- */

export interface LocalDatabase {
  schema_version: number;
  users: UserRow[];
  credentials: LocalCredentialRow[];
  individual_profiles: IndividualProfileRow[];
  business_profiles: BusinessProfileRow[];
  business_verifications: BusinessVerificationRow[];
  categories: CategoryRow[];
  products: ProductRow[];
  product_images: ProductImageRow[];
  orders: OrderRow[];
  order_items: OrderItemRow[];
  payments: PaymentRow[];
  mpesa_transactions: MpesaTransactionRow[];
  ckb_transactions: CkbTransactionRow[];
  equipment_records: EquipmentRecordRow[];
  ownership_events: OwnershipEventRow[];
  seller_reviews: SellerReviewRow[];
  seller_reputation: SellerReputationRow[];
  wallet_connections: WalletConnectionRow[];
  wallet_challenges: WalletChallengeRow[];
  transaction_receipts: TransactionReceiptRow[];
  reports: ReportRow[];
  notifications: NotificationRow[];
  audit_logs: AuditLogRow[];
  contact_messages: ContactMessageRow[];
}

/* --------------------------- View models -------------------------- */

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  status: AccountStatus;
  display_name: string;
  avatar_url: string | null;
  location: string | null;
  business_slug: string | null;
  shop_verification_status: ShopVerificationStatus | null;
  profile_verification_status: PhotographerVerificationStatus | null;
  has_ckb_wallet: boolean;
  ckb_address: string | null;
  ckb_network: CkbNetwork | null;
  ckb_did: string | null;
}

export interface PublicSeller {
  id: string;
  role: UserRole;
  display_name: string;
  business_slug: string | null;
  avatar_url: string | null;
  bio: string | null;
  location: string | null;
  phone: string | null;
  business_email: string | null;
  physical_address: string | null;
  verification_status: VerificationStatus;
  is_verified: boolean;
  member_since: string;
  ckb_address: string | null;
  ckb_network: CkbNetwork | null;
  ckb_did: string | null;
  ckb_proof_type: WalletProofType | null;
  reputation: SellerReputationRow;
}

export interface ProductCardData extends ProductRow {
  category: Pick<CategoryRow, "id" | "name" | "slug" | "icon">;
  images: ProductImageRow[];
  seller: {
    id: string;
    display_name: string;
    is_verified: boolean;
    role: UserRole;
    avatar_url: string | null;
    location: string | null;
  };
}

export interface ProductDetailData extends ProductCardData {
  category_full: CategoryRow;
  seller_profile: PublicSeller;
  equipment_record: EquipmentRecordRow | null;
  ownership_events: OwnershipEventRow[];
  review_count: number;
}

export interface OrderWithDetails extends OrderRow {
  items: OrderItemRow[];
  buyer: {
    id: string;
    display_name: string;
    email: string;
    phone: string | null;
    avatar_url: string | null;
  };
  seller: PublicSeller;
  payment: PaymentRow | null;
  receipt: TransactionReceiptRow | null;
  ckb_transaction: CkbTransactionRow | null;
  mpesa_transaction: MpesaTransactionRow | null;
  review: SellerReviewRow | null;
}

export interface ReviewWithBuyer extends SellerReviewRow {
  buyer: {
    id: string;
    display_name: string;
    avatar_url: string | null;
  };
  product_title: string | null;
}

export interface AdminAnalytics {
  totalUsers: number;
  photographers: number;
  shops: number;
  suspendedUsers: number;
  pendingShops: number;
  verifiedShops: number;
  verifiedPhotographers: number;
  activeListings: number;
  outOfStockListings: number;
  removedListings: number;
  openReports: number;
  openDisputes: number;
  totalOrders: number;
  paidOrders: number;
  completedOrders: number;
  grossMerchandiseValueKes: number;
  mpesaPayments: number;
  ckbPayments: number;
  simulatedPayments: number;
}

export interface AnchorResult {
  status: AnchorStatus;
  txHash: string | null;
  anchoredAt: string | null;
  note: string;
}

export interface ActionState {
  ok: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  redirectTo?: string;
}
