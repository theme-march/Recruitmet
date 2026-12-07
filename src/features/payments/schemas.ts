import { z } from "zod";
import { moneySchema } from "@/lib/payment-policy";

export const paymentCreateSchema = z
  .object({
    fileId: z.string().min(10),
    type: z.enum(["First Payment", "Second Payment", "Adjustment"]),
    amount: moneySchema,
    currency: z.string().trim().length(3).transform(v => v.toUpperCase()).pipe(z.literal("BDT", { message: "Only BDT payments are supported; no exchange rate is configured." })).default("BDT"),
    method: z.string().trim().min(2).max(50),
    transactionNumber: z.string().min(3).max(100),
    dueDate: z.coerce.date().optional(),
    note: z.string().max(1000).optional(),
    items: z
      .array(
        z.object({
          category: z.string().min(2).max(100),
          description: z.string().max(300).optional(),
          amount: moneySchema,
        })
      )
      .min(1),
  })
  .superRefine((v, ctx) => {
    const total = v.items.reduce((s, x) => s + x.amount, 0);
    if (Math.abs(total - v.amount) > 0.009) {
      ctx.addIssue({
        code: "custom",
        message: "Payment item total must equal payment amount",
        path: ["items"],
      });
    }
  });

export const refundSchema = z.object({
  amount: moneySchema,
  reason: z.string().trim().min(3).max(500),
  method: z.string().trim().min(2).max(50),
  transactionRef: z.string().trim().min(3).max(100),
});
