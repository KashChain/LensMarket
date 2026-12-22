import { CONDITION_LABELS, KENYAN_LOCATIONS } from "../constants";
import { hashRecord, seededCode, seededUuid, sha256Hex } from "../crypto";
import { DEMO_PASSWORD } from "../demo";
import { hashPassword } from "../password";
import type {
  BusinessProfileRow,
  BusinessVerificationRow,
  CategoryRow,
  CkbTransactionRow,
  EquipmentRecordRow,
  IndividualProfileRow,
  LocalDatabase,
  MpesaTransactionRow,
  OrderItemRow,
  OrderRow,
  OwnershipEventRow,
  PaymentRow,
  ProductCondition,
  ProductImageRow,
  ProductRow,
  SellerReputationRow,
  SellerReviewRow,
  TransactionReceiptRow,
  UserRow,
  WalletConnectionRow,
} from "../types";
import { ckbToShannon, kesToCkb, slugify } from "../utils";

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

function fakeHash(key: string): string {
  return `0x${sha256Hex(`lensmarket-demo-anchor:${key}`)}`;
}

interface SeedUserDef {
  key: string;
  email: string;
  role: "photographer" | "camera_shop" | "admin";
  full_name: string;
  phone: string;
  daysAgo: number;
}

const PHOTOGRAPHER_DEFS: Array<
  SeedUserDef & {
    display_name: string;
    location: string;
    bio: string;
    verified: boolean;
  }
> = [
  {
    key: "brian",
    email: "brian@example.com",
    role: "photographer",
    full_name: "Brian Ochieng",
    phone: "254712345011",
    daysAgo: 120,
    display_name: "Brian Ochieng Photography",
    location: "Nairobi",
    bio: "Wedding and documentary photographer based in Nairobi. I shoot with Fujifilm and Nikon and carefully look after every piece of kit I sell. Meet-ups in Westlands or CBD, delivery countrywide.",
    verified: true,
  },
  {
    key: "amina",
    email: "amina@example.com",
    role: "photographer",
    full_name: "Amina Hassan",
    phone: "254712345012",
    daysAgo: 95,
    display_name: "Amina Hassan",
    location: "Mombasa",
    bio: "Travel and editorial photographer on the coast. I buy, try and pass on gear that no longer fits my bag — mostly Fujifilm bodies and film cameras.",
    verified: true,
  },
  {
    key: "kevin",
    email: "kevin@example.com",
    role: "photographer",
    full_name: "Kevin Mutua",
    phone: "254712345013",
    daysAgo: 40,
    display_name: "Kevin Mutua",
    location: "Nakuru",
    bio: "Event and portrait photographer in Nakuru. Selling a spare Canon body to fund a lens upgrade. New to LensMarket — happy to meet at a police station or mall for safe handover.",
    verified: false,
  },
  {
    key: "faith",
    email: "faith@example.com",
    role: "photographer",
    full_name: "Faith Wanjiku",
    phone: "254712345014",
    daysAgo: 34,
    display_name: "Faith Wanjiku",
    location: "Nairobi",
    bio: "Portrait photographer building my first full-frame kit. Here mostly to buy from sellers with clear records and verified receipts.",
    verified: false,
  },
];

const SHOP_DEFS: Array<
  SeedUserDef & {
    business_name: string;
    slug: string;
    description: string;
    registration_number: string;
    kra_pin: string;
    physical_address: string;
    location: string;
    verification: "verified" | "pending";
    submittedDaysAgo: number;
    verifiedDaysAgo: number | null;
  }
> = [
  {
    key: "nairobi",
    email: "sales@nairobioptics.co.ke",
    role: "camera_shop",
    full_name: "Samuel Kariuki",
    phone: "254712345001",
    daysAgo: 210,
    business_name: "Nairobi Optics",
    slug: "nairobi-optics",
    description:
      "A specialist camera store in the heart of Nairobi's CBD. We stock new and carefully graded pre-owned cameras, lenses, lighting and studio gear, and every order comes with a printed and verifiable LensMarket receipt. Visit our Banda Street showroom to test gear before you buy.",
    registration_number: "PVT-2019-884213",
    kra_pin: "P051234567X",
    physical_address: "Banda Street, Nairobi CBD, Nairobi",
    location: "Nairobi",
    verification: "verified",
    submittedDaysAgo: 190,
    verifiedDaysAgo: 184,
  },
  {
    key: "coast",
    email: "orders@coastcamera.co.ke",
    role: "camera_shop",
    full_name: "Fatuma Ali",
    phone: "254712345002",
    daysAgo: 165,
    business_name: "Coast Camera Centre",
    slug: "coast-camera-centre",
    description:
      "Mombasa's trusted camera shop since 2014. We serve photographers, videographers and safari operators across the coast with cameras, lenses, drones and audio gear. Same-day pickup on Kaunda Avenue and countrywide courier delivery.",
    registration_number: "PVT-2014-552901",
    kra_pin: "P051112233Y",
    physical_address: "Kaunda Avenue, Nyali, Mombasa",
    location: "Mombasa",
    verification: "verified",
    submittedDaysAgo: 150,
    verifiedDaysAgo: 143,
  },
  {
    key: "rift",
    email: "hello@riftvalleygear.co.ke",
    role: "camera_shop",
    full_name: "Daniel Kimani",
    phone: "254712345003",
    daysAgo: 140,
    business_name: "Rift Valley Gear House",
    slug: "rift-valley-gear-house",
    description:
      "Based in Nakuru, we supply entry-level and enthusiast photographers across the Rift Valley with honest kit at fair prices. Our pre-owned gear is bench-tested before listing and every box includes the accessories shown.",
    registration_number: "PVT-2020-771045",
    kra_pin: "P051223344Z",
    physical_address: "Kenyatta Avenue, Nakuru Town, Nakuru",
    location: "Nakuru",
    verification: "verified",
    submittedDaysAgo: 125,
    verifiedDaysAgo: 119,
  },
  {
    key: "kisumu",
    email: "info@kisumushutters.co.ke",
    role: "camera_shop",
    full_name: "Grace Otieno",
    phone: "254712345004",
    daysAgo: 110,
    business_name: "Kisumu Shutter Supply",
    slug: "kisumu-shutter-supply",
    description:
      "A neighbourhood camera store on Oginga Odinga Street in Kisumu. We stock Nikon and Canon kits, lighting, audio and accessories for students, content creators and wedding photographers in western Kenya.",
    registration_number: "PVT-2018-309874",
    kra_pin: "P051334455X",
    physical_address: "Oginga Odinga Street, Kisumu",
    location: "Kisumu",
    verification: "verified",
    submittedDaysAgo: 96,
    verifiedDaysAgo: 91,
  },
  {
    key: "loft",
    email: "shop@lensloft.co.ke",
    role: "camera_shop",
    full_name: "Peter Mwangi",
    phone: "254712345005",
    daysAgo: 3,
    business_name: "The Lens Loft",
    slug: "the-lens-loft",
    description:
      "A new boutique camera shop in Westlands focused on mirrorless systems, film photography and rentals. We have submitted our registration documents and are waiting for LensMarket verification before opening our showroom listings.",
    registration_number: "PVT-2024-118762",
    kra_pin: "P051445566W",
    physical_address: "Parklands Road, Westlands, Nairobi",
    location: "Nairobi",
    verification: "pending",
    submittedDaysAgo: 2,
    verifiedDaysAgo: null,
  },
];

const DEMO_WALLETS: Record<string, string> = {
  nairobi: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgfgjq2kufrnhpxxj6rcyg24794dgnmkjgn6wfm6",
  coast: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqvzdwsqsuwm87mfz36qzymktcyssvk462s76f7tg",
  rift: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqvftj7xwg06zshj3fy78856r42e0f0yrzgmp5xfa",
  kisumu: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqwxlhgjj0af3r09sj2clxrwemfplfnkk2ssu8yuu",
  loft: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgs3dr5kng546kgcdjaf5n0e5el750tsks6f0phn",
  brian:
    "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqty9zpdnakt6nvnjmwelkkzu62en3x248gxzp52c",
  amina:
    "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq2agsy3aluszjv8d6qgvrm334wqwn3jcqq0wrvtu",
  kevin:
    "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgh37kkks2ax6jyg8y4dda8ecsjmpsmsvq2pgdd9",
  faith:
    "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqwv2lpvnyxp8ahx8yutl57qzc2mu8xe3zg5xs0v5",
};

export const SEED_CATEGORY_DEFS: Array<{
  slug: string;
  name: string;
  description: string;
  icon: string;
}> = [
  {
    slug: "cameras",
    name: "Cameras",
    description: "DSLRs, mirrorless bodies, rangefinders and instant cameras.",
    icon: "camera",
  },
  {
    slug: "lenses",
    name: "Lenses",
    description: "Prime and zoom lenses for every mount and budget.",
    icon: "aperture",
  },
  {
    slug: "lighting",
    name: "Lighting & Studio",
    description: "Strobes, LED lights, softboxes and modifiers.",
    icon: "lightbulb",
  },
  {
    slug: "tripods",
    name: "Tripods & Support",
    description: "Tripods, monopods, gimbals and flexible supports.",
    icon: "telescope",
  },
  {
    slug: "drones",
    name: "Drones",
    description: "Camera drones, spare batteries and aerial kits.",
    icon: "drone",
  },
  {
    slug: "audio",
    name: "Audio & Microphones",
    description: "Shotgun mics, studio microphones, recorders and interfaces.",
    icon: "mic",
  },
  {
    slug: "power",
    name: "Power & Batteries",
    description: "Batteries, chargers, power banks and adapters.",
    icon: "battery",
  },
  {
    slug: "storage",
    name: "Memory & Storage",
    description: "Memory cards, portable SSDs and card readers.",
    icon: "memory",
  },
  {
    slug: "bags",
    name: "Bags & Cases",
    description: "Camera backpacks, shoulder bags and hard cases.",
    icon: "backpack",
  },
  {
    slug: "accessories",
    name: "Accessories",
    description: "Straps, clips, remotes, cleaning kits and more.",
    icon: "sparkles",
  },
];

interface SeedProductDef {
  key: string;
  slug: string;
  seller: string;
  category: string;
  title: string;
  brand: string;
  model: string;
  price: number;
  condition: ProductCondition;
  stock: number;
  daysAgo: number;
  views: number;
  description: string;
  images: string[];
}

const PRODUCT_DEFS: SeedProductDef[] = [
  /* ------------------------------ Cameras ------------------------------ */
  {
    key: "canon-eos-80d-body",
    slug: "canon-eos-80d-body",
    seller: "nairobi",
    category: "cameras",
    title: "Canon EOS 80D Body",
    brand: "Canon",
    model: "EOS 80D",
    price: 78000,
    condition: "excellent",
    stock: 1,
    daysAgo: 4,
    views: 412,
    description:
      "Well cared for Canon EOS 80D body with a 24.2MP APS-C sensor, 45-point all cross-type autofocus and Dual Pixel CMOS AF for video. Shutter count is roughly 18,400. Includes body cap, strap, battery, charger and original box. Tested in-store; body only (lenses shown separately).",
    images: ["canon-eos-80d.jpg", "canon-dslr-hands.jpg"],
  },
  {
    key: "fujifilm-x100f",
    slug: "fujifilm-x100f-silver",
    seller: "nairobi",
    category: "cameras",
    title: "Fujifilm X100F (Silver)",
    brand: "Fujifilm",
    model: "X100F",
    price: 95000,
    condition: "like_new",
    stock: 1,
    daysAgo: 6,
    views: 388,
    description:
      "Compact X100F in the classic silver finish with the fixed 23mm f/2 lens and 24.3MP X-Trans sensor. Low shutter count, clean sensor, and no marks on the body or lens. Comes with two batteries, charger, lens hood and a spare leather half-case.",
    images: ["fujifilm-x100f.jpg"],
  },
  {
    key: "sony-a7-iii-kit",
    slug: "sony-a7-iii-kit",
    seller: "coast",
    category: "cameras",
    title: "Sony A7 III + 28-70mm Kit",
    brand: "Sony",
    model: "A7 III",
    price: 185000,
    condition: "excellent",
    stock: 1,
    daysAgo: 5,
    views: 612,
    description:
      "Full-frame Sony A7 III with the versatile 28-70mm kit lens. 24.2MP back-illuminated sensor, 693 phase-detection points and 4K video. Body and lens are in excellent condition with light cosmetic use only. Includes two batteries, charger, strap, caps and original packaging.",
    images: ["sony-a7iii.jpg", "camera-lens-flatlay.jpg"],
  },
  {
    key: "nikon-d750-body",
    slug: "nikon-d750-body",
    seller: "coast",
    category: "cameras",
    title: "Nikon D750 Body",
    brand: "Nikon",
    model: "D750",
    price: 98000,
    condition: "good",
    stock: 1,
    daysAgo: 10,
    views: 341,
    description:
      "Reliable full-frame Nikon D750 body, ideal for weddings and events. 24.3MP FX sensor, 51-point AF and a tilting screen. Shows honest signs of use on the grip and base, but everything works flawlessly. Shutter count approximately 64,000. Includes battery, charger and strap.",
    images: ["nikon-d750.jpg"],
  },
  {
    key: "fujifilm-xt3-body",
    slug: "fujifilm-xt3-body",
    seller: "brian",
    category: "cameras",
    title: "Fujifilm X-T3 Body",
    brand: "Fujifilm",
    model: "X-T3",
    price: 112000,
    condition: "excellent",
    stock: 1,
    daysAgo: 7,
    views: 423,
    description:
      "My backup X-T3 body, used mostly for studio portrait sessions. 26.1MP X-Trans 4 sensor, 4K 60p video and weather-sealed body. About 21,000 actuations. Includes original box, two batteries, charger, strap and body cap. Happy to demonstrate it at a Westlands meet-up.",
    images: ["fujifilm-xt3-night.jpg", "fujifilm-neon.jpg"],
  },
  {
    key: "fujifilm-xt10-kit",
    slug: "fujifilm-xt10-18-55-kit",
    seller: "amina",
    category: "cameras",
    title: "Fujifilm X-T10 + 18-55mm Kit",
    brand: "Fujifilm",
    model: "X-T10",
    price: 52000,
    condition: "good",
    stock: 1,
    daysAgo: 14,
    views: 228,
    description:
      "Lightweight X-T10 kit that is perfect for travel and street photography. 16.3MP sensor with the sharp Fujinon 18-55mm f/2.8-4 zoom. Normal signs of use, sensor is clean and all dials are crisp. Includes battery, charger and front lens cap.",
    images: ["fujifilm-xt10.jpg"],
  },
  {
    key: "canon-eos-4000d-kit",
    slug: "canon-eos-4000d-18-55-kit",
    seller: "rift",
    category: "cameras",
    title: "Canon EOS 4000D + 18-55mm Kit",
    brand: "Canon",
    model: "EOS 4000D",
    price: 38500,
    condition: "brand_new",
    stock: 2,
    daysAgo: 3,
    views: 501,
    description:
      "Brand new, sealed Canon EOS 4000D starter kit with the EF-S 18-55mm f/3.5-5.6 III lens. 18MP APS-C sensor, Wi-Fi sharing and easy guided shooting modes. Full manufacturer warranty and original packaging included. Great first camera for students and content creators.",
    images: ["canon-dslr-white.jpg"],
  },
  {
    key: "nikon-d5300-kit",
    slug: "nikon-d5300-18-55-kit",
    seller: "kisumu",
    category: "cameras",
    title: "Nikon D5300 + 18-55mm VR Kit",
    brand: "Nikon",
    model: "D5300",
    price: 47000,
    condition: "like_new",
    stock: 1,
    daysAgo: 4,
    views: 362,
    description:
      "24.2MP Nikon D5300 with the stabilized AF-S 18-55mm VR lens. Sharp 39-point autofocus, built-in Wi-Fi and GPS, and a fully articulated screen. Lightly used with under 6,000 shutter actuations. Includes battery, charger, strap, original box and 16GB SD card.",
    images: ["nikon-d5300.jpg"],
  },
  {
    key: "canon-eos-1dx-mark-ii",
    slug: "canon-eos-1d-x-mark-ii",
    seller: "nairobi",
    category: "cameras",
    title: "Canon EOS-1D X Mark II",
    brand: "Canon",
    model: "EOS-1D X Mark II",
    price: 310000,
    condition: "excellent",
    stock: 1,
    daysAgo: 9,
    views: 297,
    description:
      "Flagship full-frame sports and press body with 20.2MP sensor, 14fps continuous shooting and 4K 60p video. Professional-grade weather sealing and dual card slots. Shutter count around 96,000, fully serviced and tested. Includes three batteries, dual charger, strap and original case.",
    images: ["canon-eos-1dx.jpg", "canon-dslr-dark.jpg"],
  },
  {
    key: "polaroid-onestep-2",
    slug: "polaroid-onestep-2-instant-camera",
    seller: "rift",
    category: "cameras",
    title: "Polaroid OneStep 2 Instant Camera",
    brand: "Polaroid",
    model: "OneStep 2",
    price: 12500,
    condition: "brand_new",
    stock: 3,
    daysAgo: 6,
    views: 244,
    description:
      "Brand new Polaroid Originals OneStep 2 instant camera in white. Fixed-focus lens, built-in flash and self-timer, with USB rechargeable battery. Uses i-Type and 600 instant film (film not included). A fun camera for parties, weddings and gifts.",
    images: ["polaroid-onestep2.jpg"],
  },
  {
    key: "zenit-e-film-camera",
    slug: "zenit-e-35mm-film-camera",
    seller: "amina",
    category: "cameras",
    title: "Zenit-E 35mm Film Camera + Prints",
    brand: "Other",
    model: "Zenit-E",
    price: 14000,
    condition: "fair",
    stock: 1,
    daysAgo: 30,
    views: 186,
    description:
      "Vintage Soviet-era Zenit-E 35mm SLR with the Helios-44 58mm f/2 lens. Fully mechanical, light meter works, and the shutter fires at all speeds. Cosmetically worn with honest brassing, which adds to its character. Comes with a set of sample prints from the last roll and a neck strap.",
    images: ["zenit-film-camera.jpg"],
  },
  {
    key: "canon-eos-60d-body",
    slug: "canon-eos-60d-body",
    seller: "kevin",
    category: "cameras",
    title: "Canon EOS 60D Body",
    brand: "Canon",
    model: "EOS 60D",
    price: 36000,
    condition: "good",
    stock: 1,
    daysAgo: 20,
    views: 201,
    description:
      "Solid 18MP Canon EOS 60D body with a vari-angle screen, ideal as a first semi-pro camera or a backup body. Shows normal grip wear and a few small marks on the base. Sensor was professionally cleaned last month. Includes one battery, charger and strap; no box.",
    images: ["canon-dslr-dark.jpg", "canon-dslr-orange.jpg"],
  },

  /* ------------------------------- Lenses ------------------------------ */
  {
    key: "canon-ef-50mm-f18-stm",
    slug: "canon-ef-50mm-f18-stm",
    seller: "nairobi",
    category: "lenses",
    title: "Canon EF 50mm f/1.8 STM",
    brand: "Canon",
    model: "EF 50mm f/1.8 STM",
    price: 11500,
    condition: "brand_new",
    stock: 4,
    daysAgo: 2,
    views: 640,
    description:
      "Brand new Canon EF 50mm f/1.8 STM — the classic nifty fifty for portraits and low light. Seven-blade circular aperture, smooth STM autofocus for video and metal mount. Boxed with front and rear caps, hood and 12-month local warranty.",
    images: ["canon-ef-50mm.jpg"],
  },
  {
    key: "canon-ef-85mm-f18-usm",
    slug: "canon-ef-85mm-f18-usm",
    seller: "nairobi",
    category: "lenses",
    title: "Canon EF 85mm f/1.8 USM",
    brand: "Canon",
    model: "EF 85mm f/1.8 USM",
    price: 38000,
    condition: "excellent",
    stock: 1,
    daysAgo: 12,
    views: 305,
    description:
      "Superb portrait lens with creamy background separation and fast ring-type USM autofocus. Glass is clean with no fungus or scratches; slight dust only. Includes front and rear caps and a padded lens pouch. A favourite for wedding and portrait work.",
    images: ["lens-85mm.jpg"],
  },
  {
    key: "sigma-18-35mm-f18-canon",
    slug: "sigma-18-35mm-f18-dc-hsm-canon",
    seller: "coast",
    category: "lenses",
    title: "Sigma 18-35mm f/1.8 DC HSM (Canon)",
    brand: "Sigma",
    model: "18-35mm f/1.8 DC HSM Art",
    price: 62000,
    condition: "like_new",
    stock: 1,
    daysAgo: 7,
    views: 289,
    description:
      "The legendary Sigma Art zoom for APS-C Canon bodies — a constant f/1.8 aperture across 18-35mm. Sharp wide open, smooth zoom and autofocus. Barely used, glass is pristine. Includes hood, caps, pouch and original box.",
    images: ["sigma-18-35.jpg"],
  },
  {
    key: "canon-ef-40mm-stm",
    slug: "canon-ef-40mm-f28-stm-pancake",
    seller: "coast",
    category: "lenses",
    title: "Canon EF 40mm f/2.8 STM Pancake",
    brand: "Canon",
    model: "EF 40mm f/2.8 STM",
    price: 16500,
    condition: "good",
    stock: 2,
    daysAgo: 17,
    views: 176,
    description:
      "Tiny, lightweight pancake lens that turns any EOS body into a walk-around camera. Natural field of view, quiet STM focusing and a sharp image even wide open. Light cosmetic wear on the barrel, glass is clean. Caps included.",
    images: ["canon-ef-50mm.jpg"],
  },
  {
    key: "sony-fe-50mm-f18",
    slug: "sony-fe-50mm-f18",
    seller: "coast",
    category: "lenses",
    title: "Sony FE 50mm f/1.8",
    brand: "Sony",
    model: "FE 50mm f/1.8",
    price: 24000,
    condition: "like_new",
    stock: 1,
    daysAgo: 14,
    views: 205,
    description:
      "Full-frame E-mount 50mm prime with a fast f/1.8 aperture and a compact metal build. Double-Gauss optical design delivers lovely bokeh and sharp portraits. Used only on a handful of shoots. Includes front and rear caps and original box.",
    images: ["camera-lens-flatlay.jpg"],
  },
  {
    key: "nikon-afs-35mm-f18g",
    slug: "nikon-afs-35mm-f18g-dx",
    seller: "kisumu",
    category: "lenses",
    title: "Nikon AF-S 35mm f/1.8G DX",
    brand: "Nikon",
    model: "AF-S 35mm f/1.8G DX",
    price: 18500,
    condition: "excellent",
    stock: 1,
    daysAgo: 12,
    views: 158,
    description:
      "A must-have prime for DX-format Nikon shooters — a natural 52mm equivalent field of view with a bright f/1.8 aperture. Silent Wave Motor autofocus, clean glass and smooth focus ring. Includes hood, caps and pouch.",
    images: ["camera-lens-flatlay.jpg"],
  },
  {
    key: "tamron-70-200mm-f28-nikon",
    slug: "tamron-70-200mm-f28-di-vc-usd-nikon",
    seller: "brian",
    category: "lenses",
    title: "Tamron 70-200mm f/2.8 Di VC USD (Nikon)",
    brand: "Tamron",
    model: "SP 70-200mm f/2.8 Di VC USD",
    price: 74000,
    condition: "good",
    stock: 1,
    daysAgo: 16,
    views: 179,
    description:
      "Fast telephoto zoom for Nikon F-mount with Vibration Compensation and ultrasonic autofocus. My workhorse for weddings and events, so there are light marks on the barrel and tripod collar, but it focuses accurately and the glass is clean. Includes hood, caps and tripod collar.",
    images: ["lens-85mm.jpg"],
  },

  /* ------------------------------ Lighting ----------------------------- */
  {
    key: "godox-ad200-pro",
    slug: "godox-ad200-pro-pocket-flash",
    seller: "nairobi",
    category: "lighting",
    title: "Godox AD200 Pro Pocket Flash",
    brand: "Godox",
    model: "AD200 Pro",
    price: 42000,
    condition: "brand_new",
    stock: 3,
    daysAgo: 3,
    views: 221,
    description:
      "Brand new 200Ws pocket flash with a removable lithium battery, 1/8000s high-speed sync and a 0.01–1.8s recycle time. Interchangeable speedlite and bare-bulb heads make it versatile for portraits and events. Boxed with battery, charger and standard reflector.",
    images: ["lighting-led.svg"],
  },
  {
    key: "amaran-200d",
    slug: "aputure-amaran-200d-led",
    seller: "nairobi",
    category: "lighting",
    title: "Aputure Amaran 200d LED",
    brand: "Aputure",
    model: "Amaran 200d",
    price: 34000,
    condition: "like_new",
    stock: 1,
    daysAgo: 15,
    views: 256,
    description:
      "Daylight-balanced 200W COB LED light with silent cooling fan and the intuitive Sidus Link app control. Used for a handful of studio shoots only. Includes reflector, power cable, and protective cover. A softbox can be bundled on request.",
    images: ["lighting-led.svg", "lighting-softbox.svg"],
  },
  {
    key: "godox-sl60w",
    slug: "godox-sl60w-led-video-light",
    seller: "rift",
    category: "lighting",
    title: "Godox SL60W LED Video Light",
    brand: "Godox",
    model: "SL60W",
    price: 15500,
    condition: "brand_new",
    stock: 2,
    daysAgo: 8,
    views: 138,
    description:
      "Compact 60W daylight LED with quiet fan, high CRI and wireless remote control. A great key light for YouTube, interviews and small product setups. Brand new in box with reflector, remote and power cable.",
    images: ["lighting-led.svg"],
  },
  {
    key: "neewer-softbox-kit",
    slug: "neewer-32-inch-softbox-lighting-kit",
    seller: "kisumu",
    category: "lighting",
    title: 'Neewer 32" Softbox Lighting Kit',
    brand: "Neewer",
    model: '32" Softbox Kit',
    price: 9800,
    condition: "good",
    stock: 2,
    daysAgo: 20,
    views: 96,
    description:
      "Two-head continuous lighting kit with 32-inch softboxes, 85W daylight bulbs and adjustable light stands. Used for a season of portrait sessions and still in great working order. Carrying bag included for easy transport.",
    images: ["lighting-softbox.svg"],
  },
  {
    key: "godox-tt685-ii-canon",
    slug: "godox-tt685-ii-speedlite-canon",
    seller: "coast",
    category: "lighting",
    title: "Godox TT685 II Speedlite (Canon)",
    brand: "Godox",
    model: "TT685 II C",
    price: 14500,
    condition: "excellent",
    stock: 2,
    daysAgo: 9,
    views: 131,
    description:
      "TTL speedlite for Canon with 2.4GHz wireless master/slave, high-speed sync and a tilting, rotating head. Upgraded controls and quick-release foot. Lightly used with clean flash tube. Includes diffuser, mini stand and case.",
    images: ["lighting-led.svg"],
  },

  /* ------------------------------ Tripods ------------------------------ */
  {
    key: "manfrotto-055-carbon",
    slug: "manfrotto-055-carbon-fibre-tripod",
    seller: "nairobi",
    category: "tripods",
    title: "Manfrotto 055 Carbon Fibre Tripod",
    brand: "Manfrotto",
    model: "055 Series 3",
    price: 39000,
    condition: "excellent",
    stock: 1,
    daysAgo: 19,
    views: 188,
    description:
      "Three-section carbon fibre tripod with a 9kg payload and 90-degree column for low-angle shots. Sturdy, lightweight and ideal for landscape or studio work. Shows minor scuffs on the rubber feet only. Does not include a head; padded carry bag included.",
    images: ["tripod-carbon.svg"],
  },
  {
    key: "gitzo-mountaineer-series-2",
    slug: "gitzo-mountaineer-series-2-tripod",
    seller: "brian",
    category: "tripods",
    title: "Gitzo Mountaineer Series 2 Tripod",
    brand: "Gitzo",
    model: "Mountaineer Series 2",
    price: 62000,
    condition: "like_new",
    stock: 1,
    daysAgo: 23,
    views: 134,
    description:
      "Carbon eXact fibre tripod with carbon long spikes, 12kg payload and a fast locking system. Taken on two trips and otherwise stored in its case. Includes original Gitzo shoulder bag and instructions; head not included.",
    images: ["tripod-carbon.svg"],
  },
  {
    key: "manfrotto-befree-travel",
    slug: "manfrotto-befree-travel-tripod",
    seller: "coast",
    category: "tripods",
    title: "Manfrotto BeFree Travel Tripod",
    brand: "Manfrotto",
    model: "BeFree",
    price: 19500,
    condition: "good",
    stock: 1,
    daysAgo: 21,
    views: 221,
    description:
      "Aluminium travel tripod with a built-in ball head and quick-release plate. Folds to 40cm and weighs 1.4kg — fits in hand luggage. Signs of use on the legs and plate, everything locks tightly. Includes carry bag.",
    images: ["tripod-travel.svg"],
  },
  {
    key: "joby-gorillapod-5k",
    slug: "joby-gorillapod-5k-kit",
    seller: "rift",
    category: "tripods",
    title: "Joby GorillaPod 5K Kit",
    brand: "Joby",
    model: "GorillaPod 5K",
    price: 8900,
    condition: "brand_new",
    stock: 4,
    daysAgo: 10,
    views: 167,
    description:
      "Flexible tripod with a ball head rated up to 5kg — wrap it around railings, branches or use it as a tabletop stand. Brand new in retail packaging with quick-release plate and phone mount.",
    images: ["tripod-travel.svg"],
  },

  /* ------------------------------- Drones ------------------------------ */
  {
    key: "dji-phantom-4-pro",
    slug: "dji-phantom-4-pro-extra-battery",
    seller: "nairobi",
    category: "drones",
    title: "DJI Phantom 4 Pro + Extra Battery",
    brand: "DJI",
    model: "Phantom 4 Pro",
    price: 128000,
    condition: "good",
    stock: 1,
    daysAgo: 22,
    views: 354,
    description:
      "Phantom 4 Pro with a 1-inch 20MP camera, 4K 60fps video and 30-minute flight time. Used for real estate and landscape work with normal cosmetic wear on the shell. Props are in good condition and flight logs are clean. Includes remote, two batteries, charger, carrying case and spare props.",
    images: ["dji-phantom-forest.jpg", "dji-phantom-field.jpg"],
  },
  {
    key: "dji-phantom-4-refurb",
    slug: "dji-phantom-4-refurbished",
    seller: "coast",
    category: "drones",
    title: "DJI Phantom 4 (Refurbished)",
    brand: "DJI",
    model: "Phantom 4",
    price: 82000,
    condition: "excellent",
    stock: 1,
    daysAgo: 25,
    views: 273,
    description:
      "Factory-refurbished Phantom 4 with the 4K camera and forward/side obstacle sensing. Inspected and flight-tested by our technicians. Includes remote controller, one battery, charger, set of spare propellers and hard foam case. 30-day in-shop warranty.",
    images: ["dji-phantom-field.jpg"],
  },

  /* ------------------------------- Audio ------------------------------- */
  {
    key: "shure-sm7b",
    slug: "shure-sm7b-dynamic-microphone",
    seller: "nairobi",
    category: "audio",
    title: "Shure SM7B Dynamic Microphone",
    brand: "Shure",
    model: "SM7B",
    price: 44000,
    condition: "like_new",
    stock: 1,
    daysAgo: 8,
    views: 271,
    description:
      "The podcast and vocal studio standard. Cardioid dynamic microphone with selectable bass roll-off and presence boost. Used in a home studio for a few months, cosmetic condition is excellent. Includes windscreen, foam cover, yoke mount and original box (no XLR cable).",
    images: ["studio-microphone.jpg"],
  },
  {
    key: "rode-nt1-a",
    slug: "rode-nt1-a-condenser-microphone",
    seller: "coast",
    category: "audio",
    title: "Rode NT1-A Condenser Microphone",
    brand: "Rode",
    model: "NT1-A",
    price: 24000,
    condition: "excellent",
    stock: 1,
    daysAgo: 16,
    views: 164,
    description:
      "Large-diaphragm cardioid condenser with extremely low self-noise — a favourite for voice-overs and acoustic instruments. Capsule is clean and the body has no dents. Comes with shock mount, pop filter and dust cover.",
    images: ["studio-microphone.jpg"],
  },
  {
    key: "rode-psa1-plus",
    slug: "rode-psa1-plus-studio-boom-arm",
    seller: "rift",
    category: "audio",
    title: "Rode PSA1+ Studio Boom Arm",
    brand: "Rode",
    model: "PSA1+",
    price: 13500,
    condition: "brand_new",
    stock: 2,
    daysAgo: 11,
    views: 102,
    description:
      "Professional studio boom arm with a smooth, silent parallelogram design and a 1.2kg payload. Cable management channels and both desk-clamp and desk-insert mounts included. Brand new, sealed retail box.",
    images: ["audio-interface.svg"],
  },
  {
    key: "focusrite-scarlett-2i2",
    slug: "focusrite-scarlett-2i2-3rd-gen",
    seller: "nairobi",
    category: "audio",
    title: "Focusrite Scarlett 2i2 (3rd Gen)",
    brand: "Focusrite",
    model: "Scarlett 2i2 3rd Gen",
    price: 19500,
    condition: "brand_new",
    stock: 2,
    daysAgo: 5,
    views: 163,
    description:
      "Two-in, two-out USB-C audio interface with Air mode and two combo XLR/TRS inputs. Bus powered, with MIDI-free simple workflow and bundled software. Brand new boxed unit with USB-C cable and 12-month local warranty.",
    images: ["audio-interface.svg"],
  },
  {
    key: "edifier-r1280t",
    slug: "edifier-r1280t-studio-speakers",
    seller: "kisumu",
    category: "audio",
    title: "Edifier R1280T Studio Speakers",
    brand: "Edifier",
    model: "R1280T",
    price: 14500,
    condition: "like_new",
    stock: 1,
    daysAgo: 15,
    views: 121,
    description:
      "Active bookshelf speakers with a 4-inch woofer and 13mm tweeter — clear sound for editing or casual listening. Dual RCA inputs and a handy side bass/treble control. Home-use only with very light wear. Includes remote control and power cable.",
    images: ["studio-speaker.jpg"],
  },
  {
    key: "zoom-h5-recorder",
    slug: "zoom-h5-handy-recorder",
    seller: "brian",
    category: "audio",
    title: "Zoom H5 Handy Recorder",
    brand: "Zoom",
    model: "H5",
    price: 29000,
    condition: "good",
    stock: 1,
    daysAgo: 18,
    views: 109,
    description:
      "Four-track handy recorder with an interchangeable XY stereo capsule and two combo XLR/TRS inputs. Used for interviews and wedding audio capture. Shows light scuffs on the casing, all inputs and the screen work perfectly. Includes carry case and 32GB SD card.",
    images: ["audio-interface.svg"],
  },

  /* ------------------------------- Power ------------------------------- */
  {
    key: "godox-wb26-battery",
    slug: "godox-wb26-li-ion-battery",
    seller: "nairobi",
    category: "power",
    title: "Godox WB26 Li-ion Battery for AD200",
    brand: "Godox",
    model: "WB26",
    price: 6800,
    condition: "brand_new",
    stock: 6,
    daysAgo: 7,
    views: 74,
    description:
      "Genuine Godox WB26 replacement battery for the AD200 and AD200 Pro pocket flashes. 14.4V / 2900mAh with roughly 500 full-power flashes per charge. Brand new, boxed.",
    images: ["battery-charger.svg"],
  },
  {
    key: "canon-lp-e6n-charger-kit",
    slug: "canon-lp-e6n-battery-dual-charger",
    seller: "coast",
    category: "power",
    title: "Canon LP-E6N Battery + Dual Charger",
    brand: "Canon",
    model: "LP-E6N",
    price: 9500,
    condition: "excellent",
    stock: 3,
    daysAgo: 6,
    views: 87,
    description:
      "Genuine Canon LP-E6N battery with a third-party dual USB charger that charges two packs simultaneously. Battery holds charge well and shows no swelling. Fits EOS 60D, 70D, 80D, 5D and 6D series bodies. Charger cable included.",
    images: ["battery-charger.svg"],
  },
  {
    key: "anker-737-power-bank",
    slug: "anker-737-power-bank-24000mah",
    seller: "brian",
    category: "power",
    title: "Anker 737 Power Bank (24,000mAh)",
    brand: "Anker",
    model: "737",
    price: 15500,
    condition: "like_new",
    stock: 1,
    daysAgo: 9,
    views: 91,
    description:
      "140W two-way fast-charging power bank with a smart digital display and three ports. Keeps laptops, cameras and phones topped up on long location days. Used on two trips, in excellent condition. Includes USB-C cable and travel pouch.",
    images: ["battery-charger.svg"],
  },

  /* ------------------------------ Storage ------------------------------ */
  {
    key: "sandisk-cfexpress-128gb",
    slug: "sandisk-extreme-pro-128gb-cfexpress",
    seller: "nairobi",
    category: "storage",
    title: "SanDisk Extreme PRO 128GB CFexpress Type B",
    brand: "SanDisk",
    model: "Extreme PRO CFexpress",
    price: 18500,
    condition: "brand_new",
    stock: 3,
    daysAgo: 5,
    views: 142,
    description:
      "128GB CFexpress Type B card with read speeds up to 1700MB/s and write speeds up to 1400MB/s — ready for 8K and high-frame-rate shooting. Brand new, sealed retail packaging with lifetime limited warranty.",
    images: ["memory-card.svg"],
  },
  {
    key: "lexar-128gb-sd-2000x",
    slug: "lexar-professional-128gb-sdxc-2000x",
    seller: "coast",
    category: "storage",
    title: "Lexar Professional 128GB SDXC 2000x",
    brand: "Lexar",
    model: "Professional 2000x",
    price: 7200,
    condition: "brand_new",
    stock: 5,
    daysAgo: 4,
    views: 110,
    description:
      "UHS-II SDXC card with 300MB/s read speed and V90 rating for smooth 4K video and fast bursts. Brand new and sealed, with lifetime limited warranty. Great for Sony, Fujifilm, Canon and Nikon bodies with UHS-II slots.",
    images: ["memory-card.svg"],
  },
  {
    key: "samsung-t7-shield-1tb",
    slug: "samsung-t7-shield-1tb-ssd",
    seller: "rift",
    category: "storage",
    title: "Samsung T7 Shield 1TB Portable SSD",
    brand: "Samsung",
    model: "T7 Shield",
    price: 14500,
    condition: "like_new",
    stock: 2,
    daysAgo: 13,
    views: 133,
    description:
      "Rugged, rubber-cased 1TB portable SSD with USB 3.2 Gen 2 speeds up to 1050MB/s. Survives drops and dust — ideal for backing up shoots on location. Used as a secondary backup drive only. Includes USB-C to USB-C and USB-C to USB-A cables.",
    images: ["memory-card.svg"],
  },

  /* -------------------------------- Bags ------------------------------- */
  {
    key: "peak-design-everyday-backpack-30l",
    slug: "peak-design-everyday-backpack-30l",
    seller: "nairobi",
    category: "bags",
    title: "Peak Design Everyday Backpack 30L",
    brand: "Peak Design",
    model: "Everyday Backpack 30L",
    price: 27500,
    condition: "like_new",
    stock: 1,
    daysAgo: 13,
    views: 319,
    description:
      "Weather-resistant 30L backpack with MagLatch closures, FlexFold dividers and dual side access. Fits two camera bodies plus four lenses and a 16-inch laptop. Used on a couple of shoots, no tears or stains. Original rain fly included.",
    images: ["backpack.jpg"],
  },
  {
    key: "lowepro-protactic-450",
    slug: "lowepro-protactic-bp-450-aw-ii",
    seller: "rift",
    category: "bags",
    title: "Lowepro ProTactic BP 450 AW II",
    brand: "Lowepro",
    model: "ProTactic BP 450 AW II",
    price: 21000,
    condition: "excellent",
    stock: 1,
    daysAgo: 18,
    views: 147,
    description:
      "Modular 25L professional backpack with four-point access, SlipLock attachment loops and an all-weather cover. Holds a gripped DSLR plus multiple lenses and a tripod. Shows minor signs of use; zips and buckles are all intact.",
    images: ["backpack.jpg"],
  },
  {
    key: "think-tank-airport-international",
    slug: "think-tank-airport-international-v3",
    seller: "coast",
    category: "bags",
    title: "Think Tank Airport International V3",
    brand: "Think Tank",
    model: "Airport International V3",
    price: 42000,
    condition: "good",
    stock: 1,
    daysAgo: 24,
    views: 152,
    description:
      "Carry-on rolling camera case that meets most airline size limits. Lockable zippers, reinforced wheels and a tripod strap system. Built for serious travel; shows normal travel scuffs but rolls smoothly. Adjustable dividers included.",
    images: ["backpack.jpg"],
  },

  /* ----------------------------- Accessories --------------------------- */
  {
    key: "peak-design-slide-strap",
    slug: "peak-design-slide-camera-strap",
    seller: "nairobi",
    category: "accessories",
    title: "Peak Design Slide Camera Strap",
    brand: "Peak Design",
    model: "Slide",
    price: 7200,
    condition: "brand_new",
    stock: 5,
    daysAgo: 11,
    views: 98,
    description:
      "Versatile quick-adjusting camera strap that can be worn as a sling, neck strap or shoulder strap. Seatbelt-style webbing with an internal aluminium quick-adjuster and Anchor Link connectors. Brand new in retail packaging.",
    images: ["accessory-strap.svg"],
  },
  {
    key: "peak-design-capture-clip",
    slug: "peak-design-capture-camera-clip-v3",
    seller: "coast",
    category: "accessories",
    title: "Peak Design Capture Camera Clip v3",
    brand: "Peak Design",
    model: "Capture v3",
    price: 9800,
    condition: "brand_new",
    stock: 4,
    daysAgo: 12,
    views: 119,
    description:
      "Clip your camera to a backpack strap or belt for instant access and secure carrying. All-metal build with a quick-release plate and 4-point Anchor connection. Brand new, boxed with standard plate and hex key.",
    images: ["accessory-strap.svg"],
  },

  /* ------------------- Sold in seeded demo orders ---------------------- */
  {
    key: "nikon-d5600-kit",
    slug: "nikon-d5600-18-55-vr-kit",
    seller: "rift",
    category: "cameras",
    title: "Nikon D5600 + 18-55mm VR Kit",
    brand: "Nikon",
    model: "D5600",
    price: 52000,
    condition: "like_new",
    stock: 0,
    daysAgo: 58,
    views: 517,
    description:
      "24.2MP Nikon D5600 with the AF-P 18-55mm VR kit lens, a vari-angle touchscreen and SnapBridge sharing. Lightly used with under 9,000 shutter actuations. Sold via LensMarket with a verified receipt; listed here as a demo record of a completed order.",
    images: ["nikon-d5300.jpg"],
  },
  {
    key: "canon-ef-50mm-f14-usm",
    slug: "canon-ef-50mm-f14-usm",
    seller: "coast",
    category: "lenses",
    title: "Canon EF 50mm f/1.4 USM",
    brand: "Canon",
    model: "EF 50mm f/1.4 USM",
    price: 29000,
    condition: "excellent",
    stock: 0,
    daysAgo: 47,
    views: 388,
    description:
      "Fast f/1.4 standard prime with smooth USM autofocus and lovely rendering for portraits. Glass is clean, focus is accurate and the barrel has only light use. Sold via LensMarket with a verified receipt; listed here as a demo record of a completed order.",
    images: ["canon-ef-50mm.jpg"],
  },
  {
    key: "godox-v1-c",
    slug: "godox-v1-c-round-head-flash",
    seller: "nairobi",
    category: "lighting",
    title: "Godox V1-C Round Head Flash",
    brand: "Godox",
    model: "V1-C",
    price: 29500,
    condition: "brand_new",
    stock: 0,
    daysAgo: 35,
    views: 212,
    description:
      "Round-head TTL speedlite for Canon with a 76Ws output, 1/8000s high-speed sync and a magnetic accessory mount. Sold brand new via LensMarket with a verified receipt; listed here as a demo record of a completed order.",
    images: ["lighting-led.svg"],
  },
  {
    key: "lowepro-nova-180",
    slug: "lowepro-nova-180-aw-shoulder-bag",
    seller: "kisumu",
    category: "bags",
    title: "Lowepro Nova 180 AW Shoulder Bag",
    brand: "Lowepro",
    model: "Nova 180 AW",
    price: 6800,
    condition: "good",
    stock: 0,
    daysAgo: 28,
    views: 104,
    description:
      "Compact shoulder bag that fits a DSLR body plus two or three lenses, with an all-weather cover and padded dividers. Honest cosmetic wear, all zips work smoothly. Sold via LensMarket with a verified receipt; listed here as a demo record of a completed order.",
    images: ["backpack.jpg"],
  },
];

interface DemoOrderDef {
  key: string;
  productKey: string;
  buyer: string;
  method: "mpesa" | "ckb";
  completedDaysAgo: number;
  rating: number;
  reviewTitle: string;
  reviewComment: string;
  receiptAnchored: boolean;
}

const DEMO_ORDERS: DemoOrderDef[] = [
  {
    key: "order-1",
    productKey: "nikon-d5600-kit",
    buyer: "faith",
    method: "mpesa",
    completedDaysAgo: 21,
    rating: 5,
    reviewTitle: "Smooth pickup and exactly as described",
    reviewComment:
      "Bought the D5600 as my first DSLR. The team let me test it in-store, the shutter count matched the listing, and the receipt verified instantly. Highly recommend Rift Valley Gear House.",
    receiptAnchored: true,
  },
  {
    key: "order-2",
    productKey: "canon-ef-50mm-f14-usm",
    buyer: "brian",
    method: "ckb",
    completedDaysAgo: 16,
    rating: 5,
    reviewTitle: "Paid with CKB and the whole record checks out",
    reviewComment:
      "The 50mm arrived well packed. Payment was verified on CKB testnet and the transfer record on my receipt gave me extra confidence in the purchase.",
    receiptAnchored: true,
  },
  {
    key: "order-3",
    productKey: "godox-v1-c",
    buyer: "amina",
    method: "mpesa",
    completedDaysAgo: 11,
    rating: 4,
    reviewTitle: "Genuine flash, quick delivery",
    reviewComment:
      "Flash was brand new in the box and arrived in Mombasa in two days. Only knocked one star because dispatch updates came a little late, but I would buy again.",
    receiptAnchored: false,
  },
  {
    key: "order-4",
    productKey: "lowepro-nova-180",
    buyer: "faith",
    method: "ckb",
    completedDaysAgo: 6,
    rating: 5,
    reviewTitle: "Great value bag in lovely condition",
    reviewComment:
      "Clean, sturdy and exactly the size I needed for a body plus two lenses. The seller answered every question before I paid.",
    receiptAnchored: false,
  },
];

function isoMinusDays(now: Date, days: number): string {
  return new Date(now.getTime() - days * DAY).toISOString();
}

/**
 * Builds the complete seeded dataset. Used by the local JSON driver on first
 * run and by the optional Supabase seed script (scripts/seed-supabase.ts).
 * Every record is deterministic apart from password salts and `now`.
 */
export async function createSeedDatabase(
  options: { now?: Date; includeDemoWallets?: boolean } = {},
): Promise<LocalDatabase> {
  const now = options.now ?? new Date();
  const includeDemoWallets = options.includeDemoWallets ?? true;
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const nowIso = now.toISOString();

  const db: LocalDatabase = {
    schema_version: 1,
    users: [],
    credentials: [],
    individual_profiles: [],
    business_profiles: [],
    business_verifications: [],
    categories: [],
    products: [],
    product_images: [],
    orders: [],
    order_items: [],
    payments: [],
    mpesa_transactions: [],
    ckb_transactions: [],
    equipment_records: [],
    ownership_events: [],
    seller_reviews: [],
    seller_reputation: [],
    wallet_connections: [],
    wallet_challenges: [],
    transaction_receipts: [],
    reports: [],
    notifications: [],
    audit_logs: [],
    contact_messages: [],
  };

  const uid = (key: string) => seededUuid(`user:${key}`);
  const adminId = uid("admin");

  /* ------------------------------- Users ------------------------------ */
  const userIndex = new Map<
    string,
    {
      id: string;
      role: "photographer" | "camera_shop" | "admin";
      display_name: string;
      location: string | null;
      created_at: string;
    }
  >();

  const addUser = (def: SeedUserDef, displayName: string, location: string | null) => {
    const id = uid(def.key);
    const createdAt = isoMinusDays(now, def.daysAgo);
    const user: UserRow = {
      id,
      email: def.email,
      role: def.role,
      full_name: def.full_name,
      phone: def.phone,
      status: "active",
      last_login_at: null,
      created_at: createdAt,
      updated_at: createdAt,
    };
    db.users.push(user);
    db.credentials.push({ user_id: id, password_hash: passwordHash, created_at: createdAt });
    userIndex.set(def.key, { id, role: def.role, display_name: displayName, location, created_at: createdAt });
    return { id, createdAt };
  };

  addUser(
    {
      key: "admin",
      email: "admin@lensmarket.co.ke",
      role: "admin",
      full_name: "Njeri Kamau",
      phone: "254712345000",
      daysAgo: 230,
    },
    "Njeri Kamau",
    "Nairobi",
  );

  for (const def of PHOTOGRAPHER_DEFS) {
    const { id, createdAt } = addUser(def, def.display_name, def.location);
    const verifiedAt = def.verified ? isoMinusDays(now, Math.max(1, def.daysAgo - 20)) : null;
    const profile: IndividualProfileRow = {
      user_id: id,
      display_name: def.display_name,
      bio: def.bio,
      location: def.location,
      avatar_url: null,
      verification_status: def.verified ? "verified" : "unverified",
      verified_at: verifiedAt,
      verified_by: verifiedAt ? adminId : null,
      created_at: createdAt,
      updated_at: verifiedAt ?? createdAt,
    };
    db.individual_profiles.push(profile);
  }

  for (const def of SHOP_DEFS) {
    const { id, createdAt } = addUser(def, def.business_name, def.location);
    const submittedAt = isoMinusDays(now, def.submittedDaysAgo);
    const verifiedAt = def.verifiedDaysAgo === null ? null : isoMinusDays(now, def.verifiedDaysAgo);
    const profile: BusinessProfileRow = {
      user_id: id,
      business_name: def.business_name,
      slug: def.slug,
      description: def.description,
      registration_number: def.registration_number,
      kra_pin: def.kra_pin,
      physical_address: def.physical_address,
      location: def.location,
      phone: def.phone,
      email: def.email,
      logo_url: null,
      verification_status: def.verification,
      verification_notes:
        def.verification === "verified"
          ? "Registration certificate and KRA PIN verified by the LensMarket team."
          : null,
      verified_at: verifiedAt,
      verified_by: verifiedAt ? adminId : null,
      submitted_at: submittedAt,
      created_at: createdAt,
      updated_at: verifiedAt ?? submittedAt,
    };
    db.business_profiles.push(profile);

    const documents: Array<{ type: string; name: string; file: string }> = [
      {
        type: "business_registration",
        name: "Business Registration Certificate.pdf",
        file: `seed/${def.slug}/business-registration-certificate.pdf`,
      },
      {
        type: "kra_pin",
        name: "KRA PIN Certificate.pdf",
        file: `seed/${def.slug}/kra-pin-certificate.pdf`,
      },
    ];
    for (const doc of documents) {
      const row: BusinessVerificationRow = {
        id: seededUuid(`verification:${def.key}:${doc.type}`),
        business_id: id,
        document_type: doc.type,
        document_name: doc.name,
        file_ref: doc.file,
        uploaded_at: submittedAt,
        reviewed_by: verifiedAt ? adminId : null,
        reviewed_at: verifiedAt,
        notes: verifiedAt ? "Matches business registry record." : null,
      };
      db.business_verifications.push(row);
    }
  }

  /* --------------------------- Wallet connections --------------------- */
  if (includeDemoWallets) {
    for (const [key, address] of Object.entries(DEMO_WALLETS)) {
      const user = userIndex.get(key);
      if (!user) continue;
      const createdAt = user.created_at;
      const wallet: WalletConnectionRow = {
        id: seededUuid(`wallet:${key}`),
        user_id: user.id,
        address,
        network: "testnet",
        did: `did:ckb:demo${seededCode(`did:${key}`, 24).toLowerCase()}`,
        chain: "ckb",
        sign_type: null,
        proof_identity: null,
        proof_signature: null,
        message_hash: null,
        proof_type: "seed-demo",
        is_primary: true,
        verified_at: null,
        created_at: createdAt,
        updated_at: createdAt,
      };
      db.wallet_connections.push(wallet);
    }
  }

  /* ----------------------------- Categories --------------------------- */
  SEED_CATEGORY_DEFS.forEach((cat, index) => {
    db.categories.push({
      id: seededUuid(`category:${cat.slug}`),
      slug: cat.slug,
      name: cat.name,
      description: cat.description,
      icon: cat.icon,
      display_order: index + 1,
      is_active: true,
      created_at: isoMinusDays(now, 240),
    });
  });
  const categoryBySlug = new Map(db.categories.map((c) => [c.slug, c]));

  /* ------------------------ Products & equipment ---------------------- */
  const productByKey = new Map<string, ProductRow>();
  const equipmentByProductKey = new Map<string, EquipmentRecordRow>();
  const listedEventByProductKey = new Map<string, OwnershipEventRow>();

  for (const def of PRODUCT_DEFS) {
    const seller = userIndex.get(def.seller);
    const category = categoryBySlug.get(def.category);
    if (!seller || !category) {
      throw new Error(`Seed product ${def.key} references an unknown seller or category.`);
    }
    const id = seededUuid(`product:${def.key}`);
    const createdAt = isoMinusDays(now, def.daysAgo);
    const equipmentId = `LM-EQ-${seededCode(`equipment:${def.key}`, 8)}`;
    const isDemoSold = def.stock === 0;

    const product: ProductRow = {
      id,
      slug: def.slug,
      seller_id: seller.id,
      category_id: category.id,
      equipment_id: equipmentId,
      title: def.title,
      description: def.description,
      brand: def.brand,
      model: def.model,
      price_kes: def.price,
      condition: def.condition,
      location: seller.location ?? "Nairobi",
      stock: def.stock,
      availability_status: def.stock > 0 ? "in_stock" : "out_of_stock",
      views_count: def.views,
      created_at: createdAt,
      updated_at: createdAt,
    };
    db.products.push(product);
    productByKey.set(def.key, product);

    const imageRows: ProductImageRow[] = def.images.map((file, index) => ({
      id: seededUuid(`product-image:${def.key}:${index}`),
      product_id: id,
      url: `/images/products/${file}`,
      storage_path: null,
      alt_text: `${def.title} — photo ${index + 1}`,
      display_order: index,
      created_at: createdAt,
    }));
    db.product_images.push(...imageRows);

    const recordPayload = {
      type: "equipment_record_v1",
      equipment_id: equipmentId,
      product_id: id,
      seller_id: seller.id,
      category_slug: def.category,
      model: def.model,
      title: def.title,
      condition: def.condition,
      recorded_at: createdAt,
    };
    const recordHash = hashRecord(recordPayload);
    const record: EquipmentRecordRow = {
      id: seededUuid(`equipment-record:${def.key}`),
      equipment_id: equipmentId,
      product_id: id,
      model: def.model,
      category_id: category.id,
      seller_id: seller.id,
      current_owner_id: seller.id,
      condition: def.condition,
      record_hash: recordHash,
      record_payload: recordPayload,
      anchor_status: isDemoSold ? "simulated" : "unanchored",
      anchor_tx_hash: isDemoSold ? fakeHash(`equipment:${def.key}`) : null,
      anchored_at: isDemoSold ? createdAt : null,
      created_at: createdAt,
      updated_at: createdAt,
    };
    db.equipment_records.push(record);
    equipmentByProductKey.set(def.key, record);

    const listedPayload = {
      type: "ownership_event_v1",
      event_type: "listed",
      equipment_id: equipmentId,
      record_hash: recordHash,
      from_user_id: null,
      to_user_id: seller.id,
      order_id: null,
      previous_event_hash: null,
      created_at: createdAt,
    };
    const listedEvent: OwnershipEventRow = {
      id: seededUuid(`ownership-listed:${def.key}`),
      equipment_record_id: record.id,
      equipment_id: equipmentId,
      event_type: "listed",
      from_user_id: null,
      to_user_id: seller.id,
      order_id: null,
      event_hash: hashRecord(listedPayload),
      payload: listedPayload,
      anchor_status: isDemoSold ? "simulated" : "unanchored",
      anchor_tx_hash: isDemoSold ? fakeHash(`listed:${def.key}`) : null,
      anchored_at: isDemoSold ? createdAt : null,
      created_at: createdAt,
    };
    db.ownership_events.push(listedEvent);
    listedEventByProductKey.set(def.key, listedEvent);
  }

  /* --------------------------- Demo orders etc. ----------------------- */
  for (const def of DEMO_ORDERS) {
    const product = productByKey.get(def.productKey);
    const record = equipmentByProductKey.get(def.productKey);
    const listedEvent = listedEventByProductKey.get(def.productKey);
    const buyer = userIndex.get(def.buyer);
    if (!product || !record || !listedEvent || !buyer) {
      throw new Error(`Seed order ${def.key} references an unknown product or buyer.`);
    }
    const seller = [...userIndex.entries()].find(([, value]) => value.id === product.seller_id);
    if (!seller) throw new Error(`Seed order ${def.key} has no seller.`);
    const sellerKey = seller[0];

    const completedAt = isoMinusDays(now, def.completedDaysAgo);
    const paidDate = new Date(new Date(completedAt).getTime() - 12 * MINUTE);
    const paidAt = paidDate.toISOString();
    const createdAt = new Date(paidDate.getTime() - 8 * MINUTE).toISOString();
    const orderId = seededUuid(`order:${def.key}`);
    const y = String(paidDate.getUTCFullYear()).slice(2);
    const m = String(paidDate.getUTCMonth() + 1).padStart(2, "0");
    const d = String(paidDate.getUTCDate()).padStart(2, "0");
    const orderNumber = `LM-${y}${m}${d}-${seededCode(`order-number:${def.key}`, 4)}`;
    const verificationCode = `LMV-${seededCode(`verify-a:${def.key}`, 4)}-${seededCode(`verify-b:${def.key}`, 4)}`;
    const receiptNumber = `LMR-${y}${m}${d}-${seededCode(`receipt-number:${def.key}`, 6)}`;
    const paymentId = seededUuid(`payment:${def.key}`);
    const buyerDisplay =
      db.individual_profiles.find((p) => p.user_id === buyer.id)?.display_name ?? "Buyer";
    const sellerDisplay =
      db.business_profiles.find((p) => p.user_id === product.seller_id)?.business_name ??
      db.individual_profiles.find((p) => p.user_id === product.seller_id)?.display_name ??
      "Seller";

    const ckbAmount = def.method === "ckb" ? kesToCkb(product.price_kes, 50) : null;
    const ckbTxHash = def.method === "ckb" ? fakeHash(`ckb-tx:${def.key}`) : null;

    const order: OrderRow = {
      id: orderId,
      order_number: orderNumber,
      buyer_id: buyer.id,
      seller_id: product.seller_id,
      status: "completed",
      payment_method: def.method,
      payment_status: "successful",
      payment_environment: "simulation",
      subtotal_kes: product.price_kes,
      total_kes: product.price_kes,
      delivery_method: "pickup",
      delivery_address: null,
      buyer_phone: "254712345014",
      buyer_note: "Seeded demo order — included to demonstrate completed orders, reviews and receipts.",
      verification_code: verificationCode,
      is_demo: true,
      paid_at: paidAt,
      completed_at: completedAt,
      cancelled_at: null,
      dispute_reason: null,
      created_at: createdAt,
      updated_at: completedAt,
    };
    db.orders.push(order);

    const item: OrderItemRow = {
      id: seededUuid(`order-item:${def.key}`),
      order_id: orderId,
      product_id: product.id,
      title_snapshot: product.title,
      image_url_snapshot: `/images/products/${PRODUCT_DEFS.find((p) => p.key === def.productKey)?.images[0]}`,
      condition_snapshot: product.condition,
      equipment_id: product.equipment_id,
      unit_price_kes: product.price_kes,
      quantity: 1,
      line_total_kes: product.price_kes,
      created_at: createdAt,
    };
    db.order_items.push(item);

    const payment: PaymentRow = {
      id: paymentId,
      order_id: orderId,
      method: def.method,
      amount_kes: product.price_kes,
      amount_ckb: ckbAmount,
      status: "successful",
      environment: "simulation",
      provider_ref: def.method === "mpesa" ? `SIM${seededCode(`mpesa-ref:${def.key}`, 8)}` : ckbTxHash,
      failure_reason: null,
      created_at: createdAt,
      updated_at: paidAt,
      completed_at: paidAt,
    };
    db.payments.push(payment);

    if (def.method === "mpesa") {
      const mpesa: MpesaTransactionRow = {
        id: seededUuid(`mpesa:${def.key}`),
        order_id: orderId,
        payment_id: paymentId,
        merchant_request_id: `SIM-MR-${seededCode(`mr:${def.key}`, 8)}`,
        checkout_request_id: `ws_CO_SIM_${seededCode(`cr:${def.key}`, 12)}`,
        phone_number: order.buyer_phone,
        amount_kes: product.price_kes,
        account_reference: orderNumber,
        transaction_desc: `LensMarket order ${orderNumber}`,
        status: "successful",
        result_code: 0,
        result_desc: "The process completed successfully (simulated demo payment).",
        mpesa_receipt_number: `SIM${seededCode(`mpesa-receipt:${def.key}`, 7)}`,
        environment: "simulation",
        callback_payload: {
          simulated: true,
          note: "Seed demo payment. This is NOT a real M-Pesa transaction.",
        },
        reconciled_at: paidAt,
        created_at: createdAt,
        updated_at: paidAt,
      };
      db.mpesa_transactions.push(mpesa);
    } else {
      const sellerWallet = db.wallet_connections.find(
        (w) => w.user_id === product.seller_id && w.network === "testnet",
      );
      const buyerWallet = db.wallet_connections.find((w) => w.user_id === buyer.id);
      const ckb: CkbTransactionRow = {
        id: seededUuid(`ckb-tx-row:${def.key}`),
        order_id: orderId,
        payment_id: paymentId,
        tx_hash: ckbTxHash,
        from_address: buyerWallet?.address ?? null,
        to_address: sellerWallet?.address ?? DEMO_WALLETS[sellerKey] ?? "",
        expected_amount_ckb: ckbAmount ?? "0.00",
        expected_amount_shannon: ckbToShannon(ckbAmount ?? "0").toString(),
        network: "testnet",
        status: "simulated",
        confirmations: 0,
        block_number: null,
        environment: "simulation",
        verified_at: paidAt,
        created_at: createdAt,
        updated_at: paidAt,
      };
      db.ckb_transactions.push(ckb);
    }

    /* Ownership transfer event */
    const transferredPayload = {
      type: "ownership_event_v1",
      event_type: "transferred",
      equipment_id: record.equipment_id,
      record_hash: record.record_hash,
      from_user_id: product.seller_id,
      to_user_id: buyer.id,
      order_id: orderId,
      previous_event_hash: listedEvent.event_hash,
      created_at: completedAt,
    };
    const transferred: OwnershipEventRow = {
      id: seededUuid(`ownership-transferred:${def.key}`),
      equipment_record_id: record.id,
      equipment_id: record.equipment_id,
      event_type: "transferred",
      from_user_id: product.seller_id,
      to_user_id: buyer.id,
      order_id: orderId,
      event_hash: hashRecord(transferredPayload),
      payload: transferredPayload,
      anchor_status: "simulated",
      anchor_tx_hash: fakeHash(`transferred:${def.key}`),
      anchored_at: completedAt,
      created_at: completedAt,
    };
    db.ownership_events.push(transferred);
    record.current_owner_id = buyer.id;
    record.updated_at = completedAt;
    record.anchor_status = "simulated";
    record.anchor_tx_hash = fakeHash(`equipment:${def.productKey}`);
    record.anchored_at = completedAt;
    listedEvent.anchor_status = "simulated";
    listedEvent.anchor_tx_hash = fakeHash(`listed:${def.productKey}`);
    listedEvent.anchored_at = completedAt;

    product.stock = 0;
    product.availability_status = "out_of_stock";
    product.updated_at = completedAt;

    /* Receipt */
    const receiptPayload = {
      type: "transaction_receipt_v1",
      receipt_number: receiptNumber,
      verification_code: verificationCode,
      order_id: orderId,
      order_number: orderNumber,
      order_status: "completed",
      issued_at: paidAt,
      currency: "KES",
      is_demo: true,
      payment_environment: "simulation",
      payment: {
        method: def.method,
        status: "successful",
        environment: "simulation",
        provider_ref: payment.provider_ref,
        amount_kes: product.price_kes,
        amount_ckb: ckbAmount,
      },
      items: [
        {
          title: product.title,
          condition: product.condition,
          quantity: 1,
          unit_price_kes: product.price_kes,
          line_total_kes: product.price_kes,
          equipment_id: product.equipment_id,
        },
      ],
      totals: {
        subtotal_kes: product.price_kes,
        total_kes: product.price_kes,
      },
      buyer: { id: buyer.id, display_name: buyerDisplay },
      seller: {
        id: product.seller_id,
        display_name: sellerDisplay,
        verification_status:
          db.business_profiles.find((p) => p.user_id === product.seller_id)?.verification_status ??
          db.individual_profiles.find((p) => p.user_id === product.seller_id)?.verification_status ??
          "unverified",
      },
      demo_notice: "Seeded demo receipt. Payment was simulated, not a real M-Pesa or on-chain payment.",
    };
    const receipt: TransactionReceiptRow = {
      id: seededUuid(`receipt:${def.key}`),
      order_id: orderId,
      receipt_number: receiptNumber,
      verification_code: verificationCode,
      payload: receiptPayload,
      receipt_hash: hashRecord(receiptPayload),
      anchor_status: def.receiptAnchored ? "simulated" : "unanchored",
      anchor_tx_hash: def.receiptAnchored ? fakeHash(`receipt:${def.key}`) : null,
      anchored_at: def.receiptAnchored ? paidAt : null,
      environment: "simulation",
      is_demo: true,
      created_at: paidAt,
    };
    db.transaction_receipts.push(receipt);

    /* Review */
    const reviewAt = new Date(new Date(completedAt).getTime() + 20 * 60 * MINUTE).toISOString();
    const review: SellerReviewRow = {
      id: seededUuid(`review:${def.key}`),
      order_id: orderId,
      product_id: product.id,
      buyer_id: buyer.id,
      seller_id: product.seller_id,
      rating: def.rating,
      title: def.reviewTitle,
      comment: def.reviewComment,
      verified_purchase: true,
      created_at: reviewAt,
      updated_at: reviewAt,
    };
    db.seller_reviews.push(review);

    /* Notifications */
    db.notifications.push(
      {
        id: seededUuid(`notification:${def.key}:buyer`),
        user_id: buyer.id,
        type: "order_completed",
        title: "Order completed",
        body: `Your demo order ${orderNumber} for ${product.title} is complete. Your receipt ${receiptNumber} is ready to verify.`,
        link: `/orders/${orderId}`,
        is_read: false,
        created_at: completedAt,
      },
      {
        id: seededUuid(`notification:${def.key}:seller`),
        user_id: product.seller_id,
        type: "review_received",
        title: `${def.rating}-star review received`,
        body: `${buyerDisplay} left a verified review for ${product.title}.`,
        link: `/orders/${orderId}`,
        is_read: true,
        created_at: reviewAt,
      },
    );
  }

  /* ----------------------------- Reputation --------------------------- */
  const sellerIds = new Set(db.users.filter((u) => u.role !== "admin").map((u) => u.id));
  for (const sellerId of sellerIds) {
    const reviews = db.seller_reviews.filter((r) => r.seller_id === sellerId);
    const completedOrders = db.orders.filter(
      (o) => o.seller_id === sellerId && o.status === "completed",
    ).length;
    const disputes = db.orders.filter(
      (o) => o.seller_id === sellerId && o.status === "disputed",
    ).length;
    const rep: SellerReputationRow = {
      seller_id: sellerId,
      rating_avg: reviews.length
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 100) / 100
        : 0,
      rating_count: reviews.length,
      verified_reviews: reviews.filter((r) => r.verified_purchase).length,
      completed_orders: completedOrders,
      disputes_count: disputes,
      updated_at: nowIso,
    };
    db.seller_reputation.push(rep);
  }

  /* --------------------- Reports, messages, audit --------------------- */
  db.reports.push({
    id: seededUuid("report:demo-1"),
    reporter_id: uid("faith"),
    target_type: "listing",
    target_product_id: seededUuid("product:fujifilm-xt10-kit"),
    target_user_id: null,
    target_order_id: null,
    reason: "Seller is unresponsive",
    details:
      "Seeded demo report for the admin dashboard. I asked about the shutter count three days ago and have not received a reply yet.",
    status: "open",
    resolution_note: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: isoMinusDays(now, 2),
    updated_at: isoMinusDays(now, 2),
  });

  db.contact_messages.push(
    {
      id: seededUuid("contact:demo-1"),
      name: "Mercy Njoki",
      email: "mercy.njoki@example.com",
      subject: "Question about CKB payments",
      message:
        "Hi LensMarket team, I am new to CKB wallets. If I pay a seller with CKB, how does the seller receive the funds and what does the receipt verification actually prove? Thanks!",
      status: "new",
      created_at: isoMinusDays(now, 1),
    },
    {
      id: seededUuid("contact:demo-2"),
      name: "David Wekesa",
      email: "dwekesa@example.com",
      subject: "Partnership enquiry — camera club",
      message:
        "We run a photography club in Eldoret with about 80 members. Would love to talk about listing gear and organising a verified seller clinic.",
      status: "read",
      created_at: isoMinusDays(now, 5),
    },
  );

  db.audit_logs.push({
    id: seededUuid("audit:seed"),
    actor_id: null,
    action: "seed.demo_data",
    entity_type: "system",
    entity_id: null,
    metadata: {
      seeded_at: nowIso,
      products: db.products.length,
      users: db.users.length,
      demo_wallets: includeDemoWallets,
    },
    created_at: nowIso,
  });

  return db;
}

/** Catalogue metadata shared with docs/tests. */
export const SEED_META = {
  productCount: PRODUCT_DEFS.length,
  locations: KENYAN_LOCATIONS.length,
  conditions: Object.keys(CONDITION_LABELS).length,
  demoOrders: DEMO_ORDERS.length,
  categorySlugs: SEED_CATEGORY_DEFS.map((c) => c.slug),
  demoWalletKeys: Object.keys(DEMO_WALLETS),
  productSlugs: PRODUCT_DEFS.map((p) => p.slug ?? slugify(p.title)),
};
