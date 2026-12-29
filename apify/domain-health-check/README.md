# Bulk Domain Availability Checker

Paste a list of domains, or a few names to try with many endings. For each one you get a clear answer: **registered** or **available**, straight from the official registry (RDAP, the successor of WHOIS), with the registrar, the creation date and the **expiry date**.

- **$1 per 1,000 domains.** No monthly fee.
- **You pay only for a clear answer.** `likely_available`, `unknown` and `invalid` rows are free.
- **Names x endings.** Type `mybrand`, get `mybrand.com`, `.io`, `.ai`, `.co` and any other ending you list.
- **Expiry monitoring.** Schedule your portfolio every week and filter on `expiringSoon`.
- **Health check included.** One switch adds SSL expiry, SPF, DMARC, redirects and a list of problems, at the same price.

## What people use it for

- Find a free name for a startup, a product or a client.
- Check 10,000 leads or old backlinks for domains that nobody owns any more.
- See which domains of a portfolio expire in the next 30, 60 or 90 days.
- Watch who registers your brand name under other endings.
- Let an AI agent check names while it suggests them.

## Input

```json
{ "names": ["mybrand", "getmybrand"], "tlds": ["com", "io", "ai", "co.uk"] }
```

or

```json
{ "domains": ["example.com", "https://www.example.org/page"], "expiringWithinDays": 60 }
```

Run it with an empty form to see a free demo.

## Output

```json
{
  "domain": "example.com",
  "status": "registered",
  "available": false,
  "source": "registry",
  "registrar": "Example Registrar",
  "createdAt": "1995-08-14T04:00:00Z",
  "expiresAt": "2027-08-13T04:00:00Z",
  "daysToExpiry": 227,
  "expiringSoon": false,
  "nameservers": ["a.example-servers.net", "b.example-servers.net"]
}
```

| `status` | Meaning | Charged |
| --- | --- | --- |
| `registered` | The registry knows the name, or it has working name servers | Yes |
| `available` | The registry says the name does not exist, and DNS does not contradict it | Yes |
| `likely_available` | The registry has no public service (for example .eu or .es) and DNS says the name does not exist | No |
| `unknown` | Nobody gave a clear answer | No |
| `invalid` | Not a domain name | No |

## Good to know

- `available` means not registered. A registry can still keep a name reserved or sell it at a premium price, so check the price at your registrar before you print business cards.
- Some country registries do not publish the registrar or the expiry date (.de, for example). The field is then `null`.
- Requests to each registry are limited on purpose, so big lists of one ending take a few minutes.
- Owner names and contacts are never returned.

## Questions

**Is this a WHOIS lookup?** It gives the same facts from RDAP, the official replacement for WHOIS, as clean JSON, CSV or Excel.

**Can I run it every week?** Yes. Save your list as a task, add a schedule, then send the result to Slack, email or Google Sheets from the Integrations tab.

**Something looks wrong?** Open an issue on the Issues tab with the domain name.
