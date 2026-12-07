/**
 * Fixed ids for the demo seed. A session cookie carries the user and org ids,
 * so a reseed must not change them; orders, customers and the walkthrough
 * conversations keep their ids too, so links into the admin keep working.
 */
export const DEMO_ORG_ID = "org_demo";
export const DEMO_ADMIN_USER_ID = "user_admin_demo";
export const DEMO_AGENT_USER_ID = "user_agent_demo";

export const demoCustomerId = (label: string) => `customer_demo_${label.toLowerCase()}`;
export const demoOrderId = (orderNumber: string) => `order_demo_${orderNumber}`;
export const demoConversationId = (key: string) => `conv_demo_${key}`;
export const DEMO_ESCALATION_ID = "esc_demo_4703";
