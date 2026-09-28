# Application workflows

Purpose: orchestrate backend-owned use cases across domain repositories and replaceable integrations.

Allowed direction: HTTP → workflow → module contracts; infrastructure implements those contracts. Workflows own validation order and lifecycle decisions, not SQL details or provider SDK response shapes. They must prevent partial success and map deliberate errors without leaking secrets.
