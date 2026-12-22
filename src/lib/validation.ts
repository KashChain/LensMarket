import { z } from "zod";
import {
  KENYAN_LOCATIONS,
  PRODUCT_BRANDS,
  PRODUCT_CONDITION_VALUES,
} from "./constants";
import { normalizeKenyanPhone } from "./utils";

const locationValues = [...KENYAN_LOCATIONS] as [string, ...string[]];
const brandValues = [...PRODUCT_BRANDS] as [string, ...string[]];
const conditionValues = PRODUCT_CONDITION_VALUES as [string, ...string[]];

export const emailField = z
  .string({ required_error: "Email is required." })
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254, "Email address is too long.");

export const passwordField = z
  .string({ required_error: "Password is required." })
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password is too long.")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), {
    message: "Password must include at least one letter and one number.",
  });

export const phoneField = z
  .string({ required_error: "Phone number is required." })
  .trim()
  .min(9, "Enter a valid Kenyan phone number.")
  .transform((value) => normalizeKenyanPhone(value))
  .refine((value): value is string => Boolean(value), {
    message: "Enter a valid Kenyan mobile number, e.g. 0712 345 678.",
  });

export const locationField = z.enum(locationValues, {
  errorMap: () => ({ message: "Choose a location from the list." }),
});

export const registerPhotographerSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name.").max(80, "Name is too long."),
  email: emailField,
  phone: phoneField,
  password: passwordField,
  display_name: z
    .string()
    .trim()
    .min(2, "Enter a display name.")
    .max(60, "Display name is too long."),
  location: locationField,
  bio: z.string().trim().max(600, "Bio must be 600 characters or fewer.").optional().default(""),
});

export const registerShopSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the owner or contact name.").max(80),
  email: emailField,
  phone: phoneField,
  password: passwordField,
  business_name: z
    .string()
    .trim()
    .min(2, "Enter the business name.")
    .max(100, "Business name is too long."),
  location: locationField,
  physical_address: z
    .string()
    .trim()
    .min(6, "Enter the physical shop address.")
    .max(200, "Address is too long."),
  registration_number: z
    .string()
    .trim()
    .min(3, "Enter the business registration number.")
    .max(60, "Registration number is too long."),
  kra_pin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[AP]\d{9}[A-Z]$/, "Enter a valid KRA PIN, e.g. P051234567X."),
  description: z
    .string()
    .trim()
    .min(30, "Tell customers about your shop in at least 30 characters.")
    .max(1500, "Description must be 1500 characters or fewer."),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string({ required_error: "Password is required." }).min(1, "Enter your password."),
});

export const productSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters.").max(120),
  category_id: z.string().trim().min(1, "Choose a category."),
  brand: z.enum(brandValues, { errorMap: () => ({ message: "Choose a brand." }) }),
  model: z.string().trim().min(2, "Enter the model.").max(80),
  price_kes: z.coerce
    .number({ invalid_type_error: "Enter a price in KES." })
    .int("Price must be a whole number of shillings.")
    .min(100, "Price must be at least KES 100.")
    .max(10_000_000, "Price is too high."),
  condition: z.enum(conditionValues, {
    errorMap: () => ({ message: "Choose the item condition." }),
  }),
  stock: z.coerce
    .number({ invalid_type_error: "Enter the available quantity." })
    .int("Quantity must be a whole number.")
    .min(0, "Quantity cannot be negative.")
    .max(999, "Quantity is too high."),
  location: locationField,
  description: z
    .string()
    .trim()
    .min(30, "Describe the item in at least 30 characters.")
    .max(4000, "Description is too long."),
});

export const checkoutItemSchema = z.object({
  product_id: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(20),
});

export const checkoutSchema = z
  .object({
    items: z.array(checkoutItemSchema).min(1, "Your cart is empty.").max(20),
    delivery_method: z.enum(["pickup", "delivery"]),
    delivery_address: z.string().trim().max(300).optional().default(""),
    buyer_phone: phoneField,
    buyer_note: z.string().trim().max(500, "Note must be 500 characters or fewer.").optional().default(""),
    payment_method: z.enum(["mpesa", "ckb"]),
  })
  .superRefine((value, ctx) => {
    if (value.delivery_method === "delivery" && value.delivery_address.length < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delivery_address"],
        message: "Enter the delivery address (at least 8 characters).",
      });
    }
  });

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1, "Choose a rating.").max(5),
  title: z.string().trim().max(100, "Title must be 100 characters or fewer.").optional().default(""),
  comment: z
    .string()
    .trim()
    .min(10, "Write at least 10 characters.")
    .max(1500, "Review must be 1500 characters or fewer."),
});

export const disputeSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Describe the problem in at least 10 characters.")
    .max(1000, "Reason must be 1000 characters or fewer."),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailField,
  subject: z.string().trim().min(3, "Enter a subject.").max(120),
  message: z.string().trim().min(10, "Write at least 10 characters.").max(2000),
});

export const reportSchema = z.object({
  target_type: z.enum(["listing", "user", "order"]),
  target_product_id: z.string().trim().optional().default(""),
  target_user_id: z.string().trim().optional().default(""),
  target_order_id: z.string().trim().optional().default(""),
  reason: z.string().trim().min(3, "Choose a reason.").max(120),
  details: z.string().trim().max(1000).optional().default(""),
});

export const profilePhotographerSchema = z.object({
  display_name: z.string().trim().min(2, "Enter a display name.").max(60),
  location: locationField,
  bio: z.string().trim().max(600, "Bio must be 600 characters or fewer.").optional().default(""),
  phone: phoneField,
});

export const profileShopSchema = z.object({
  business_name: z.string().trim().min(2, "Enter the business name.").max(100),
  description: z.string().trim().min(30, "Description must be at least 30 characters.").max(1500),
  physical_address: z.string().trim().min(6, "Enter the physical shop address.").max(200),
  location: locationField,
  phone: phoneField,
  email: emailField,
  registration_number: z.string().trim().min(3, "Enter the registration number.").max(60),
  kra_pin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[AP]\d{9}[A-Z]$/, "Enter a valid KRA PIN, e.g. P051234567X."),
});

export function fieldErrorsFromZod(error: z.ZodError): Record<string, string[]> {
  const flat = error.flatten();
  const output: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(flat.fieldErrors)) {
    const filtered = (messages as string[] | undefined)?.filter(Boolean);
    if (filtered && filtered.length > 0) output[key] = filtered;
  }
  for (const issue of flat.formErrors.length ? error.issues : []) {
    if (issue.path.length === 0) {
      output._form = [...(output._form ?? []), issue.message];
    }
  }
  return output;
}

export function firstZodMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the form and try again.";
}
