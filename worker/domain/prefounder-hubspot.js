const CONTACTS = 'https://api.hubapi.com/crm/v3/objects/contacts';

export async function syncPreFounderContact(env, ctx, { principal, context }) {
  const production = ctx.environment === 'production';
  const enabled = production ? env.HUBSPOT_ENABLED : env.HUBSPOT_QA_ENABLED;
  if (!['production', 'qa'].includes(ctx.environment) || enabled !== 'true') return;

  const token = String(production ? env.HUBSPOT_PRIVATE_APP_TOKEN || '' : env.HUBSPOT_QA_PRIVATE_APP_TOKEN || '').trim();
  const started = new Date().toISOString();
  let contactId = null;
  let errorCode = 'missing_credential';
  if (token) {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const signal = AbortSignal.timeout(5000);
    const email = principal.email.trim().toLowerCase();
    const properties = { email };
    if (principal.first_name) properties.firstname = principal.first_name;
    if (principal.last_name) properties.lastname = principal.last_name;
    const byEmail = `${CONTACTS}/${encodeURIComponent(email)}?idProperty=email`;
    const body = JSON.stringify({ properties });
    try {
      const lookup = await fetch(byEmail, { headers, signal });
      let response = lookup;
      if (lookup.ok) {
        response = await fetch(byEmail, { method: 'PATCH', headers, signal, body });
      } else if (lookup.status === 404) {
        response = await fetch(CONTACTS, { method: 'POST', headers, signal, body });
        if (response.status === 409) {
          response = await fetch(byEmail, { method: 'PATCH', headers, signal, body });
        }
      }
      errorCode = `hubspot_http_${response.status}`;
      if (response.ok) {
        errorCode = 'missing_contact_id';
        const result = await response.json();
        if (/^\d+$/.test(String(result?.id))) contactId = String(result.id);
      }
    } catch {
      errorCode = signal.aborted ? 'hubspot_timeout' : 'hubspot_response_error';
    }
  }
  const finished = new Date().toISOString();
  try {
    await env.DB.prepare(`INSERT INTO gv1_adapter_deliveries
      (adapter_delivery_id, adapter_name, delivery_type, status, request_reference,
       response_reference, attempted_at, completed_at, created_at, entity_type,
       entity_id, attempt_count, safe_error_code, correlation_id, updated_at)
      VALUES (?, 'hubspot', 'prefounder_contact_upsert', ?, ?, ?, ?, ?, ?,
       'principal_context', ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), contactId ? 'delivered' : 'failed', context.context_id,
        contactId, started, contactId ? finished : null, started, context.context_id,
        token ? 1 : 0, contactId ? null : errorCode, ctx.correlation ?? null, finished).run();
  } catch {
    console.error('HubSpot Pre-Founder delivery evidence write failed');
  }
}
