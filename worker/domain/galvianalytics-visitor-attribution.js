export async function visitorAttribution(db, environment, asOf) {
  const paymentMode=environment==='production'?'cs_live_*':'cs_test_*';
  try{
    const row=await db.prepare(`WITH cohort AS (
      SELECT visitor_hash,first_seen_at FROM gv_analytics_visitors
      WHERE julianday(first_seen_at)>julianday(?,'-30 days') AND julianday(first_seen_at)<=julianday(?)
    ), verified AS (
      SELECT p.stripe_session_id,cohort.visitor_hash
      FROM payments p JOIN gv_analytics_journeys j ON j.session_id=p.session_id
      JOIN cohort ON cohort.visitor_hash=j.visitor_hash
      WHERE p.payment_status='paid' AND p.stripe_session_id GLOB ?
        AND julianday(p.paid_at)>=julianday(cohort.first_seen_at) AND julianday(p.paid_at)<=julianday(?)
    ), distinct_checkouts AS (
      SELECT stripe_session_id,MIN(visitor_hash) AS visitor_hash
      FROM verified GROUP BY stripe_session_id HAVING COUNT(DISTINCT visitor_hash)=1
    )
    SELECT (SELECT COUNT(*) FROM cohort) AS visitors,
      COUNT(DISTINCT visitor_hash) AS paid_visitors,COUNT(*) AS verified_checkouts
    FROM distinct_checkouts`).bind(asOf,asOf,paymentMode,asOf).first();
    const visitors=Number(row.visitors);
    return {state:'available',window_days:30,visitors,paid_visitors:Number(row.paid_visitors),
      verified_checkouts:Number(row.verified_checkouts),
      conversion_pct:visitors?Math.round(10000*row.paid_visitors/visitors)/100:null,
      population:'first_seen_galvicare_browser_visitors'};
  }catch{
    return {state:'unavailable'};
  }
}
