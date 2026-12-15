# Security policy

Electric Planner runs entirely in the browser. It has no backend, no accounts and sends no data anywhere, so most of the usual attack surface does not exist. What remains is the code that reads files you open: project files (`.elplan.json`), DXF, PDF and images.

## Reporting a vulnerability

If you find a way for a crafted file to run code, read data it should not, or break the page in a way that loses work, please report it privately through [GitHub's private vulnerability reporting](https://github.com/lparfieniuk/electric-planner/security/advisories/new) rather than a public issue.

You can expect a first answer within a week.

## Not a security issue

The audit is a planning aid, not a compliance certificate. A missing or wrong electrical rule is a bug: please open a normal issue, with the source of the rule if you have one.
