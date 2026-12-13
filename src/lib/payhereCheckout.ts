export interface PayHereCheckoutPayload {
  action: string;
  fields: Record<string, string>;
}

const ALLOWED_PAYHERE_ACTIONS = new Set([
  'https://sandbox.payhere.lk/pay/checkout',
  'https://www.payhere.lk/pay/checkout',
]);

export function submitPayHereCheckout(payload: PayHereCheckoutPayload): void {
  if (!ALLOWED_PAYHERE_ACTIONS.has(payload.action)) {
    throw new Error('Untrusted PayHere checkout destination.');
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = payload.action;
  form.style.display = 'none';
  for (const [name, value] of Object.entries(payload.fields)) {
    if (!/^[a-z_]+$/.test(name) || typeof value !== 'string') {
      throw new Error('Invalid PayHere checkout field.');
    }
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
