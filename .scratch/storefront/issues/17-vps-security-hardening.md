# 17: Harden VPS SSH access (rotate root password / key-only)

**What to build:** The root password was shared in plaintext chat, and key-based SSH is now working (`ssh wasi-vps`). Rotate the password and lock SSH down to key-only so the leaked credential can't be used.

**Blocked by:** None.

**Status:** BLOCKED 2026-12-18 — the box is unreachable. Nothing in this ticket can be applied until that
changes, because every step of it needs a shell on the VPS.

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

- [ ] Rotate the root password to a new strong value (`openssl rand -base64 24`).
- [ ] Update `/Users/savalos/Code/Wasi Granel/.env.vps` with the new password.
- [ ] `PasswordAuthentication no` and `PermitRootLogin prohibit-password`, then `systemctl reload sshd`.
- [ ] Verify: `ssh wasi-vps` still connects by key, and password login is rejected.

- [ ] Rotate the root password to a new strong value (`passwd` as root on the VPS, or generate via `openssl rand -base64 24`).
- [ ] Update `/Users/savalos/Code/Wasi Granel/.env.vps` with the new password.
- [ ] Disable password auth: set `PasswordAuthentication no` (and `PermitRootLogin prohibit-password`) in `/etc/ssh/sshd_config`, then `systemctl reload sshd` — only after confirming key auth works.
- [ ] Verify: `ssh wasi-vps` still connects via key; password login is rejected.