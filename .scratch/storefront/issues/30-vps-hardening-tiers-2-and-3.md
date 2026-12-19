# 30: VPS hardening - tiers 2 and 3

**Status:** ready-for-agent, but **every step here needs the owner present**. These can break production
(the firewall can cut Coolify off from Traefik; the updates need a reboot), so they are deliberately split
away from ticket 17, whose tier-1 work closed the active exposure on 2026-12-18.

**Blocked by:** nothing technical. Needs a moment when nobody is ordering.

**Why it exists:** ticket 17 was scoped as "rotate the password and go key-only". Doing it surfaced a set of
separate problems that are not that ticket's job but are not small either. They live here so 17 could close
honestly instead of growing.

## Where this came from

Measured on the box 2026-12-18, at the time tier 1 was applied:

```
ufw         inactive                                    <- installed, never enabled
fail2ban    was not installed                           <- now is, via ticket 17
updates     83 available · reboot required · up 59 days
listening   0.0.0.0:22  80  443  3000  8000  8080  6001  6002
accounts    root is the ONLY account with a shell, no sudo group
sshd_config PermitRootLogin yes (line 42) AND prohibit-password (line 67) - it contradicts itself
```

## Tier 2 - can break production, do these with the owner awake

- [ ] **A firewall.** `ufw` is installed but `inactive`. This is the right answer and also the easiest thing to
      get wrong: Coolify needs its own ports (6001 realtime, 6002 terminal, 8000 its UI, and Traefik on
      80/443), and a rule set that forgets one cuts the CMS off from Traefik or locks the owner out. Write the
      rules down before enabling, allow 22/80/443 first, and verify the CMS still serves before walking away.
- [ ] **Apply the 83 pending updates.** Ubuntu security patches, 59 days behind at the time of writing.
      `unattended-upgrades` is enabled, so this is about the backlog rather than the mechanism.
- [ ] **Reboot** (flagged as required). Containers should come back on their own -

      Coolify restarts them - but "should" is doing work in that sentence. Do it when nobody is ordering, and
      confirm `payload.wasigranel.com` returns 200 afterwards.

## Tier 3 - hygiene, no urgency

- [ ] **`0.0.0.0:3000` is listening publicly.** Almost certainly the CMS container port, which should only be
      reachable through Traefik on 443. Publishing it means the Payload admin is reachable over plain HTTP on
      a bare IP. Same question for 8000 and 8080.
- [ ] **Coolify's UI is exposed over plain HTTP on a public IP** (`http://82.197.67.162:8000` returns 302).
      It is the control panel for the whole server, so its login should not travel unencrypted. Either put it
      behind Traefik with TLS on a hostname, or keep it on localhost and reach it through an SSH tunnel:
      `ssh -L 8000:localhost:8000 wasi-vps`.
- [ ] **`root` is the only account with a shell** and there is no `sudo` group. That is why 17 had to run as
      root, and it is worth a dedicated admin user before anything else here gets touched - a mistake made as
      root has no safety net.
- [ ] **The main `sshd_config` contradicts itself**: `PermitRootLogin yes` on line 42 and
      `prohibit-password` on line 67. Ticket 17's drop-in
      (`/etc/ssh/sshd_config.d/00-wasi-hardening.conf`) currently wins, but the contradiction should be
      removed so the effective config is readable by a human.

      **Related trap, recorded here so it is not rediscovered:** `sshd_config.d` is included at the TOP of the
      main `sshd_config`, and sshd honours the FIRST occurrence of a directive. That is why 17's file is named
      `00-` and not the conventional `99-` - `50-cloud-init.conf` sets `PasswordAuthentication yes` and would
      beat anything sorting after it, including a 99- file.
- [ ] **Re-audit the three authorized keys** whenever a contractor or machine is retired. Currently the
      owner's, Coolify's, and the agent's.
