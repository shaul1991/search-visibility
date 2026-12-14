-- 최근 30개 UTC 날짜. 재방문은 기간 내 서로 다른 날짜에 활동한 브라우저.
WITH per_browser AS (
  SELECT visitor, count(DISTINCT day) AS days,
    sum(kind IN ('start','complete','failed')) AS audits,
    sum(kind='complete') AS completed, sum(kind='failed') AS failed,
    sum(kind='json') AS json_downloads, sum(kind='html') AS html_downloads,
    sum(kind='prompt') AS copies, sum(kind='github') AS clicks
  FROM usage_events WHERE day >= date('now','-29 days')
  GROUP BY visitor
)
SELECT count(*) AS browsers,
  count(*) FILTER (WHERE days>1) AS returning_browsers,
  round(100.0 * count(*) FILTER (WHERE days>1)/nullif(count(*),0),2) AS return_pct,
  count(*) FILTER (WHERE audits>0) AS audit_browsers,
  total(audits) AS audits, total(completed) AS completed, total(failed) AS failed,
  round(100.0 * total(completed)/nullif(total(audits),0),2) AS completion_pct,
  total(json_downloads) AS json_downloads, total(html_downloads) AS html_downloads,
  total(copies) AS prompt_copies, total(clicks) AS github_clicks,
  count(*) FILTER (WHERE clicks>0) AS github_browsers,
  round(100.0 * count(*) FILTER (WHERE clicks>0)/nullif(count(*),0),2) AS github_pct
FROM per_browser;
