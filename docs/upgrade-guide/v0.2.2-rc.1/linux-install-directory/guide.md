---
kind: upgrade-guide
description: Linux Desktop test packages move their installation directory to an ASCII path.
---

# Linux Desktop installation directory

English | [中文](guide.zh.md)

## Change

The Linux Desktop test package installs into `/opt/zhiwei-xiaoc` instead of `/opt/智维小 C` to avoid ASAR lookup failures on Kylin. The Debian package name remains `zhiwei-xiaoc`; the desktop menu name remains 智维小 C and the runtime package identity is unchanged.

## Migration

1. Install the replacement `.deb` with `sudo apt install ./<installer>.deb`.
2. Update any manually created launchers or scripts that refer to `/opt/智维小 C/zhiwei-xiaoc` to use `/opt/zhiwei-xiaoc/zhiwei-xiaoc`.
3. Launch from the updated desktop menu entry and confirm startup completes. Existing user data does not need to move.
