# Social selling — start the next round of units

- **Verified:** 2026-12-03
- **Run from:** a fresh local Claude Code session in `bhendi-bazaar/`, on branch `meta-whatsapp-connector`
- **Prompt:** `Run docs/specs/social-selling/handoff/next-round.md`

Cloud build sessions cannot start other sessions, so a short local session starts each round. It is not a
master: it reads only what this file names, never a unit report, a session log or a diff, and it stops when the
round is scheduled. A round should cost a few thousand tokens.

## 1. See where the build stands

```
git pull --ff-only origin meta-whatsapp-connector
node scripts/social-round.mjs
```

The script reads the Pending table in [../build-handoff.md](../build-handoff.md), each report's `Status:` line
and the claims, and prints DONE, STOPPED, STALE, RUNNING, READY and BLOCKED.

- **STOPPED:** a unit hit two identical failures. Start nothing that depends on it; name it in the report.
- **STALE:** claimed more than 6 hours ago with no report. Do not re-claim it; name it in the report, and the
  owner decides.
- **READY:** start these, all of them (no fixed cap).
- **Nothing Pending left undone:** tell the owner the build is finished and stop.

## 2. Claim every READY unit

For each one, write `handoff/claims/<short>-u<n>` holding
`claimed by a next-round session, <date>. Started as a cloud scheduled task`. Commit them all in one commit,
`social-selling: claim <units>`, then `git pull --rebase` and `git push origin meta-whatsapp-connector`. If a claim
arrived from elsewhere in the pull, drop that unit.

## 3. Schedule each as a cloud session

Load `RemoteTrigger` (`ToolSearch select:RemoteTrigger`), check the time with `date -u`, then one `create` per
unit. The owner chose this setup on 2026-12-03, so no confirmation is needed:

```json
{
  "name": "bb-build <short> U<n>",
  "run_once_at": "<now + 3 minutes, UTC, RFC3339>",
  "enabled": true,
  "clear_mcp_connections": true,
  "job_config": { "ccr": {
    "environment_id": "env_014zD6Up7zBXxNgMj1tAwPDA",
    "session_context": {
      "model": "claude-opus-5-5",
      "sources": [{ "git_repository": { "url": "https://github.com/burhanuddin-chitalwala17/bhendi-bazaar" } }],
      "allowed_tools": ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "Agent", "Skill"]
    },
    "events": [{ "data": {
      "uuid": "<fresh lowercase v4 uuid>", "session_id": "", "type": "user", "parent_tool_use_id": null,
      "message": { "role": "user", "content": "Build <short> unit <n>: read docs/specs/social-selling/handoff/social-selling.md on branch meta-whatsapp-connector and follow it. This unit's claim is already pushed: do not claim it again, go straight to building." }
    }}]
  }}
}
```

`clear_mcp_connections` keeps the owner's connectors out of build sessions. A `429` names its wait: wait that
long, then retry the same body.

## 4. Report and stop

Under 80 words: units started, still running, stopped or stale, and the Done count. Do not check on the
sessions; the next round does that through the script.
