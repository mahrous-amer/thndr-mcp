# Architecture Decision Records

We record architecturally significant decisions using a lightweight
[MADR](https://adr.github.io/madr/)-style template (`template.md`). ADRs are immutable once accepted; a decision
is changed by adding a new ADR that supersedes the old one.

| #    | Title                                                                    | Status   |
| ---- | ------------------------------------------------------------------------ | -------- |
| 0001 | [Record architecture decisions](0001-record-architecture-decisions.md)   | Accepted |
| 0002 | [TypeScript on Node.js](0002-typescript-on-nodejs.md)                    | Accepted, build refined by 0014 |
| 0003 | [Domain-Driven Design with hexagonal architecture](0003-ddd-hexagonal-architecture.md) | Accepted, layout refined by 0011 then 0015, use cases by 0012 |
| 0004 | [Reverse-engineer the ThndrX web client](0004-reverse-engineer-thndrx-web-client.md) | Accepted |
| 0005 | [Testing strategy and >95% coverage gate](0005-testing-strategy.md)      | Accepted |
| 0006 | [Read-only trading scope](0006-trading-safety.md) | Accepted |
| 0007 | [Authentication and session persistence](0007-authentication-and-session.md) | Accepted |
| 0008 | [IBKR MCP as the reference tool surface](0008-ibkr-mcp-as-reference.md)  | Accepted |
| 0009 | [stdio transport and logging to stderr](0009-stdio-transport-and-logging.md) | Accepted |
| 0010 | [Prefer official SDKs over hand-rolled API calls](0010-prefer-official-sdks.md) | Accepted |
| 0011 | [DDD layered architecture](0011-ddd-layered-architecture.md) | Superseded by 0015 |
| 0012 | [Self-describing use-case classes shared by MCP and CLI](0012-use-case-classes-shared-by-mcp-and-cli.md) | Accepted |
| 0013 | [Persisted login flow and shared session](0013-persisted-login-flow-and-shared-session.md) | Accepted |
| 0014 | [Extensionless imports and a bundled build](0014-extensionless-imports-and-bundled-build.md) | Accepted |
| 0015 | [Five-layer Clean Architecture, CQS and an enforced context map](0015-five-layer-clean-architecture-cqs-and-context-map.md) | Accepted |
| 0016 | [Login on demand via MCP elicitation](0016-login-on-demand-via-mcp-elicitation.md) | Accepted, dialog refined by 0017 |
| 0017 | [Browser login page for login on demand](0017-browser-login-page.md) | Accepted |
| 0018 | [Close the IBKR gaps with Thndr data only](0018-analytics-from-thndr-data-only.md) | Accepted |
| 0019 | [Document write operations; implementing them stays out of scope](0019-document-write-operations.md) | Accepted |
| 0020 | [Apache-2.0 license and a liability disclaimer](0020-apache-license-and-disclaimer.md) | Accepted |
| 0021 | [Support every Thndr market, with per-market capabilities](0021-all-thndr-markets.md) | Accepted |
| 0022 | [Distribution, CI/CD and versioning](0022-distribution-ci-cd-and-versioning.md) | Accepted |
| 0023 | [Convert valuation multiples to the reporting currency](0023-convert-valuation-multiples-to-reporting-currency.md) | Accepted |
