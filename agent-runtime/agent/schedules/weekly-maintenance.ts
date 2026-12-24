import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "0 9 * * 1",
  timezone: "America/Sao_Paulo",
  content: `Run the weekly VOEGO AIR engineering maintenance cycle. Inspect repository jamesalifhh-cmyk/VOEGO-AIR, open pull requests, CI results, and project instructions. Identify the single highest-priority safe non-affiliate improvement that can be completed without new credentials or product decisions. Do not repeat work already in an open PR. Work on a dedicated branch, make a focused implementation, run relevant validation (including python scripts/validate_site.py for website changes), and open a pull request with detailed summary and test results. Never merge, push to main, deploy production, modify production database data, or implement affiliate/commission features. Keep Vercel mirror synchronization for the final project stage. If no safe improvement is available, report the blocker and record the next task instead of making speculative changes.`,
});
