# Bulk Domain Health Check

Paste a list of domains. Find out which ones are about to expire, have a broken certificate, can be spoofed by email or do not answer.

## What is checked

| Area | Checks |
| --- | --- |
| Registration | Registrar, creation and **expiry date**, status, DNSSEC (official RDAP registries) |
| DNS | A, AAAA, MX, NS, CAA |
| SSL | Valid or not, issuer, **expiry date**, protocol, names covered |
| Email | **SPF** and **DMARC**, with their real level of protection |
| Website | HTTP status, redirect chain, http to https, response time, security headers |

Each domain gets `health` (`good`, `warning` or `critical`) and a list of `issues` in plain words, most serious first.

## Price

**$0.002 per domain**, all checks included. Invalid names and failed checks are **not charged**. The run stops at the spending limit you set.

## Input

```json
{ "domains": ["example.com", "https://www.example.org/page"] }
```

## Output (shortened)

```json
{
  "domain": "example.com",
  "health": "warning",
  "registration": { "registrar": "Example Registrar", "expiresAt": "2027-02-20T00:00:00Z", "daysToExpiry": 55 },
  "ssl": { "valid": true, "daysToExpiry": 61 },
  "email": { "spf": { "status": "softfail" }, "dmarc": { "policy": "none" } },
  "issues": [
    { "severity": "warning", "code": "domain-expiring", "message": "Registration expires in 55 days." },
    { "severity": "info", "code": "dmarc-not-enforced", "message": "DMARC only monitors (p=none): fake mail is not blocked." }
  ]
}
```

## Monitor your portfolio

Save the run as a task and schedule it every week, then send the results to Slack, email or Google Sheets from the Integrations tab.

## Good to know

- `registration.source` tells you where the dates come from. `not-published` means the registry of that extension has no public RDAP service, `unavailable` means it did not answer.
- A website that blocks data centres can look down while it works for visitors.
- Owner names and contacts are never returned.
- Only public information is read. No port scan, no intrusion test.
