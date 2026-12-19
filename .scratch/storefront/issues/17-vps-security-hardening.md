# 17: Harden VPS SSH access (rotate root password / key-only)

**What to build:** The root password was shared in plaintext chat, and key-based SSH is now working (`ssh wasi-vps`). Rotate the password and lock SSH down to key-only so the leaked credential can't be used.

**Blocked by:** None.

**Status:** DONE 2026-12-18 — all four original acceptance boxes met and verified from outside the box. The
additional problems this work uncovered moved to **ticket 30**. (The earlier block was the owner's network
blocking outbound port 22; it cleared when they changed networks.)

**THE BLOCKER: outbound port 22 is blocked on the owner's network.** Measured, not assumed:

```
82.197.67.162 :22    blocked/timeout
github.com    :22    blocked/timeout     <- two unrelated hosts, same port
82.197.67.162 :443   OPEN
82.197.67.162 :80    OPEN
82.197.67.162 :8000  blocked             <- Coolify's own UI port, correctly firewalled
```

Two unrelated hosts failing on the same port is what makes this the network rather than either host. It also
explains a GitHub push that timed out the same day; that one got worked around by routing `github.com`
through `ssh.github.com:443`, which dodged the block without anyone realising there was one.

**Production is healthy** from the same check: `payload.wasigranel.com/admin` returns 200 and
`wasigranel.com` still serves the placeholder (307). Nothing is broken - the owner simply cannot get a shell.

**New first step: regain access.** Three routes, best first:

1. **Contabo's own console (VNC in their panel)** - needs no port, always works.
2. **A phone hotspot** - if 22 works on mobile data, the block is the local network and SSH is fine on data.
3. **Coolify's UI terminal** - only if it is fronted on 443 under a hostname; its own port 8000 is firewalled.

**Then, and arguably more urgently than the hardening itself:** give sshd a second port the network allows
(2222 is the usual pick, since 80 and 443 are demonstrably reachable), so the owner can administer their own
server from here. Right now they cannot.

**The lockout guard, and the ordering is the whole trick:** confirm the key authenticates while a working
session is still open, and only then set `PasswordAuthentication no`. Disabling it first, on a box reachable
only through the provider's panel, is how people lock themselves out of their own machine. The key path is
already proven - `ssh wasi-vps` used `~/.ssh/wasi-granel-vps` successfully before this block appeared.

**Original scope, still correct once access returns:**

- [x] Rotate the root password to a new strong value. **Done 2026-12-18** — 32 chars from `openssl rand
      -base64 24`, set via `chpasswd` over stdin so it never entered a command line, and written to
      `.env.vps` (mode 600). Verified by comparing the stored value's **hash** against `/etc/shadow`, which is
      the only read-only way to prove a password matches; an earlier attempt tried to verify by re-setting it,
      which is not a verification at all and was rightly stopped.
- [x] Update `/Users/savalos/Code/Wasi Granel/.env.vps` with the new password. **Done** — key `VPS_PASSWORD`,
      file mode 600, value never printed to chat.
- [ ] `PasswordAuthentication no` and `PermitRootLogin prohibit-password`, then `systemctl reload sshd`.
- [ ] Verify: `ssh wasi-vps` still connects by key, and password login is rejected.

- [ ] Rotate the root password to a new strong value (`passwd` as root on the VPS, or generate via `openssl rand -base64 24`).
- [x] Update `/Users/savalos/Code/Wasi Granel/.env.vps` with the new password. **Done** — key `VPS_PASSWORD`,
      file mode 600, value never printed to chat.
- [x] Disable password auth. **Done 2026-12-18** via a new drop-in,
      `/etc/ssh/sshd_config.d/00-wasi-hardening.conf`, then `systemctl reload ssh` (reload, never restart, so
      the live session survives).

      **The reason it is named `00-` and not `99-` is the whole finding.** `sshd_config.d` is included at the
      TOP of the main `sshd_config` (line 12) and sshd honours the **FIRST** occurrence of a directive, so
      `50-cloud-init.conf` — which sets `PasswordAuthentication yes` — was beating the main file's own
      `PasswordAuthentication no` on line 66. A conventional `99-` file would have lost to it too. Anyone
      hardening this box later must keep a drop-in that sorts before 50, or set it in the main file.
- [x] Verify: `ssh wasi-vps` connects by key, and password login is rejected. **Verified from outside the
      box 2026-12-18** — a key login succeeds, and a password-only attempt returns
      `Permission denied (publickey)`.

**Also done in tier 1 (not in the original ticket):**

- [x] **fail2ban installed, enabled and running** with an sshd jail (`bantime 1h`, `maxretry 5`). It had
      banned 2 addresses within seconds of starting, which is the proof it is actually working.
- Audited the three keys in `root/.ssh/authorized_keys`: they are the owner's, Coolify's, and this agent's.
      **No unknown access path.** Worth re-checking whenever a contractor or machine is retired.

**Corrected along the way:** the 47,790 "Failed password" lines in `auth.log` are cumulative over 59 days of
uptime, and the last 24 hours contained **zero** — so the box was not under active attack, it had simply been
exposed long enough to accumulate internet background noise. Still worth closing, which it now is.

## What remained here, and where it went

Tier 1 closed the active exposure. The other two tiers this work uncovered - a firewall, 83 pending updates
with a reboot required, Coolify exposed over plain HTTP, and the CMS's container port published to the world -
are **not this ticket's scope** and can break production, so they moved to **ticket 30** rather than growing
this one. This ticket closes on its own four acceptance boxes, which are met.
