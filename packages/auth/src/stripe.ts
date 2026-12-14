import Stripe from "stripe";
import { env } from "./env";

export const stripeClient: Stripe | null = env.STRIPE_SECRET_KEY
	? new Stripe(env.STRIPE_SECRET_KEY)
	: null;

export function requireStripeClient(): Stripe {
	if (!stripeClient) {
		throw new Error("Stripe billing is not configured on this server.");
	}
	return stripeClient;
}

export async function syncCustomerName(customerId: string, name: string) {
	const stripe = requireStripeClient();
	const [customer, taxIds] = await Promise.all([
		stripe.customers.retrieve(customerId),
		stripe.customers.listTaxIds(customerId, { limit: 1 }),
	]);
	if (customer.deleted || customer.business_name || taxIds.data.length > 0) {
		return;
	}

	await stripe.customers.update(customerId, { name });
}
