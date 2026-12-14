import { formatMoney, type Currency } from "@groceryy/shared";

/**
 * What a payment provider can actually do. Every flag defaults to false until we have confirmed it
 * in the provider's documentation or in writing from the provider (docs/ARCHITECTURE.md §5).
 * Order workflows read these flags; they never assume a capability.
 */
export type ProviderCapabilities = {
  methods: string[];
  currencies: Currency[];
  pushResultCallback: boolean;
  pollStatus: boolean;
  apiRefund: boolean;
  partialRefund: boolean;
  preAuthorisation: boolean;
  partialCapture: boolean;
  /** Payment must be confirmed by a staff member who has checked the money arrived. */
  needsStaffConfirmation: boolean;
};

export type PaymentInstructions = { headline: string; steps: string[] };

export interface PaymentProvider {
  code: string;
  name: string;
  capabilities: ProviderCapabilities;
  /** What to tell the customer once they choose to pay. */
  instructions(p: { orderCode: string; amountMinor: number; currency: Currency; method: string }): PaymentInstructions;
}

/**
 * Manual provider: the customer pays our merchant number/account directly and types the reference;
 * an admin checks the money arrived and confirms. Works with any wallet, needs no integration,
 * and is the safe fallback while the online provider (Pesepay or another) is chosen.
 */
export class ManualProvider implements PaymentProvider {
  code = "manual";
  name = "Manual (staff-confirmed)";
  capabilities: ProviderCapabilities = {
    methods: ["ecocash", "innbucks", "onemoney", "bank_transfer"],
    currencies: ["USD"],
    pushResultCallback: false,
    pollStatus: false,
    apiRefund: false,
    partialRefund: false,
    preAuthorisation: false,
    partialCapture: false,
    needsStaffConfirmation: true,
  };

  constructor(private readonly payTo: string) {}

  instructions({ orderCode, amountMinor, currency }: { orderCode: string; amountMinor: number; currency: Currency; method: string }) {
    return {
      headline: `Send ${formatMoney(amountMinor, currency)} to ${this.payTo}`,
      steps: [
        `Use ${orderCode} as the payment reference.`,
        "Enter the transaction reference from your confirmation SMS below.",
        "We check the payment and start your order, usually within 15 minutes during opening hours.",
      ],
    };
  }
}

export function activeProvider(): PaymentProvider {
  const which = process.env.PAYMENT_PROVIDER ?? "manual";
  switch (which) {
    case "manual":
      return new ManualProvider(process.env.MANUAL_PAY_TO ?? "the Groceryy EcoCash merchant number (set MANUAL_PAY_TO)");
    default:
      throw new Error(`Payment provider "${which}" is not integrated yet. Set PAYMENT_PROVIDER=manual.`);
  }
}
