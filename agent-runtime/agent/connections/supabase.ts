import { connect } from "@vercel/connect/eve";
import { defineMcpClientConnection } from "eve/connections";

export default defineMcpClientConnection({
  url: "https://mcp.supabase.com/mcp",
  description: "Supabase for VOEGO AIR. Inspect schema and RLS before proposing changes; never mutate production data without explicit approval.",
  auth: connect({ connector: "supabase", autoProvision: true }),
});
