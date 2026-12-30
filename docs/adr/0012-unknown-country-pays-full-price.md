# A buyer whose country the request doesn't carry pays Full Price

A Purchasing-Power Discount depends on the buyer's country. Cadence reads it only from the `CF-IPCountry` header (or the DevUI override), and when it's missing the buyer pays Full Price. No page waits on a network call to learn the country.

## Considered Options

- **Look up the first `X-Forwarded-For` address on ip-api.com.** We did this, and dropped it, because the course list, the purchase page and every lesson page of a discounted Purchase waited on a plain-HTTP call capped at 45 requests a minute.
- **Bundle a MaxMind GeoLite2 database.** Rejected: it needs a licence key, a download of tens of megabytes, and an update every month.

## Consequences

A Student who reaches Cadence outside Cloudflare is charged Full Price, even in a country that would get a Purchasing-Power Discount. That's exactly the Student the discount is for.
