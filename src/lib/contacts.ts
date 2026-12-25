import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter a contact name.").max(100),
  contactType: z.enum(["PERSONAL", "BUSINESS"]),
  phoneNumber: z.string().trim().max(50),
  email: z.string().trim().max(254).refine((value) => !value || z.email().safeParse(value).success, "Enter a valid email address."),
  address: z.string().trim().max(500),
  notes: z.string().trim().max(2000),
});

export type ContactInput = z.infer<typeof contactSchema>;
