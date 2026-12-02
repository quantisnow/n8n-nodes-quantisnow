# n8n-nodes-quantisnow

Use SEC filings and stock trading disclosures from [Quantisnow](https://www.quantisnow.com/sec-api) in n8n workflows.

## Installation

In n8n, open **Settings > Community Nodes > Install** and enter `n8n-nodes-quantisnow`. See the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. Sign in and create an API key at https://www.quantisnow.com/sec-api/keys
2. In n8n, add a **Quantisnow API** credential and paste the key.

Testing the credential does not use an API call. Each plan's monthly calls are listed at https://www.quantisnow.com/pricing

## Quantisnow node

| Resource | Operations |
| --- | --- |
| Filing | Get Many, Search Text (words inside filings and exhibits) |
| 8-K Event | Get Many |
| Insider Trade | Get Many (Forms 3, 4, 5 and 144) |
| Ownership Stake | Get Many (13D and 13G) |
| Fund Holding | Get Many (13F) |
| Financial Statement | Get Many |
| Congress Trade | Get Many (House members) |
| Account | Get Usage |

**Tickers** narrows results to companies, for example `AAPL, MSFT`. **Query** adds conditions, for example:

- Insider buys over $1 million: `purchased.valueUsd:>1000000`
- Filings by small companies: `marketCap:<300000000`
- Earnings 8-Ks this year: `items:2.02 AND filedAt:[2026-01-01 TO 2026-12-31]`

The fields are listed in the [API docs](https://www.quantisnow.com/sec-api). Every 50 results use one API call.

The node can also be used as a tool by an AI Agent node.

## Quantisnow Trigger

Starts a workflow on a new filing, 8-K event, insider trade, ownership stake or Congress trade. Set how often it checks under **Poll Times**. Each check uses at least one API call. If more than 500 records arrive between two checks, the newest 500 are returned.

## Example workflow: insider buys to Slack

1. **Quantisnow Trigger**: Event `New Insider Trade`, Query `purchased.valueUsd:>1000000`
2. **Slack**: Send a message with `{{ $json.reportingOwnerName }} bought ${{ $json.purchasedValueUsd }} of {{ $json.issuerTicker }}: {{ $json.url }}`

## License

[MIT](LICENSE)
